import "server-only";
import crypto from "node:crypto";
import { desc, eq, isNull, and } from "drizzle-orm";
import { db, schema } from "../db";
import { canManageProjects, type Actor } from "../auth/permissions";
import { AuthError } from "../auth/session";
import { projectClientIds, projectStaffIds, requireProject, usersByIds } from "./access";
import { recordActivity, recordAudit } from "./activity";
import { notify } from "./notifications";
import { uid } from "./ids";

export type ChangelogPayload = {
  summary: string;
  added: string[];
  improved: string[];
  fixed: string[];
  testingNotes?: string;
};

export type DecryptedChangelog = {
  id: string;
  projectId: string;
  version: string;
  payload: ChangelogPayload;
  timezone: string;
  publishedAt: Date;
  publishedByName: string | null;
  encrypted: true;
};

function encryptionKey(): Buffer {
  const secret = process.env.FILE_URL_SECRET || process.env.BETTER_AUTH_SECRET || "pixelforge-dev-changelog-key-change-me";
  return crypto.createHash("sha256").update(secret).digest();
}

/** Encrypts a changelog payload with AES-256-GCM (v1:<iv>:<tag>:<ciphertext>). */
export function encryptChangelogPayload(payload: ChangelogPayload): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

/** Decrypts an AES-256-GCM changelog payload. */
export function decryptChangelogPayload(blob: string): ChangelogPayload {
  const parts = blob.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Unsupported changelog cipher format.");
  }
  const iv = Buffer.from(parts[1], "base64url");
  const tag = Buffer.from(parts[2], "base64url");
  const data = Buffer.from(parts[3], "base64url");
  const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAuthTag(tag);
  const out = Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  const parsed = JSON.parse(out) as Partial<ChangelogPayload>;
  return {
    summary: String(parsed.summary ?? ""),
    added: Array.isArray(parsed.added) ? parsed.added.map(String) : [],
    improved: Array.isArray(parsed.improved) ? parsed.improved.map(String) : [],
    fixed: Array.isArray(parsed.fixed) ? parsed.fixed.map(String) : [],
    testingNotes: parsed.testingNotes ? String(parsed.testingNotes) : undefined,
  };
}

export function generateShareToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

export async function listProjectChangelogs(actor: Actor, projectId: string): Promise<DecryptedChangelog[]> {
  await requireProject(actor, projectId);
  const rows = await db
    .select()
    .from(schema.projectChangelogs)
    .where(eq(schema.projectChangelogs.projectId, projectId))
    .orderBy(desc(schema.projectChangelogs.publishedAt));
  const authors = await usersByIds(rows.map((r) => r.publishedById).filter((x): x is string => Boolean(x)));
  return rows.map((r) => ({
    id: r.id,
    projectId: r.projectId,
    version: r.version,
    payload: decryptChangelogPayload(r.encryptedPayload),
    timezone: r.timezone,
    publishedAt: r.publishedAt,
    publishedByName: authors.find((a) => a.id === r.publishedById)?.name ?? null,
    encrypted: true as const,
  }));
}

export async function publishProjectChangelog(
  actor: Actor,
  projectId: string,
  input: {
    version: string;
    summary: string;
    added?: string[];
    improved?: string[];
    fixed?: string[];
    testingNotes?: string;
    timezone?: string;
  },
) {
  if (!canManageProjects(actor)) throw new AuthError(403, "Only admins and project managers can publish changelog updates.");
  const project = await requireProject(actor, projectId);
  const id = uid();
  const publishedAt = new Date();
  const timezone = input.timezone?.trim() || "Asia/Kolkata";
  const payload: ChangelogPayload = {
    summary: input.summary.trim(),
    added: (input.added ?? []).map((s) => s.trim()).filter(Boolean),
    improved: (input.improved ?? []).map((s) => s.trim()).filter(Boolean),
    fixed: (input.fixed ?? []).map((s) => s.trim()).filter(Boolean),
    testingNotes: input.testingNotes?.trim() || undefined,
  };
  const encryptedPayload = encryptChangelogPayload(payload);

  await db.insert(schema.projectChangelogs).values({
    id,
    projectId,
    version: input.version.trim(),
    encryptedPayload,
    timezone,
    publishedById: actor.id,
    publishedAt,
  });

  // Ensure the project has a shareable update-log token
  if (!project.changelogShareToken) {
    await db
      .update(schema.projects)
      .set({ changelogShareToken: generateShareToken(), updatedAt: publishedAt })
      .where(eq(schema.projects.id, projectId));
  }

  const stamp = publishedAt.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: timezone });
  const summaryBody = `${project.title} (${input.version.trim()}) · ${stamp} (${timezone})\n${payload.summary}`;
  const recipients = [
    ...(await projectClientIds(projectId, project.organisationId)),
    ...(await projectStaffIds(projectId, project.managerId)),
  ];

  await recordActivity({
    organisationId: project.organisationId,
    projectId,
    actorId: actor.id,
    kind: "changelog.published",
    summary: `published encrypted update ${input.version.trim()}: ${payload.summary}`,
    targetType: "changelog",
    targetId: id,
    href: `/projects/${projectId}`,
  });

  await notify({
    recipientIds: recipients,
    category: "project",
    title: `${project.title} — Update ${input.version.trim()}`,
    body: summaryBody,
    href: `/projects/${projectId}`,
    projectId,
    actorId: actor.id,
  });

  await recordAudit({
    actorId: actor.id,
    action: "changelog.publish",
    targetType: "project",
    targetId: projectId,
    metadata: { changelogId: id, version: input.version.trim(), encrypted: true },
  });

  return { id, publishedAt };
}

export async function rotateChangelogShareToken(actor: Actor, projectId: string): Promise<string> {
  if (!canManageProjects(actor)) throw new AuthError(403, "Only admins and project managers can manage share links.");
  await requireProject(actor, projectId);
  const token = generateShareToken();
  await db
    .update(schema.projects)
    .set({ changelogShareToken: token, updatedAt: new Date() })
    .where(eq(schema.projects.id, projectId));
  await recordAudit({
    actorId: actor.id,
    action: "project.changelog_token.rotate",
    targetType: "project",
    targetId: projectId,
  });
  return token;
}

/**
 * Read-only loader for the shareable update-log-only link (/changelog/[token]).
 * Never exposes internal tasks, files, messages, client emails, or admin routes.
 */
export async function getSharedChangelogByToken(token: string) {
  if (!token || token.length < 16) return null;
  const project = (
    await db
      .select({
        id: schema.projects.id,
        code: schema.projects.code,
        title: schema.projects.title,
        categoryPath: schema.projects.categoryPath,
        logoDataUrl: schema.projects.logoDataUrl,
        status: schema.projects.status,
        progress: schema.projects.progress,
        phase: schema.projects.phase,
        targetDate: schema.projects.targetDate,
      })
      .from(schema.projects)
      .where(and(eq(schema.projects.changelogShareToken, token), isNull(schema.projects.deletedAt)))
      .limit(1)
  )[0];
  if (!project) return null;

  const rows = await db
    .select()
    .from(schema.projectChangelogs)
    .where(eq(schema.projectChangelogs.projectId, project.id))
    .orderBy(desc(schema.projectChangelogs.publishedAt));

  return {
    project,
    entries: rows.map((r) => ({
      id: r.id,
      version: r.version,
      payload: decryptChangelogPayload(r.encryptedPayload),
      timezone: r.timezone,
      publishedAt: r.publishedAt,
      encrypted: true as const,
    })),
  };
}
