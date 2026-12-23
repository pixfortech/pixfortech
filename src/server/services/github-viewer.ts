import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "../db";
import { isAdmin, type Actor } from "../auth/permissions";
import { AuthError } from "../auth/session";
import { projectClientIds, requireProject } from "./access";
import { recordActivity, recordAudit } from "./activity";
import { notify } from "./notifications";
import { uid } from "./ids";

export type RepoCommitSummary = {
  sha: string;
  shortSha: string;
  message: string;
  date: string;
};

export type GithubViewerSnapshot = {
  repo: string | null;
  defaultBranch: string | null;
  latestCommit: RepoCommitSummary | null;
  olderCommits: RepoCommitSummary[];
  fetchError: string | null;
};

/** Normalizes "https://github.com/owner/repo" or "owner/repo" into "owner/repo". */
export function normalizeGithubRepo(raw: string): string {
  const cleaned = raw.trim().replace(/\.git$/i, "").replace(/\/+$/, "");
  const match = cleaned.match(/^(?:https?:\/\/github\.com\/)?([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)$/);
  if (!match) {
    throw new AuthError(422, "Enter a valid GitHub repository like owner/repo or https://github.com/owner/repo.");
  }
  return match[1];
}

function githubHeaders(): Record<string, string> {
  const h: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "pixfortech-viewer",
  };
  if (process.env.GITHUB_TOKEN) h.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return h;
}

/**
 * Queries GitHub for the repository's default (latest) branch and recent commits.
 * Admin-only commit list: never call this for client users directly (clients only
 * receive the default branch name + commits explicitly shared by an admin).
 */
export async function fetchGithubViewerSnapshot(repo: string | null, savedBranch: string | null, includeOlderCommits: boolean): Promise<GithubViewerSnapshot> {
  if (!repo) {
    return { repo: null, defaultBranch: null, latestCommit: null, olderCommits: [], fetchError: null };
  }
  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), 4500);
  try {
    let branch = savedBranch;
    if (!branch) {
      const repoRes = await fetch(`https://api.github.com/repos/${repo}`, { headers: githubHeaders(), signal: ctrl.signal, cache: "no-store" });
      if (!repoRes.ok) {
        return {
          repo,
          defaultBranch: savedBranch ?? "main",
          latestCommit: null,
          olderCommits: [],
          fetchError: repoRes.status === 404 ? "Repository is private or not found (set GITHUB_TOKEN to inspect private repos)." : `GitHub API returned HTTP ${repoRes.status}.`,
        };
      }
      const repoJson = (await repoRes.json()) as { default_branch?: string };
      branch = repoJson.default_branch || "main";
    }

    if (!includeOlderCommits) {
      return { repo, defaultBranch: branch, latestCommit: null, olderCommits: [], fetchError: null };
    }

    const commitsRes = await fetch(
      `https://api.github.com/repos/${repo}/commits?sha=${encodeURIComponent(branch)}&per_page=8`,
      { headers: githubHeaders(), signal: ctrl.signal, cache: "no-store" },
    );
    if (!commitsRes.ok) {
      return {
        repo,
        defaultBranch: branch,
        latestCommit: null,
        olderCommits: [],
        fetchError: commitsRes.status === 404 ? "Repository commits unavailable (private repo or branch not found)." : `Could not fetch commits (HTTP ${commitsRes.status}).`,
      };
    }
    const raw = (await commitsRes.json()) as Array<{
      sha: string;
      commit?: { message?: string; author?: { date?: string } };
    }>;
    const mapped: RepoCommitSummary[] = raw.map((c) => ({
      sha: c.sha,
      shortSha: c.sha.slice(0, 7),
      message: (c.commit?.message ?? "Commit").split("\n")[0].slice(0, 120),
      date: c.commit?.author?.date ?? "",
    }));
    return {
      repo,
      defaultBranch: branch,
      latestCommit: mapped[0] ?? null,
      olderCommits: mapped.slice(1),
      fetchError: null,
    };
  } catch {
    return { repo, defaultBranch: savedBranch ?? "main", latestCommit: null, olderCommits: [], fetchError: "GitHub lookup timed out; using saved branch." };
  } finally {
    clearTimeout(timeout);
  }
}

export async function connectGithubRepo(
  actor: Actor,
  projectId: string,
  input: { repo: string; branch?: string; previewUrl?: string },
) {
  if (!isAdmin(actor)) throw new AuthError(403, "Only admins can connect a GitHub repository.");
  const project = await requireProject(actor, projectId);
  const normalized = normalizeGithubRepo(input.repo);
  let branch = input.branch?.trim() || "";

  if (!branch) {
    const snap = await fetchGithubViewerSnapshot(normalized, null, false);
    branch = snap.defaultBranch || "main";
  }

  const patch: Partial<typeof schema.projects.$inferInsert> = {
    githubRepo: normalized,
    githubDefaultBranch: branch,
    repoUrl: `https://github.com/${normalized}`,
    updatedAt: new Date(),
  };
  if (input.previewUrl?.trim()) {
    const u = new URL(input.previewUrl.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new AuthError(422, "Preview URL must use https:// or http://.");
    patch.previewUrl = u.toString();
  }

  await db.update(schema.projects).set(patch).where(eq(schema.projects.id, projectId));
  await recordActivity({
    organisationId: project.organisationId,
    projectId,
    actorId: actor.id,
    kind: "project.github_connected",
    summary: `connected GitHub repository ${normalized} (default branch: ${branch})`,
    targetType: "project",
    targetId: projectId,
    href: `/projects/${projectId}`,
    internal: true,
  });
  await recordAudit({
    actorId: actor.id,
    action: "project.github.connect",
    targetType: "project",
    targetId: projectId,
    metadata: { repo: normalized, branch },
  });

  return { repo: normalized, defaultBranch: branch };
}

export async function listSharedCommits(actor: Actor, projectId: string) {
  await requireProject(actor, projectId);
  return db
    .select()
    .from(schema.projectCommitShares)
    .where(and(eq(schema.projectCommitShares.projectId, projectId), eq(schema.projectCommitShares.active, true)))
    .orderBy(desc(schema.projectCommitShares.createdAt));
}

export async function shareCommitForComparison(
  actor: Actor,
  projectId: string,
  input: { commitSha: string; commitMessage: string; branchName: string; previewUrl: string },
) {
  if (!isAdmin(actor)) throw new AuthError(403, "Only admins can share older commits with clients for comparison.");
  const project = await requireProject(actor, projectId);
  const u = new URL(input.previewUrl.trim());
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new AuthError(422, "Comparison preview URL must use https:// or http://.");

  const id = uid();
  const shortSha = input.commitSha.trim().slice(0, 7);
  await db.insert(schema.projectCommitShares).values({
    id,
    projectId,
    commitSha: input.commitSha.trim(),
    commitMessage: input.commitMessage.trim().slice(0, 140),
    branchName: input.branchName.trim() || project.githubDefaultBranch || "main",
    previewUrl: u.toString(),
    sharedById: actor.id,
    active: true,
  });

  await recordActivity({
    organisationId: project.organisationId,
    projectId,
    actorId: actor.id,
    kind: "viewer.commit_shared",
    summary: `shared older commit ${shortSha} for client comparison`,
    targetType: "project",
    targetId: projectId,
    href: `/projects/${projectId}`,
  });

  await notify({
    recipientIds: await projectClientIds(projectId, project.organisationId),
    category: "project",
    title: `${project.title} — Older build (${shortSha}) shared for comparison`,
    body: `An admin shared commit ${shortSha} (“${input.commitMessage.trim()}”) so you can compare it with the latest branch in the in-app viewer.`,
    href: `/projects/${projectId}`,
    projectId,
    actorId: actor.id,
  });

  await recordAudit({
    actorId: actor.id,
    action: "project.commit_share.create",
    targetType: "project",
    targetId: projectId,
    metadata: { shareId: id, commitSha: input.commitSha.trim() },
  });

  return { id };
}

export async function revokeCommitShare(actor: Actor, projectId: string, shareId: string) {
  if (!isAdmin(actor)) throw new AuthError(403, "Only admins can revoke shared commit comparisons.");
  await requireProject(actor, projectId);
  await db
    .update(schema.projectCommitShares)
    .set({ active: false })
    .where(and(eq(schema.projectCommitShares.id, shareId), eq(schema.projectCommitShares.projectId, projectId)));
  await recordAudit({
    actorId: actor.id,
    action: "project.commit_share.revoke",
    targetType: "project",
    targetId: projectId,
    metadata: { shareId },
  });
}
