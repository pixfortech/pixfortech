"use server";

import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { action, optionalText } from "./shared";
import { STAGING_PROVIDERS } from "../db/schema";
import { db, schema } from "../db";
import { canDecideApprovals } from "../auth/permissions";
import { AuthError } from "../auth/session";
import { projectStaffIds, requireProject } from "../services/access";
import { recordActivity } from "../services/activity";
import { notify } from "../services/notifications";
import { uid } from "../services/ids";
import { publish } from "../realtime/bus";
import * as releases from "../services/releases";

export const saveStagingConfigAction = action(
  z.object({
    projectId: z.string().min(1),
    enabled: z.coerce.boolean(),
    provider: z.enum(STAGING_PROVIDERS),
    repositoryId: optionalText(200),
    projectSubdir: optionalText(200),
    sharedDeps: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
    branchRule: z.string().trim().min(1).max(120),
    environment: z.string().trim().min(1).max(60),
    hostingProjectId: optionalText(200),
    allowedOrigin: optionalText(300),
    embedMode: z.enum(["iframe", "new_tab"]),
  }),
  (input, user) =>
    releases.upsertStagingConfig(user, input.projectId, {
      enabled: input.enabled,
      provider: input.provider,
      repositoryId: input.repositoryId || null,
      projectSubdir: input.projectSubdir || null,
      sharedDeps: input.sharedDeps ?? [],
      branchRule: input.branchRule,
      environment: input.environment,
      hostingProjectId: input.hostingProjectId || null,
      allowedOrigin: input.allowedOrigin || null,
      embedMode: input.embedMode,
    }),
  { revalidate: ["/admin", "/portal"] },
);

export const rotateStagingSecretAction = action(
  z.object({ projectId: z.string().min(1) }),
  (input, user) => releases.generateProjectWebhookSecret(user, input.projectId),
  { revalidate: ["/admin"] },
);

export const markReleaseReadAction = action(
  z.object({ releaseId: z.string().min(1) }),
  (input, user) => releases.markReleaseRead(user, input.releaseId),
  { revalidate: ["/portal", "/admin"] },
);

export const updateReleaseNotesAction = action(
  z.object({
    releaseId: z.string().min(1),
    summary: z.string().trim().min(3).max(280),
    added: z.array(z.string().trim().min(1).max(280)).max(30).optional(),
    improved: z.array(z.string().trim().min(1).max(280)).max(30).optional(),
    fixed: z.array(z.string().trim().min(1).max(280)).max(30).optional(),
    removed: z.array(z.string().trim().min(1).max(280)).max(30).optional(),
    testingInstructions: optionalText(500),
  }),
  (input, user) =>
    releases.updateReleaseNotes(user, input.releaseId, {
      summary: input.summary,
      entries: {
        added: input.added ?? [],
        improved: input.improved ?? [],
        fixed: input.fixed ?? [],
        removed: input.removed ?? [],
      },
      testingInstructions: input.testingInstructions ?? null,
    }),
  { revalidate: ["/admin", "/portal"] },
);

export const withdrawReleaseAction = action(
  z.object({ releaseId: z.string().min(1) }),
  (input, user) => releases.withdrawRelease(user, input.releaseId),
  { revalidate: ["/admin", "/portal"] },
);

export const rollbackReleaseAction = action(
  z.object({ projectId: z.string().min(1), targetReleaseId: z.string().min(1) }),
  (input, user) => releases.rollbackToRelease(user, input.projectId, input.targetReleaseId),
  { revalidate: ["/admin", "/portal"] },
);

export const retryReleaseNotificationsAction = action(
  z.object({ releaseId: z.string().min(1) }),
  (input, user) => releases.retryReleaseNotifications(user, input.releaseId),
  { revalidate: ["/admin", "/portal"] },
);

/**
 * Client-side approval bound strictly to one immutable release/build ID.
 * Approving Release A never approves Release B.
 */
export const approveReleaseAction = action(
  z.object({
    projectId: z.string().min(1),
    releaseId: z.string().min(1),
    decision: z.enum(["approved", "changes_requested"]),
    comment: optionalText(2000),
  }),
  async (input, user) => {
    if (!canDecideApprovals(user)) throw new AuthError(403, "Only the client can approve or request changes on a preview build.");
    const project = await requireProject(user, input.projectId);
    const rel = db.select().from(schema.projectReleases).where(and(eq(schema.projectReleases.id, input.releaseId), eq(schema.projectReleases.projectId, project.id))).get();
    if (!rel || rel.status !== "ready") throw new AuthError(404, "Preview release not found.");

    const existing = db
      .select()
      .from(schema.approvals)
      .where(and(eq(schema.approvals.projectId, project.id), eq(schema.approvals.releaseId, rel.id)))
      .get();

    const approvalId = existing?.id ?? uid();
    const now = new Date();
    if (!existing) {
      db.insert(schema.approvals).values({
        id: approvalId,
        organisationId: project.organisationId,
        projectId: project.id,
        type: "staging",
        title: `Staging build Version ${rel.version} (${rel.deploymentId})`,
        description: rel.summary,
        releaseId: rel.id,
        versionLabel: `v${rel.version}`,
        status: input.decision,
        requestedById: project.managerId ?? user.id,
        decidedAt: now,
      }).run();
    } else {
      db.update(schema.approvals)
        .set({ status: input.decision, decidedAt: now })
        .where(eq(schema.approvals.id, approvalId))
        .run();
    }

    db.insert(schema.approvalDecisions).values({
      id: uid(),
      approvalId,
      userId: user.id,
      decision: input.decision,
      comment: input.comment || null,
      versionLabel: `v${rel.version} (${rel.deploymentId})`,
    }).run();

    const verb = input.decision === "approved" ? "approved" : "requested changes on";
    recordActivity({
      organisationId: project.organisationId,
      projectId: project.id,
      actorId: user.id,
      kind: `approval.${input.decision}`,
      summary: `${verb} staging build Version ${rel.version}`,
      targetType: "approval",
      targetId: approvalId,
      href: `/projects/${project.id}/approvals`,
    });
    await notify({
      recipientIds: projectStaffIds(project.id, project.managerId),
      category: "approval",
      title: input.decision === "approved" ? `Approved Version ${rel.version}: ${project.title}` : `Changes requested on Version ${rel.version}: ${project.title}`,
      body: input.comment || rel.summary,
      href: `/projects/${project.id}/approvals`,
      projectId: project.id,
      actorId: user.id,
    });
    publish({ type: "approval.updated", audience: { projectIds: [project.id], staff: true }, payload: { id: approvalId, projectId: project.id, releaseId: rel.id, status: input.decision } });
    return { approvalId, releaseId: rel.id, status: input.decision };
  },
  { revalidate: ["/portal", "/admin"] },
);
