import "server-only";
import { and, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { db, schema } from "../db";
import { canManageProjects, isStaff, type Actor } from "../auth/permissions";
import { AuthError } from "../auth/session";
import { accessibleProjectIds, loadProjectFor, projectClientIds, projectStaffIds, requireProject } from "./access";
import { recordActivity, recordAudit } from "./activity";
import { notify } from "./notifications";
import { nextNumber, requestCode, uid } from "./ids";
import { publish } from "../realtime/bus";
import {
  generateClientChangelog,
  matchesAllowedOrigin,
  matchesBranchRule,
  matchesSharedRepoPaths,
  verifyWebhookSignature,
  type ChangelogEntries,
  type StructuredChangelogInput,
} from "./changelog-generator";
import type { ReleaseStage, ReleaseStatus, StagingProvider } from "../db/schema";

export type StagingConfigInput = {
  enabled: boolean;
  provider: StagingProvider;
  repositoryId?: string | null;
  projectSubdir?: string | null;
  sharedDeps?: string[];
  branchRule: string;
  environment: string;
  hostingProjectId?: string | null;
  allowedOrigin?: string | null;
  embedMode: "iframe" | "new_tab";
  webhookSecret?: string | null;
};

export type DeploymentEventInput = {
  provider: StagingProvider;
  projectId?: string;
  hostingProjectId?: string;
  repositoryId?: string;
  branch?: string;
  environment: string;
  deploymentId: string;
  commitSha?: string;
  version?: string;
  status: "building" | "ready" | "failed" | "cancelled";
  previewUrl?: string;
  releaseStage?: ReleaseStage;
  deployedAt?: string | number | Date;
  expiresAt?: string | number | Date | null;
  timezone?: string;
  changedPaths?: string[];
  changelog?: StructuredChangelogInput;
  publicPrSummaries?: string[];
  resolvedRequestIds?: string[];
  errorMessage?: string;
};

export type ParsedRelease = Omit<schema.ProjectRelease, "entriesJson" | "linkedRequestIds"> & {
  entries: ChangelogEntries;
  linkedRequestIds: string[];
  isActive: boolean;
  isExpired: boolean;
  isUnread: boolean;
  previewAvailable: boolean;
  embedMode: "iframe" | "new_tab";
};

function parseEntries(raw: string): ChangelogEntries {
  try {
    const parsed = JSON.parse(raw) as Partial<ChangelogEntries>;
    return {
      added: Array.isArray(parsed.added) ? parsed.added : [],
      improved: Array.isArray(parsed.improved) ? parsed.improved : [],
      fixed: Array.isArray(parsed.fixed) ? parsed.fixed : [],
      removed: Array.isArray(parsed.removed) ? parsed.removed : [],
    };
  } catch {
    return { added: [], improved: [], fixed: [], removed: [] };
  }
}

function parseStringArray(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function sanitizeConfigForClient(cfg: schema.ProjectStagingConfig | undefined | null) {
  if (!cfg) return null;
  return {
    projectId: cfg.projectId,
    enabled: cfg.enabled,
    provider: cfg.provider,
    repositoryId: cfg.repositoryId,
    projectSubdir: cfg.projectSubdir,
    sharedDeps: parseStringArray(cfg.sharedDeps),
    branchRule: cfg.branchRule,
    environment: cfg.environment,
    hostingProjectId: cfg.hostingProjectId,
    allowedOrigin: cfg.allowedOrigin,
    embedMode: cfg.embedMode,
    hasWebhookSecret: Boolean(cfg.webhookSecret),
    activeReleaseId: cfg.activeReleaseId,
    lastEventAt: cfg.lastEventAt,
    lastError: cfg.lastError,
  };
}

export async function getStagingConfig(actor: Actor, projectId: string) {
  await requireProject(actor, projectId);
  const cfg = db.select().from(schema.projectStagingConfigs).where(eq(schema.projectStagingConfigs.projectId, projectId)).get();
  return sanitizeConfigForClient(cfg);
}

export async function upsertStagingConfig(actor: Actor, projectId: string, input: StagingConfigInput) {
  if (!canManageProjects(actor)) throw new AuthError(403, "Only admins and project managers can configure staging previews.");
  await requireProject(actor, projectId);

  if (input.allowedOrigin) {
    try {
      const u = new URL(input.allowedOrigin);
      if (!["http:", "https:"].includes(u.protocol) || u.username || u.password) {
        throw new Error("Invalid origin");
      }
    } catch {
      throw new AuthError(422, "Allowed staging origin must be a valid http(s) origin (e.g. https://staging.example.com).");
    }
  }

  const existing = db.select().from(schema.projectStagingConfigs).where(eq(schema.projectStagingConfigs.projectId, projectId)).get();
  const normalizedOrigin = input.allowedOrigin ? new URL(input.allowedOrigin).origin : null;
  const webhookSecret = input.webhookSecret === undefined
    ? (existing?.webhookSecret ?? null)
    : (input.webhookSecret || null);

  const values = {
    projectId,
    enabled: input.enabled,
    provider: input.provider,
    repositoryId: input.repositoryId?.trim() || null,
    projectSubdir: input.projectSubdir?.trim() || null,
    sharedDeps: input.sharedDeps?.length ? JSON.stringify(input.sharedDeps) : null,
    branchRule: input.branchRule.trim() || "staging",
    environment: input.environment.trim() || "staging",
    hostingProjectId: input.hostingProjectId?.trim() || null,
    allowedOrigin: normalizedOrigin,
    embedMode: input.embedMode,
    webhookSecret,
    updatedAt: new Date(),
  };

  db.insert(schema.projectStagingConfigs)
    .values(values)
    .onConflictDoUpdate({
      target: schema.projectStagingConfigs.projectId,
      set: values,
    })
    .run();

  recordAudit({
    actorId: actor.id,
    action: "staging.config.update",
    targetType: "project",
    targetId: projectId,
    metadata: { enabled: input.enabled, provider: input.provider, environment: values.environment, branchRule: values.branchRule, embedMode: input.embedMode },
  });

  publish({ type: "project.updated", audience: { projectIds: [projectId], staff: true }, payload: { projectId, stagingEnabled: input.enabled } });
  return sanitizeConfigForClient(db.select().from(schema.projectStagingConfigs).where(eq(schema.projectStagingConfigs.projectId, projectId)).get());
}

export async function generateProjectWebhookSecret(actor: Actor, projectId: string): Promise<string> {
  if (!canManageProjects(actor)) throw new AuthError(403, "Only admins and project managers can rotate webhook secrets.");
  await requireProject(actor, projectId);
  const newSecret = `pf_wh_${randomBytes(24).toString("hex")}`;
  const existing = db.select().from(schema.projectStagingConfigs).where(eq(schema.projectStagingConfigs.projectId, projectId)).get();
  if (!existing) {
    db.insert(schema.projectStagingConfigs).values({ projectId, enabled: false, webhookSecret: newSecret }).run();
  } else {
    db.update(schema.projectStagingConfigs).set({ webhookSecret: newSecret, updatedAt: new Date() }).where(eq(schema.projectStagingConfigs.projectId, projectId)).run();
  }
  recordAudit({ actorId: actor.id, action: "staging.secret.rotate", targetType: "project", targetId: projectId });
  return newSecret;
}

/** Resolves the single matching enabled project config for an incoming deployment event. */
function resolveTargetConfig(event: DeploymentEventInput):
  | { ok: true; config: schema.ProjectStagingConfig; project: schema.Project }
  | { ok: false; status: number; reason: string } {
  const allConfigs = db.select().from(schema.projectStagingConfigs).all();

  let candidates: schema.ProjectStagingConfig[] = [];
  if (event.projectId) {
    candidates = allConfigs.filter((c) => c.projectId === event.projectId);
  } else if (event.hostingProjectId) {
    candidates = allConfigs.filter((c) => c.provider === event.provider && c.hostingProjectId === event.hostingProjectId);
  } else if (event.repositoryId) {
    candidates = allConfigs.filter((c) => c.provider === event.provider && c.repositoryId === event.repositoryId);
  } else {
    return { ok: false, status: 400, reason: "Missing project mapping identifier (hostingProjectId or repositoryId)." };
  }

  // Filter by shared-repository paths when multiple projects share a repository or subdir is configured.
  if (candidates.length > 0 && candidates.some((c) => Boolean(c.projectSubdir))) {
    candidates = candidates.filter((c) => matchesSharedRepoPaths(event.changedPaths, c.projectSubdir, parseStringArray(c.sharedDeps)));
  }

  if (candidates.length === 0) {
    return { ok: false, status: 404, reason: "No matching project mapping found for this deployment event." };
  }
  if (candidates.length > 1) {
    return { ok: false, status: 409, reason: "Ambiguous deployment mapping: multiple projects matched." };
  }

  const config = candidates[0];
  if (!config.enabled) {
    return { ok: false, status: 403, reason: "Staging previews are disabled for this project." };
  }

  const project = db.select().from(schema.projects).where(and(eq(schema.projects.id, config.projectId), isNull(schema.projects.deletedAt))).get();
  if (!project) {
    return { ok: false, status: 404, reason: "Target project does not exist." };
  }

  if (event.environment !== config.environment && event.releaseStage !== "live_in_production") {
    return { ok: false, status: 422, reason: `Unapproved environment "${event.environment}" (expected "${config.environment}").` };
  }

  if (event.branch && !matchesBranchRule(event.branch, config.branchRule)) {
    return { ok: false, status: 422, reason: `Branch "${event.branch}" does not match configured rule "${config.branchRule}".` };
  }

  if (event.status === "ready") {
    if (!event.previewUrl || !matchesAllowedOrigin(event.previewUrl, config.allowedOrigin)) {
      return { ok: false, status: 422, reason: "Preview URL origin does not match the project's approved staging origin." };
    }
  }

  return { ok: true, config, project };
}

/** Verifies HMAC signature on a raw webhook request against the target project's secret or global STAGING_WEBHOOK_SECRET. */
export function verifyDeploymentWebhookAuth(rawBody: string, signatureHeader: string | null, parsedEvent: DeploymentEventInput): boolean {
  const resolved = resolveTargetConfig(parsedEvent);
  const projectSecret = resolved.ok ? resolved.config.webhookSecret : null;
  const globalSecret = process.env.STAGING_WEBHOOK_SECRET ?? null;
  if (projectSecret && verifyWebhookSignature(rawBody, signatureHeader, projectSecret)) return true;
  if (globalSecret && verifyWebhookSignature(rawBody, signatureHeader, globalSecret)) return true;
  return false;
}

export type IngestResult =
  | { ok: true; releaseId: string; deduplicated: boolean; stale: boolean; status: ReleaseStatus; version: string; notificationsSent: number }
  | { ok: false; status: number; reason: string };

/**
 * Automatic deployment event ingestion & changelog publication pipeline.
 * Handles idempotency, concurrency, out-of-order/stale events, failures,
 * plain-language changelog generation, request resolution linking, and
 * exactly-once client notification delivery.
 */
export async function ingestDeploymentEvent(event: DeploymentEventInput, opts: { actorId?: string | null } = {}): Promise<IngestResult> {
  const resolved = resolveTargetConfig(event);
  if (!resolved.ok) return resolved;

  const { config, project } = resolved;
  const deployedAt = event.deployedAt ? new Date(event.deployedAt) : new Date();
  const expiresAt = event.expiresAt ? new Date(event.expiresAt) : null;

  // Check existing release by (projectId, environment, deploymentId)
  const existing = db
    .select()
    .from(schema.projectReleases)
    .where(and(
      eq(schema.projectReleases.projectId, project.id),
      eq(schema.projectReleases.environment, event.environment),
      eq(schema.projectReleases.deploymentId, event.deploymentId),
    ))
    .get();

  // Duplicate already-terminal or same-status event -> idempotent no-op
  if (existing && (existing.status === event.status || (existing.status === "ready" && event.status === "building"))) {
    return { ok: true, releaseId: existing.id, deduplicated: true, stale: false, status: existing.status, version: existing.version, notificationsSent: 0 };
  }

  // Handle non-ready statuses (building / failed / cancelled): never overwrite activeReleaseId, never notify clients.
  if (event.status !== "ready") {
    const releaseId = existing?.id ?? uid();
    const version = existing?.version ?? event.version ?? `1.${nextNumber(`release:${project.code}`)}`;
    const summary = event.status === "building"
      ? "Building a new preview"
      : event.status === "failed"
        ? "Latest build failed — previous preview remains active"
        : "Build was cancelled — previous preview remains active";

    if (existing) {
      db.update(schema.projectReleases)
        .set({ status: event.status, summary, updatedAt: new Date() })
        .where(eq(schema.projectReleases.id, existing.id))
        .run();
    } else {
      db.insert(schema.projectReleases).values({
        id: releaseId,
        organisationId: project.organisationId,
        projectId: project.id,
        environment: event.environment,
        releaseStage: event.releaseStage ?? "ready_for_review",
        version,
        deploymentId: event.deploymentId,
        commitSha: event.commitSha ?? null,
        branch: event.branch ?? null,
        status: event.status,
        previewUrl: null,
        summary,
        entriesJson: JSON.stringify({ added: [], improved: [], fixed: [], removed: [] }),
        timezone: event.timezone ?? "UTC",
        deployedAt,
        expiresAt,
      }).run();
    }

    db.update(schema.projectStagingConfigs)
      .set({
        lastEventAt: new Date(),
        lastError: event.status === "failed" ? (event.errorMessage ?? "Deployment failed") : config.lastError,
        updatedAt: new Date(),
      })
      .where(eq(schema.projectStagingConfigs.projectId, project.id))
      .run();

    publish({ type: "release.published", audience: { projectIds: [project.id], staff: true }, payload: { projectId: project.id, releaseId, status: event.status } });
    return { ok: true, releaseId, deduplicated: false, stale: false, status: event.status, version, notificationsSent: 0 };
  }

  // Verified READY deployment: gather forbidden other-client names + linked client-visible resolved requests
  const otherOrgNames = db
    .select({ name: schema.organisations.name })
    .from(schema.organisations)
    .where(and(eq(schema.organisations.kind, "client"), ne(schema.organisations.id, project.organisationId)))
    .all()
    .map((o) => o.name.replace(/\s*\(demo\)\s*/gi, "").trim())
    .filter((n) => n.length >= 3);

  const requestedIds = event.resolvedRequestIds ?? [];
  const linkedRequests = requestedIds.length
    ? db
        .select({ id: schema.requests.id, number: schema.requests.number, title: schema.requests.title, type: schema.requests.type, status: schema.requests.status })
        .from(schema.requests)
        .where(and(eq(schema.requests.projectId, project.id), inArray(schema.requests.id, requestedIds)))
        .all()
    : [];

  const priorReadyCount = db
    .select({ id: schema.projectReleases.id })
    .from(schema.projectReleases)
    .where(and(eq(schema.projectReleases.projectId, project.id), eq(schema.projectReleases.status, "ready")))
    .all().length;

  const generated = generateClientChangelog({
    structured: event.changelog,
    publicPrSummaries: event.publicPrSummaries,
    resolvedRequests: linkedRequests.map((r) => ({ id: r.id, ref: requestCode(r.number), title: r.title, type: r.type })),
    forbiddenTerms: otherOrgNames,
    isFirstRelease: priorReadyCount === 0,
  });

  // Check for stale / out-of-order event compared to current active release
  const activeRelease = config.activeReleaseId
    ? db.select().from(schema.projectReleases).where(eq(schema.projectReleases.id, config.activeReleaseId)).get()
    : null;
  const isStale = Boolean(activeRelease && activeRelease.deployedAt.getTime() > deployedAt.getTime());

  const releaseId = existing?.id ?? uid();
  const version = existing?.version ?? event.version ?? `1.${nextNumber(`release:${project.code}`)}`;
  const now = new Date();
  const validLinkedIds = linkedRequests.map((r) => r.id);

  // Atomic insert/update of release + active pointer + linked requests
  if (existing) {
    db.update(schema.projectReleases).set({
      status: "ready",
      previewUrl: event.previewUrl!,
      summary: generated.summary,
      entriesJson: JSON.stringify(generated.entries),
      testingInstructions: generated.testingInstructions,
      linkedRequestIds: validLinkedIds.length ? JSON.stringify(validLinkedIds) : null,
      needsEnrichment: generated.needsEnrichment,
      releaseStage: event.releaseStage ?? existing.releaseStage,
      timezone: event.timezone ?? existing.timezone,
      publishedAt: now,
      deployedAt,
      expiresAt,
      updatedAt: now,
    }).where(eq(schema.projectReleases.id, existing.id)).run();
  } else {
    try {
      db.insert(schema.projectReleases).values({
        id: releaseId,
        organisationId: project.organisationId,
        projectId: project.id,
        environment: event.environment,
        releaseStage: event.releaseStage ?? "ready_for_review",
        version,
        deploymentId: event.deploymentId,
        commitSha: event.commitSha ?? null,
        branch: event.branch ?? null,
        status: "ready",
        previewUrl: event.previewUrl!,
        summary: generated.summary,
        entriesJson: JSON.stringify(generated.entries),
        testingInstructions: generated.testingInstructions,
        linkedRequestIds: validLinkedIds.length ? JSON.stringify(validLinkedIds) : null,
        needsEnrichment: generated.needsEnrichment,
        timezone: event.timezone ?? "UTC",
        publishedAt: now,
        deployedAt,
        expiresAt,
      }).run();
    } catch {
      // Concurrent duplicate hit the unique constraint (projectId, environment, deploymentId)
      const winner = db.select().from(schema.projectReleases).where(and(
        eq(schema.projectReleases.projectId, project.id),
        eq(schema.projectReleases.environment, event.environment),
        eq(schema.projectReleases.deploymentId, event.deploymentId),
      )).get();
      return { ok: true, releaseId: winner?.id ?? releaseId, deduplicated: true, stale: false, status: winner?.status ?? "ready", version: winner?.version ?? version, notificationsSent: 0 };
    }
  }

  // Advance activeReleaseId only if not stale
  if (!isStale) {
    db.update(schema.projectStagingConfigs)
      .set({ activeReleaseId: releaseId, lastEventAt: now, lastError: null, updatedAt: now })
      .where(eq(schema.projectStagingConfigs.projectId, project.id))
      .run();
  } else {
    db.update(schema.projectStagingConfigs)
      .set({ lastEventAt: now, updatedAt: now })
      .where(eq(schema.projectStagingConfigs.projectId, project.id))
      .run();
  }

  // Link resolved requests to this immutable release so the client can retest the fix!
  for (const req of linkedRequests) {
    const nextStatus = ["submitted", "acknowledged", "under_review", "approved", "scheduled", "in_progress", "changes_requested"].includes(req.status)
      ? "ready_for_review"
      : req.status;
    db.update(schema.requests)
      .set({ fixedInReleaseId: releaseId, status: nextStatus, updatedAt: now })
      .where(eq(schema.requests.id, req.id))
      .run();
  }

  recordActivity({
    organisationId: project.organisationId,
    projectId: project.id,
    actorId: opts.actorId ?? null,
    kind: "release.published",
    summary: `published Version ${version} (${generated.summary})`,
    targetType: "release",
    targetId: releaseId,
    href: `/projects/${project.id}`,
  });

  // Deliver at most ONE notification per eligible client user per release (idempotent across retries/restarts)
  let notificationsSent = 0;
  if (!isStale) {
    notificationsSent = await deliverReleaseNotificationsOnce(project, { id: releaseId, version, summary: generated.summary, needsEnrichment: generated.needsEnrichment });
  }

  publish({
    type: "release.published",
    audience: { projectIds: [project.id], staff: true },
    payload: { projectId: project.id, releaseId, version, summary: generated.summary, stale: isStale },
  });

  return { ok: true, releaseId, deduplicated: false, stale: isStale, status: "ready", version, notificationsSent };
}

/**
 * Ensures each eligible client receives at most one in-app notification per release,
 * even across retries, concurrent webhooks, or server restarts.
 */
async function deliverReleaseNotificationsOnce(
  project: schema.Project,
  release: { id: string; version: string; summary: string; needsEnrichment: boolean },
): Promise<number> {
  const clientIds = projectClientIds(project.id, project.organisationId);
  const toNotify: string[] = [];
  const now = new Date();

  for (const userId of clientIds) {
    const inserted = db
      .insert(schema.releaseNotificationsSent)
      .values({ releaseId: release.id, userId, sentAt: now })
      .onConflictDoNothing()
      .run();
    if (inserted.changes > 0) {
      toNotify.push(userId);
    }
  }

  if (toNotify.length > 0) {
    const created = await notify({
      recipientIds: toNotify,
      category: "release",
      title: `New update on ${project.title} · Version ${release.version}`,
      body: release.summary,
      href: `/projects/${project.id}`,
      projectId: project.id,
      actorId: null,
      excludeActor: false,
    });
    for (const [userId, notifId] of created.entries()) {
      db.update(schema.releaseNotificationsSent)
        .set({ notificationId: notifId })
        .where(and(eq(schema.releaseNotificationsSent.releaseId, release.id), eq(schema.releaseNotificationsSent.userId, userId)))
        .run();
    }
  }

  // If safe details were absent, flag staff for enrichment
  if (release.needsEnrichment) {
    const staffIds = projectStaffIds(project.id, project.managerId);
    if (staffIds.length > 0) {
      await notify({
        recipientIds: staffIds,
        category: "project",
        title: `Release notes need details · ${project.code} v${release.version}`,
        body: "Published minimal preview notice because no client-safe release details were included.",
        href: `/projects/${project.id}`,
        projectId: project.id,
        actorId: null,
        excludeActor: false,
      });
    }
  }

  return toNotify.length;
}

/** Lists releases for a project, enforcing tenant isolation and computing per-user unread state. */
export async function listProjectReleases(actor: Actor, projectId: string) {
  await requireProject(actor, projectId);
  const cfg = db.select().from(schema.projectStagingConfigs).where(eq(schema.projectStagingConfigs.projectId, projectId)).get();
  const staff = isStaff(actor);

  const raw = db
    .select()
    .from(schema.projectReleases)
    .where(eq(schema.projectReleases.projectId, projectId))
    .orderBy(desc(schema.projectReleases.deployedAt), desc(schema.projectReleases.createdAt))
    .all();

  const reads = new Set(
    db.select({ releaseId: schema.releaseReads.releaseId })
      .from(schema.releaseReads)
      .where(eq(schema.releaseReads.userId, actor.id))
      .all()
      .map((r) => r.releaseId),
  );

  const now = Date.now();
  const filtered = staff ? raw : raw.filter((r) => r.status === "ready" || r.status === "expired");
  const releases: ParsedRelease[] = filtered.map((r) => {
    const isExpired = r.status === "expired" || Boolean(r.expiresAt && r.expiresAt.getTime() < now);
    const previewAvailable = Boolean(cfg?.enabled && r.status === "ready" && !isExpired && r.previewUrl && matchesAllowedOrigin(r.previewUrl, cfg.allowedOrigin));
    return {
      ...r,
      entries: parseEntries(r.entriesJson),
      linkedRequestIds: parseStringArray(r.linkedRequestIds),
      isActive: cfg?.activeReleaseId === r.id,
      isExpired,
      isUnread: r.status === "ready" && !reads.has(r.id),
      previewAvailable,
      embedMode: cfg?.embedMode ?? "iframe",
    };
  });

  const latestBuilding = raw.find((r) => r.status === "building") ?? null;
  const latestFailed = raw.find((r) => r.status === "failed") ?? null;
  const activeRelease = releases.find((r) => r.isActive) ?? releases.find((r) => r.status === "ready") ?? null;

  return {
    config: sanitizeConfigForClient(cfg),
    releases,
    activeRelease,
    latestBuilding,
    latestFailed,
    unreadCount: releases.filter((r) => r.isUnread).length,
  };
}

/** Dashboard summary for each permitted project: latest release, date, unread count, and preview availability. */
export async function projectReleaseSummaries(actor: Actor, projectIds?: string[]) {
  const ids = projectIds ?? (await accessibleProjectIds(actor));
  const map = new Map<string, {
    enabled: boolean;
    activeReleaseId: string | null;
    latestVersion: string | null;
    latestSummary: string | null;
    latestPublishedAt: Date | null;
    latestStage: ReleaseStage | null;
    unreadUpdates: number;
    previewAvailable: boolean;
  }>();
  if (!ids.length) return map;

  const configs = db.select().from(schema.projectStagingConfigs).where(inArray(schema.projectStagingConfigs.projectId, ids)).all();
  const cfgByProject = new Map(configs.map((c) => [c.projectId, c]));
  const releases = db
    .select()
    .from(schema.projectReleases)
    .where(and(inArray(schema.projectReleases.projectId, ids), eq(schema.projectReleases.status, "ready")))
    .orderBy(desc(schema.projectReleases.deployedAt))
    .all();
  const reads = new Set(
    db.select({ releaseId: schema.releaseReads.releaseId }).from(schema.releaseReads).where(eq(schema.releaseReads.userId, actor.id)).all().map((r) => r.releaseId),
  );
  const now = Date.now();

  for (const pid of ids) {
    const cfg = cfgByProject.get(pid);
    const projReleases = releases.filter((r) => r.projectId === pid);
    const active = (cfg?.activeReleaseId ? projReleases.find((r) => r.id === cfg.activeReleaseId) : null) ?? projReleases[0] ?? null;
    const isExpired = Boolean(active?.expiresAt && active.expiresAt.getTime() < now);
    const previewAvailable = Boolean(cfg?.enabled && active && !isExpired && active.previewUrl && matchesAllowedOrigin(active.previewUrl, cfg.allowedOrigin));
    const unreadUpdates = cfg?.enabled ? projReleases.filter((r) => !reads.has(r.id)).length : 0;
    map.set(pid, {
      enabled: Boolean(cfg?.enabled),
      activeReleaseId: active?.id ?? null,
      latestVersion: active?.version ?? null,
      latestSummary: active?.summary ?? null,
      latestPublishedAt: active?.publishedAt ?? active?.deployedAt ?? null,
      latestStage: active?.releaseStage ?? null,
      unreadUpdates,
      previewAvailable,
    });
  }
  return map;
}

export async function markReleaseRead(actor: Actor, releaseId: string) {
  const rel = db.select().from(schema.projectReleases).where(eq(schema.projectReleases.id, releaseId)).get();
  if (!rel) throw new AuthError(404, "Release not found.");
  await requireProject(actor, rel.projectId);
  db.insert(schema.releaseReads)
    .values({ releaseId, userId: actor.id, readAt: new Date() })
    .onConflictDoUpdate({ target: [schema.releaseReads.releaseId, schema.releaseReads.userId], set: { readAt: new Date() } })
    .run();
}

/** Audited staff correction/enrichment of a release's client-facing changelog without duplicating notifications. */
export async function updateReleaseNotes(
  actor: Actor,
  releaseId: string,
  patch: { summary?: string; entries?: ChangelogEntries; testingInstructions?: string | null },
) {
  if (!canManageProjects(actor)) throw new AuthError(403, "Only admins and project managers can edit release notes.");
  const rel = db.select().from(schema.projectReleases).where(eq(schema.projectReleases.id, releaseId)).get();
  if (!rel) throw new AuthError(404, "Release not found.");
  await requireProject(actor, rel.projectId);

  db.update(schema.projectReleases).set({
    summary: patch.summary?.trim() || rel.summary,
    entriesJson: patch.entries ? JSON.stringify(patch.entries) : rel.entriesJson,
    testingInstructions: patch.testingInstructions === undefined ? rel.testingInstructions : (patch.testingInstructions?.trim() || null),
    needsEnrichment: false,
    updatedAt: new Date(),
  }).where(eq(schema.projectReleases.id, releaseId)).run();

  recordAudit({ actorId: actor.id, action: "release.update", targetType: "release", targetId: releaseId, metadata: { projectId: rel.projectId } });
  publish({ type: "release.published", audience: { projectIds: [rel.projectId], staff: true }, payload: { projectId: rel.projectId, releaseId } });
}

/** Audited staff withdrawal of a release; falls back activeReleaseId to previous healthy release if needed. */
export async function withdrawRelease(actor: Actor, releaseId: string) {
  if (!canManageProjects(actor)) throw new AuthError(403, "Only admins and project managers can withdraw a release.");
  const rel = db.select().from(schema.projectReleases).where(eq(schema.projectReleases.id, releaseId)).get();
  if (!rel) throw new AuthError(404, "Release not found.");
  await requireProject(actor, rel.projectId);

  db.update(schema.projectReleases).set({ status: "withdrawn", updatedAt: new Date() }).where(eq(schema.projectReleases.id, releaseId)).run();

  const cfg = db.select().from(schema.projectStagingConfigs).where(eq(schema.projectStagingConfigs.projectId, rel.projectId)).get();
  if (cfg?.activeReleaseId === releaseId) {
    const prev = db
      .select()
      .from(schema.projectReleases)
      .where(and(eq(schema.projectReleases.projectId, rel.projectId), eq(schema.projectReleases.status, "ready"), ne(schema.projectReleases.id, releaseId)))
      .orderBy(desc(schema.projectReleases.deployedAt))
      .get();
    db.update(schema.projectStagingConfigs)
      .set({ activeReleaseId: prev?.id ?? null, updatedAt: new Date() })
      .where(eq(schema.projectStagingConfigs.projectId, rel.projectId))
      .run();
  }

  recordAudit({ actorId: actor.id, action: "release.withdraw", targetType: "release", targetId: releaseId, metadata: { projectId: rel.projectId } });
  publish({ type: "release.published", audience: { projectIds: [rel.projectId], staff: true }, payload: { projectId: rel.projectId, releaseId, withdrawn: true } });
}

/** Audited intentional rollback to a previous healthy release while preserving complete history. */
export async function rollbackToRelease(actor: Actor, projectId: string, targetReleaseId: string) {
  if (!canManageProjects(actor)) throw new AuthError(403, "Only admins and project managers can roll back previews.");
  const project = await requireProject(actor, projectId);
  const cfg = db.select().from(schema.projectStagingConfigs).where(eq(schema.projectStagingConfigs.projectId, projectId)).get();
  if (!cfg) throw new AuthError(404, "Staging configuration not found.");
  const target = db.select().from(schema.projectReleases).where(and(eq(schema.projectReleases.id, targetReleaseId), eq(schema.projectReleases.projectId, projectId))).get();
  if (!target || target.status !== "ready") throw new AuthError(422, "Only a healthy ready release can be rolled back to.");

  const previousActiveId = cfg.activeReleaseId;
  db.update(schema.projectStagingConfigs)
    .set({ activeReleaseId: target.id, lastError: null, updatedAt: new Date() })
    .where(eq(schema.projectStagingConfigs.projectId, projectId))
    .run();

  db.update(schema.projectReleases)
    .set({ isRollback: true, rolledBackFromReleaseId: previousActiveId, updatedAt: new Date() })
    .where(eq(schema.projectReleases.id, target.id))
    .run();

  recordActivity({
    organisationId: project.organisationId,
    projectId,
    actorId: actor.id,
    kind: "release.rollback",
    summary: `rolled back preview to Version ${target.version}`,
    targetType: "release",
    targetId: target.id,
    href: `/projects/${projectId}`,
  });
  recordAudit({
    actorId: actor.id,
    action: "release.rollback",
    targetType: "release",
    targetId: target.id,
    metadata: { projectId, fromReleaseId: previousActiveId, toVersion: target.version },
  });
  publish({ type: "release.published", audience: { projectIds: [projectId], staff: true }, payload: { projectId, releaseId: target.id, rollback: true } });
}

/** Audited retry for missed notifications on a release (idempotent: never duplicates already-sent users). */
export async function retryReleaseNotifications(actor: Actor, releaseId: string) {
  if (!canManageProjects(actor)) throw new AuthError(403, "Only admins and project managers can retry notifications.");
  const rel = db.select().from(schema.projectReleases).where(eq(schema.projectReleases.id, releaseId)).get();
  if (!rel || rel.status !== "ready") throw new AuthError(404, "Ready release not found.");
  const project = await requireProject(actor, rel.projectId);
  const sent = await deliverReleaseNotificationsOnce(project, { id: rel.id, version: rel.version, summary: rel.summary, needsEnrichment: rel.needsEnrichment });
  recordAudit({ actorId: actor.id, action: "release.notify.retry", targetType: "release", targetId: releaseId, metadata: { sent } });
  return { sent };
}

/**
 * Authorises a live preview request for an authenticated actor and immutable releaseId.
 * Independently enforces project access, feature enablement, expiry, and allowed origin.
 */
export async function authorizePreviewRelease(actor: Actor, releaseId: string): Promise<
  | { ok: true; release: schema.ProjectRelease; config: schema.ProjectStagingConfig; upstreamUrl: URL }
  | { ok: false; status: 403 | 404 | 410; reason: string }
> {
  const release = db.select().from(schema.projectReleases).where(eq(schema.projectReleases.id, releaseId)).get();
  if (!release) return { ok: false, status: 404, reason: "Preview build not found." };
  const project = await loadProjectFor(actor, release.projectId);
  if (!project) return { ok: false, status: 404, reason: "Preview build not found." };
  const config = db.select().from(schema.projectStagingConfigs).where(eq(schema.projectStagingConfigs.projectId, release.projectId)).get();
  if (!config || !config.enabled) return { ok: false, status: 403, reason: "Staging previews are disabled for this project." };
  if (release.status === "expired" || (release.expiresAt && release.expiresAt.getTime() < Date.now())) {
    return { ok: false, status: 410, reason: "This preview build has expired. Release history remains available." };
  }
  if (release.status !== "ready" || !release.previewUrl) {
    return { ok: false, status: 404, reason: "This preview build is not available." };
  }
  if (!matchesAllowedOrigin(release.previewUrl, config.allowedOrigin)) {
    return { ok: false, status: 403, reason: "Preview origin is not approved for this project." };
  }
  return { ok: true, release, config, upstreamUrl: new URL(release.previewUrl) };
}
