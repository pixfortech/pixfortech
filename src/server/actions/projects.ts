"use server";

import { z } from "zod";
import { action, dateInput, optionalText } from "./shared";
import { HEALTH, MILESTONE_STATUSES, PRIORITIES } from "../db/schema";
import * as projects from "../services/projects";
import * as changelogs from "../services/changelogs";
import * as githubViewer from "../services/github-viewer";

export const createProjectAction = action(
  z.object({
    organisationId: z.string().min(1, "Choose a client."),
    title: z.string().trim().min(3, "Give the project a title."),
    summary: optionalText(),
    categoryPath: optionalText(160),
    requirements: optionalText(8000),
    repoUrl: optionalText(300),
    previewUrl: optionalText(300),
    publicLiveUrl: optionalText(300),
    logoDataUrl: z.string().max(760_000).optional().or(z.literal("")),
    status: z.string().optional(),
    priority: z.enum(PRIORITIES).optional(),
    managerId: z.string().optional().or(z.literal("")),
    startDate: dateInput.optional(),
    targetDate: dateInput.optional(),
    phase: optionalText(80),
  }),
  (input, user) =>
    projects.createProject(user, {
      ...input,
      summary: input.summary || undefined,
      categoryPath: input.categoryPath || null,
      requirements: input.requirements || null,
      repoUrl: input.repoUrl || null,
      previewUrl: input.previewUrl || null,
      publicLiveUrl: input.publicLiveUrl || null,
      logoDataUrl: input.logoDataUrl || null,
      managerId: input.managerId || null,
      phase: input.phase || null,
    }),
  { revalidate: ["/admin", "/portal"] },
);

export const updateProjectAction = action(
  z.object({
    id: z.string(),
    title: z.string().trim().min(3).optional(),
    summary: optionalText(),
    categoryPath: optionalText(160),
    requirements: optionalText(8000),
    repoUrl: optionalText(300),
    previewUrl: optionalText(300),
    publicLiveUrl: optionalText(300),
    logoDataUrl: z.string().max(760_000).optional().or(z.literal("")),
    status: z.string().optional(),
    priority: z.enum(PRIORITIES).optional(),
    health: z.enum(HEALTH).optional(),
    progress: z.coerce.number().min(0).max(100).optional(),
    managerId: z.string().optional().or(z.literal("")),
    startDate: dateInput.optional(),
    targetDate: dateInput.optional(),
    phase: optionalText(80),
    workflow: z.array(z.string().min(1).max(40)).max(30).nullable().optional(),
  }),
  async (input, user) => {
    const { id, ...patch } = input;
    await projects.updateProject(user, id, {
      ...patch,
      summary: patch.summary === "" ? null : patch.summary,
      categoryPath: patch.categoryPath === "" ? null : patch.categoryPath,
      requirements: patch.requirements === "" ? null : patch.requirements,
      repoUrl: patch.repoUrl === "" ? null : patch.repoUrl,
      previewUrl: patch.previewUrl === "" ? null : patch.previewUrl,
      publicLiveUrl: patch.publicLiveUrl === "" ? null : patch.publicLiveUrl,
      logoDataUrl: patch.logoDataUrl === "" ? undefined : patch.logoDataUrl,
      managerId: patch.managerId === "" ? null : patch.managerId,
      phase: patch.phase === "" ? null : patch.phase,
    });
  },
  { revalidate: ["/admin", "/portal"] },
);

export const setProjectMembersAction = action(
  z.object({ projectId: z.string(), members: z.array(z.object({ userId: z.string(), role: z.enum(["manager", "member", "client"]) })) }),
  (input, user) => projects.setProjectMembers(user, input.projectId, input.members),
  { revalidate: ["/admin", "/portal"] },
);

export const grantProjectAccessAction = action(
  z.object({
    projectId: z.string().min(1),
    email: z.string().trim().email("Enter a valid email address."),
    name: optionalText(80),
    accessRole: z.enum(["client", "manager", "member"]).default("client"),
  }),
  (input, user) => projects.grantProjectAccessByEmail(user, input.projectId, { email: input.email, name: input.name || undefined, accessRole: input.accessRole }),
  { revalidate: ["/admin", "/portal"] },
);

export const publishChangelogAction = action(
  z.object({
    projectId: z.string().min(1),
    version: z.string().trim().min(1, "Give this update a version, e.g. v1.0."),
    summary: z.string().trim().min(4, "Add a short summary of what changed."),
    added: optionalText(2000),
    improved: optionalText(2000),
    fixed: optionalText(2000),
    testingNotes: optionalText(1000),
    timezone: optionalText(60),
  }),
  (input, user) =>
    changelogs.publishProjectChangelog(user, input.projectId, {
      version: input.version,
      summary: input.summary,
      added: (input.added ?? "").split("\n").map((s) => s.trim()).filter(Boolean),
      improved: (input.improved ?? "").split("\n").map((s) => s.trim()).filter(Boolean),
      fixed: (input.fixed ?? "").split("\n").map((s) => s.trim()).filter(Boolean),
      testingNotes: input.testingNotes || undefined,
      timezone: input.timezone || "Asia/Kolkata",
    }),
  { revalidate: ["/admin", "/portal"] },
);

export const rotateChangelogShareTokenAction = action(
  z.object({ projectId: z.string().min(1) }),
  (input, user) => changelogs.rotateChangelogShareToken(user, input.projectId),
  { revalidate: ["/admin", "/portal"] },
);

export const createMilestoneAction = action(
  z.object({ projectId: z.string(), title: z.string().trim().min(2, "Give the milestone a title."), description: optionalText(), status: z.enum(MILESTONE_STATUSES).optional(), ownerId: z.string().optional().or(z.literal("")), startDate: dateInput.optional(), dueDate: dateInput.optional(), clientVisible: z.coerce.boolean().optional(), requiresApproval: z.coerce.boolean().optional(), dependsOnId: z.string().optional().or(z.literal("")) }),
  (input, user) => projects.createMilestone(user, input.projectId, { ...input, description: input.description || undefined, ownerId: input.ownerId || null, dependsOnId: input.dependsOnId || null }),
  { revalidate: ["/admin", "/portal"] },
);

export const updateMilestoneAction = action(
  z.object({ id: z.string(), title: z.string().trim().min(2).optional(), description: optionalText(), status: z.enum(MILESTONE_STATUSES).optional(), progress: z.coerce.number().min(0).max(100).optional(), ownerId: z.string().optional().or(z.literal("")), startDate: dateInput.optional(), dueDate: dateInput.optional(), clientVisible: z.coerce.boolean().optional(), requiresApproval: z.coerce.boolean().optional() }),
  async (input, user) => { const { id, ...patch } = input; await projects.updateMilestone(user, id, { ...patch, description: patch.description === "" ? undefined : patch.description, ownerId: patch.ownerId === "" ? null : patch.ownerId }); },
  { revalidate: ["/admin", "/portal"] },
);

export const connectGithubRepoAction = action(
  z.object({
    projectId: z.string().min(1),
    repo: z.string().trim().min(3, "Enter owner/repo or a GitHub URL."),
    branch: optionalText(100),
    previewUrl: optionalText(300),
  }),
  (input, user) =>
    githubViewer.connectGithubRepo(user, input.projectId, {
      repo: input.repo,
      branch: input.branch || undefined,
      previewUrl: input.previewUrl || undefined,
    }),
  { revalidate: ["/admin", "/portal"] },
);

export const shareCommitForComparisonAction = action(
  z.object({
    projectId: z.string().min(1),
    commitSha: z.string().trim().min(6, "Enter a commit SHA."),
    commitMessage: z.string().trim().min(2, "Enter a commit summary."),
    branchName: optionalText(100),
    previewUrl: z.string().trim().url("Enter a valid https:// comparison URL."),
  }),
  (input, user) =>
    githubViewer.shareCommitForComparison(user, input.projectId, {
      commitSha: input.commitSha,
      commitMessage: input.commitMessage,
      branchName: input.branchName || "main",
      previewUrl: input.previewUrl,
    }),
  { revalidate: ["/admin", "/portal"] },
);

export const revokeCommitShareAction = action(
  z.object({ projectId: z.string().min(1), shareId: z.string().min(1) }),
  (input, user) => githubViewer.revokeCommitShare(user, input.projectId, input.shareId),
  { revalidate: ["/admin", "/portal"] },
);
