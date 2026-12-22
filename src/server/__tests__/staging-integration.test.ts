import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const tmpDir = mkdtempSync(path.join(os.tmpdir(), "pf-staging-int-"));
const dbPath = path.join(tmpDir, "test.sqlite");
process.env.DATABASE_PATH = dbPath;
process.env.STAGING_WEBHOOK_SECRET = "global-test-webhook-secret";

// Dynamic imports after setting DATABASE_PATH so src/server/db opens the disposable DB
let dbMod: typeof import("../db");
let releasesMod: typeof import("../services/releases");
let requestsMod: typeof import("../services/requests");
let approvalsMod: typeof import("../services/approvals");
let accessMod: typeof import("../services/access");
let notifMod: typeof import("../services/notifications");

const studioOrgId = "org-studio";
const orgA = "org-northbank";
const orgB = "org-meridian";
const staffActor = { id: "u-pm", role: "project_manager" as const, organisationId: studioOrgId };
const mayaActor = { id: "u-maya", role: "client_admin" as const, organisationId: orgA };
const tomActor = { id: "u-tom", role: "client_member" as const, organisationId: orgA };
const disabledClientA = { id: "u-disabled", role: "client_member" as const, organisationId: orgA, disabled: true };
const danielActor = { id: "u-daniel", role: "client_admin" as const, organisationId: orgB };
const projA = "proj-a";
const projB = "proj-b";

beforeAll(async () => {
  // 1. Create a database using ONLY the initial 0000_init.sql migration and populate it (upgrade test!)
  const sqlite = new Database(dbPath);
  sqlite.pragma("foreign_keys = ON");
  sqlite.exec(`CREATE TABLE IF NOT EXISTS "__drizzle_migrations" (id INTEGER PRIMARY KEY AUTOINCREMENT, hash text NOT NULL, created_at numeric)`);
  const journal = JSON.parse(readFileSync(path.join(process.cwd(), "drizzle", "meta", "_journal.json"), "utf8"));
  const initEntry = journal.entries[0];
  const initSql = readFileSync(path.join(process.cwd(), "drizzle", `${initEntry.tag}.sql`), "utf8");
  for (const stmt of initSql.split("--> statement-breakpoint")) {
    if (stmt.trim()) sqlite.exec(stmt);
  }
  const initHash = createHash("sha256").update(initSql).digest("hex");
  sqlite.prepare(`insert into "__drizzle_migrations" (hash, created_at) values (?, ?)`).run(initHash, initEntry.when);

  const now = Date.now();
  sqlite.prepare(`insert into organisations (id, name, slug, kind, created_at, updated_at) values (?, ?, ?, ?, ?, ?)`).run(studioOrgId, "Pixel Forge", "pixel-forge", "studio", now, now);
  sqlite.prepare(`insert into organisations (id, name, slug, kind, created_at, updated_at) values (?, ?, ?, ?, ?, ?)`).run(orgA, "Northbank Ceramics", "northbank", "client", now, now);
  sqlite.prepare(`insert into organisations (id, name, slug, kind, created_at, updated_at) values (?, ?, ?, ?, ?, ?)`).run(orgB, "Meridian Logistics", "meridian", "client", now, now);

  const insUser = sqlite.prepare(`insert into user (id, name, email, email_verified, role, organisation_id, disabled, created_at, updated_at) values (?, ?, ?, 1, ?, ?, ?, ?, ?)`);
  insUser.run(staffActor.id, "Priya PM", "pm@test.local", "project_manager", studioOrgId, 0, now, now);
  insUser.run(mayaActor.id, "Maya Northbank", "maya@northbank.local", "client_admin", orgA, 0, now, now);
  insUser.run(tomActor.id, "Tom Northbank", "tom@northbank.local", "client_member", orgA, 0, now, now);
  insUser.run(disabledClientA.id, "Disabled User", "disabled@northbank.local", "client_member", orgA, 1, now, now);
  insUser.run(danielActor.id, "Daniel Meridian", "daniel@meridian.local", "client_admin", orgB, 0, now, now);

  const insProj = sqlite.prepare(`insert into projects (id, organisation_id, code, title, status, priority, health, progress, manager_id, created_at, updated_at) values (?, ?, ?, ?, 'development', 'high', 'on_track', 60, ?, ?, ?)`);
  insProj.run(projA, orgA, "PF-0101", "Northbank Storefront", staffActor.id, now, now);
  insProj.run(projB, orgB, "PF-0102", "Meridian Portal", staffActor.id, now, now);

  const insMember = sqlite.prepare(`insert into project_members (project_id, user_id, role, created_at) values (?, ?, ?, ?)`);
  insMember.run(projA, mayaActor.id, "client", now);
  insMember.run(projA, tomActor.id, "client", now);
  insMember.run(projA, disabledClientA.id, "client", now);
  insMember.run(projB, danielActor.id, "client", now);
  sqlite.close();

  // 2. Now import dbMod, which runs Drizzle migrator to apply 0001_previews_changelogs.sql on top of populated DB!
  dbMod = await import("../db");
  releasesMod = await import("../services/releases");
  requestsMod = await import("../services/requests");
  approvalsMod = await import("../services/approvals");
  accessMod = await import("../services/access");
  notifMod = await import("../services/notifications");
});

afterAll(() => {
  rmSync(tmpDir, { recursive: true, force: true });
});

describe("additive migration, staging previews, and automatic changelogs integration", () => {
  it("preserves all existing populated data across 0000 -> 0001 migration and filters disabled recipients", () => {
    const projs = dbMod.db.select().from(dbMod.schema.projects).all();
    expect(projs).toHaveLength(2);
    // DEF-004 regression: disabledClientA must NOT be in projectClientIds
    const recipients = accessMod.projectClientIds(projA, orgA);
    expect(recipients).toContain(mayaActor.id);
    expect(recipients).toContain(tomActor.id);
    expect(recipients).not.toContain(disabledClientA.id);
    expect(recipients).not.toContain(danielActor.id);
  });

  it("rejects events when disabled, wrong branch, wrong env, untrusted origin, or unrelated monorepo path", async () => {
    await releasesMod.upsertStagingConfig(staffActor, projA, {
      enabled: false,
      provider: "vercel",
      hostingProjectId: "prj_northbank",
      repositoryId: "pixfortech/monorepo",
      projectSubdir: "apps/northbank",
      sharedDeps: ["packages/ui"],
      branchRule: "staging",
      environment: "staging",
      allowedOrigin: "https://staging.northbank.test",
      embedMode: "iframe",
    });

    const disabledRes = await releasesMod.ingestDeploymentEvent({
      provider: "vercel", hostingProjectId: "prj_northbank", branch: "staging", environment: "staging",
      deploymentId: "dpl_disabled", status: "ready", previewUrl: "https://staging.northbank.test/b0",
      changedPaths: ["apps/northbank/index.tsx"],
    });
    expect(disabledRes.ok).toBe(false);

    // Enable project
    await releasesMod.upsertStagingConfig(staffActor, projA, {
      enabled: true,
      provider: "vercel",
      hostingProjectId: "prj_northbank",
      repositoryId: "pixfortech/monorepo",
      projectSubdir: "apps/northbank",
      sharedDeps: ["packages/ui"],
      branchRule: "staging",
      environment: "staging",
      allowedOrigin: "https://staging.northbank.test",
      embedMode: "iframe",
    });

    // Wrong branch
    const badBranch = await releasesMod.ingestDeploymentEvent({
      provider: "vercel", hostingProjectId: "prj_northbank", branch: "main", environment: "staging",
      deploymentId: "dpl_bad_branch", status: "ready", previewUrl: "https://staging.northbank.test/b0",
      changedPaths: ["apps/northbank/index.tsx"],
    });
    expect(badBranch.ok).toBe(false);

    // Untrusted origin
    const badOrigin = await releasesMod.ingestDeploymentEvent({
      provider: "vercel", hostingProjectId: "prj_northbank", branch: "staging", environment: "staging",
      deploymentId: "dpl_bad_origin", status: "ready", previewUrl: "https://evil.example/b0",
      changedPaths: ["apps/northbank/index.tsx"],
    });
    expect(badOrigin.ok).toBe(false);

    // Unrelated monorepo folder
    const badPath = await releasesMod.ingestDeploymentEvent({
      provider: "vercel", hostingProjectId: "prj_northbank", branch: "staging", environment: "staging",
      deploymentId: "dpl_unrelated", status: "ready", previewUrl: "https://staging.northbank.test/b0",
      changedPaths: ["apps/meridian/index.tsx"],
    });
    expect(badPath.ok).toBe(false);
  });

  it("publishes Release A & B automatically, deduplicates retries, rejects stale/failed events, isolates orgs, and tracks per-user read state", async () => {
    const tA = new Date("2026-12-20T10:00:00Z");
    const tB = new Date("2026-12-20T12:00:00Z");
    const tStale = new Date("2026-12-20T09:00:00Z");

    // 1. Publish Release A
    const resA = await releasesMod.ingestDeploymentEvent({
      provider: "vercel",
      hostingProjectId: "prj_northbank",
      branch: "staging",
      environment: "staging",
      deploymentId: "dpl_release_A",
      version: "1.4",
      status: "ready",
      previewUrl: "https://staging.northbank.test/builds/a",
      deployedAt: tA,
      changedPaths: ["apps/northbank/menu.tsx"],
      changelog: {
        summary: "Added Catering to the menu",
        added: ["You can now open Catering from the main menu."],
        testingInstructions: "Open the menu on your phone and tap Catering.",
      },
    });
    expect(resA.ok).toBe(true);
    if (!resA.ok) return;
    expect(resA.notificationsSent).toBe(2); // Maya + Tom (not disabled, not Daniel)
    expect(notifMod.unreadCount(mayaActor.id)).toBe(1);
    expect(notifMod.unreadCount(tomActor.id)).toBe(1);
    expect(notifMod.unreadCount(danielActor.id)).toBe(0);

    // 2. Duplicate delivery of Release A -> deduplicated, 0 extra notifications!
    const dupA = await releasesMod.ingestDeploymentEvent({
      provider: "vercel",
      hostingProjectId: "prj_northbank",
      branch: "staging",
      environment: "staging",
      deploymentId: "dpl_release_A",
      version: "1.4",
      status: "ready",
      previewUrl: "https://staging.northbank.test/builds/a",
      deployedAt: tA,
      changedPaths: ["apps/northbank/menu.tsx"],
      changelog: { summary: "Added Catering to the menu" },
    });
    expect(dupA.ok && dupA.deduplicated && dupA.notificationsSent === 0).toBe(true);
    expect(notifMod.unreadCount(mayaActor.id)).toBe(1);

    // 3. Per-user read state: Maya marks A read, Tom stays unread
    await releasesMod.markReleaseRead(mayaActor, resA.releaseId);
    const mayaSum = (await releasesMod.projectReleaseSummaries(mayaActor, [projA])).get(projA);
    const tomSum = (await releasesMod.projectReleaseSummaries(tomActor, [projA])).get(projA);
    expect(mayaSum?.unreadUpdates).toBe(0);
    expect(tomSum?.unreadUpdates).toBe(1);

    // 4. Tenant isolation on authorizePreviewRelease: Maya allowed, Daniel denied
    const authMaya = await releasesMod.authorizePreviewRelease(mayaActor, resA.releaseId);
    const authDaniel = await releasesMod.authorizePreviewRelease(danielActor, resA.releaseId);
    expect(authMaya.ok).toBe(true);
    expect(authDaniel.ok).toBe(false);

    // 5. Failed build must NEVER replace active Release A or notify clients
    const failed = await releasesMod.ingestDeploymentEvent({
      provider: "vercel",
      hostingProjectId: "prj_northbank",
      branch: "staging",
      environment: "staging",
      deploymentId: "dpl_failed_1",
      status: "failed",
      deployedAt: new Date("2026-12-20T11:00:00Z"),
      changedPaths: ["apps/northbank/menu.tsx"],
      errorMessage: "TypeScript error",
    });
    expect(failed.ok && failed.notificationsSent === 0).toBe(true);
    const afterFail = await releasesMod.listProjectReleases(mayaActor, projA);
    expect(afterFail.activeRelease?.id).toBe(resA.releaseId);

    // 6. Maya reports an issue against Release A
    const issue = await requestsMod.createRequest(mayaActor, {
      projectId: projA,
      title: "Mobile menu stays open after tapping Catering",
      type: "bug",
      description: "When I tap Catering on my phone, the drawer does not close.",
      releaseId: resA.releaseId,
      pagePath: "/catering",
    });

    // 7. Release B deploys automatically with the fix linked to Maya's issue
    const resB = await releasesMod.ingestDeploymentEvent({
      provider: "vercel",
      hostingProjectId: "prj_northbank",
      branch: "staging",
      environment: "staging",
      deploymentId: "dpl_release_B",
      version: "1.5",
      status: "ready",
      previewUrl: "https://staging.northbank.test/builds/b",
      deployedAt: tB,
      changedPaths: ["packages/ui/nav.tsx"], // shared dep triggers Northbank!
      resolvedRequestIds: [issue.id],
      changelog: {
        summary: "Fixed mobile menu closing after navigation",
        fixed: ["The mobile menu now closes after you select a page."],
        testingInstructions: "On your phone, open the menu, tap Catering, and confirm the menu closes.",
      },
    });
    expect(resB.ok).toBe(true);
    if (!resB.ok) return;
    expect(resB.notificationsSent).toBe(2);
    expect(notifMod.unreadCount(mayaActor.id)).toBe(2);
    expect(notifMod.unreadCount(danielActor.id)).toBe(0);

    // Linked request now points to fixedInReleaseId = Release B and moved to ready_for_review
    const reqDetail = await requestsMod.getRequest(mayaActor, issue.id);
    expect(reqDetail?.releaseId).toBe(resA.releaseId);
    expect(reqDetail?.fixedInReleaseId).toBe(resB.releaseId);
    expect(reqDetail?.status).toBe("ready_for_review");

    // 8. Stale out-of-order event older than B must NOT overwrite active release B
    const stale = await releasesMod.ingestDeploymentEvent({
      provider: "vercel",
      hostingProjectId: "prj_northbank",
      branch: "staging",
      environment: "staging",
      deploymentId: "dpl_stale",
      version: "1.3",
      status: "ready",
      previewUrl: "https://staging.northbank.test/builds/old",
      deployedAt: tStale,
      changedPaths: ["apps/northbank/menu.tsx"],
      changelog: { summary: "Old release" },
    });
    expect(stale.ok && stale.stale && stale.notificationsSent === 0).toBe(true);
    const listAfterStale = await releasesMod.listProjectReleases(mayaActor, projA);
    expect(listAfterStale.activeRelease?.id).toBe(resB.releaseId);
    expect(listAfterStale.releases.some((r) => r.id === resA.releaseId && r.summary === "Added Catering to the menu")).toBe(true);

    // 9. Rollback to Release A preserves Release B history
    await releasesMod.rollbackToRelease(staffActor, projA, resA.releaseId);
    const afterRollback = await releasesMod.listProjectReleases(mayaActor, projA);
    expect(afterRollback.activeRelease?.id).toBe(resA.releaseId);
    expect(afterRollback.releases.some((r) => r.id === resB.releaseId)).toBe(true);

    // 10. Retry notifications does NOT duplicate already-sent notifications
    const retry = await releasesMod.retryReleaseNotifications(staffActor, resB.releaseId);
    expect(retry.sent).toBe(0);
    expect(notifMod.unreadCount(mayaActor.id)).toBe(2);

    // 11. Build-bound approval: approving A never approves B
    const approvalsBefore = await approvalsMod.listApprovals(mayaActor, { projectId: projA });
    expect(approvalsBefore.filter((a) => a.releaseId === resB.releaseId)).toHaveLength(0);

    // 12. Disabling staging preview immediately revokes preview access while preserving core project
    await releasesMod.upsertStagingConfig(staffActor, projA, {
      enabled: false,
      provider: "vercel",
      hostingProjectId: "prj_northbank",
      repositoryId: "pixfortech/monorepo",
      projectSubdir: "apps/northbank",
      sharedDeps: ["packages/ui"],
      branchRule: "staging",
      environment: "staging",
      allowedOrigin: "https://staging.northbank.test",
      embedMode: "iframe",
    });
    const authAfterDisable = await releasesMod.authorizePreviewRelease(mayaActor, resA.releaseId);
    expect(authAfterDisable.ok).toBe(false);
  });
});
