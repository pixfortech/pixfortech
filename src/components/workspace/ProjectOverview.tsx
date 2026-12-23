import Link from "next/link";
import type { SessionUser } from "@/server/auth/session";
import { listMilestones, type getProject } from "@/server/services/projects";
import { listRequests } from "@/server/services/requests";
import { listTasks } from "@/server/services/tasks";
import { listActivity } from "@/server/services/activity";
import { listApprovals } from "@/server/services/approvals";
import { listFiles } from "@/server/services/files";
import { listProjectChangelogs } from "@/server/services/changelogs";
import { fetchGithubViewerSnapshot, listSharedCommits } from "@/server/services/github-viewer";
import { canManageProjects, isAdmin, isStaff } from "@/server/auth/permissions";
import { Avatar, Badge, Card, CardHeader, fmtDate, humanise, Progress, Stat, statusTone } from "@/components/app/primitives";
import { site } from "@/lib/content";
import { RequestList, TaskList } from "./lists";
import { ActivityFeed } from "./ActivityFeed";
import { FileList } from "./FileList";
import { SiteViewer } from "./SiteViewer";
import { ProjectChangelog } from "./ProjectChangelog";
import { GrantEmailAccessForm } from "./forms";

export async function ProjectOverview({ user, project, area }: { user: SessionUser; project: Awaited<ReturnType<typeof getProject>>; area: "portal" | "admin" }) {
  const staff = isStaff(user);
  const canManage = canManageProjects(user);
  const adminUser = isAdmin(user);
  const [milestones, requests, tasks, approvals, files, changelogs, sharedCommits, githubSnap] = await Promise.all([
    listMilestones(user, project.id),
    listRequests(user, { projectId: project.id, open: true }),
    listTasks(user, { projectId: project.id }),
    listApprovals(user, { projectId: project.id, status: "pending" }),
    listFiles(user, { projectId: project.id }),
    listProjectChangelogs(user, project.id),
    listSharedCommits(user, project.id),
    area === "admin"
      ? fetchGithubViewerSnapshot(project.githubRepo ?? null, project.githubDefaultBranch ?? null, adminUser)
      : Promise.resolve({ repo: null, defaultBranch: null, latestCommit: null, olderCommits: [], fetchError: null }),
  ]);
  const activity = await listActivity(user, { projectIds: [project.id], limit: 8 });
  const openTasks = tasks.filter((t) => t.status !== "done");
  const next = milestones.find((m) => m.status !== "completed");
  const completedCount = milestones.filter((m) => m.status === "completed").length;

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="flex min-w-0 flex-col gap-6 lg:col-span-8">
        {project.summary && (
          <Card data-testid="project-brand-overview">
            <CardHeader title={`About ${project.title}`} />
            <div className="px-5 pb-5">
              <p className="whitespace-pre-line text-[0.9375rem] leading-relaxed text-bone-200">{project.summary}</p>
            </div>
          </Card>
        )}

        {project.requirements && (
          <Card data-testid="project-requirements">
            <CardHeader title="Project requirements & scope" description="Agreed deliverables, structure, and acceptance criteria." />
            <div className="px-5 pb-5">
              <pre className="whitespace-pre-wrap font-sans text-[0.875rem] leading-relaxed text-bone-200">{project.requirements}</pre>
            </div>
          </Card>
        )}

        <SiteViewer
          projectId={project.id}
          projectTitle={project.title}
          previewUrl={project.previewUrl ?? null}
          publicLiveUrl={project.publicLiveUrl ?? null}
          github={githubSnap}
          sharedCommits={sharedCommits}
          isAdminUser={adminUser && area === "admin"}
          area={area}
          settingsHref={canManage && area === "admin" ? `/admin/projects/${project.id}/settings` : undefined}
        />

        <ProjectChangelog
          projectId={project.id}
          entries={changelogs}
          shareToken={project.changelogShareToken ?? null}
          siteOrigin={process.env.NEXT_PUBLIC_APP_URL ?? site.url}
          canPublish={canManage}
        />

        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="Open requests" value={requests.length} href={`/${area}/projects/${project.id}/requests`} />
          <Stat label={staff ? "Open tasks" : "Work in progress"} value={openTasks.length} href={staff ? `/admin/projects/${project.id}/tasks` : undefined} />
          <Stat label="Pending approvals" value={approvals.length} tone={approvals.length ? "hot" : "default"} href={`/${area}/projects/${project.id}/approvals`} />
        </div>

        <Card>
          <CardHeader
            title={`Roadmap & milestones (${completedCount}/${milestones.length} done)`}
            action={<Link href={`/${area}/projects/${project.id}/timeline`} className="text-[0.75rem] text-forge-300">Full timeline</Link>}
            description={next ? `Next up: ${next.title}${next.dueDate ? `, due ${fmtDate(next.dueDate)}` : ""}` : "All milestones complete."}
          />
          <ol className="px-5 pb-5">
            {milestones.map((m) => (
              <li key={m.id} className="grid grid-cols-[1fr_auto] items-center gap-3 border-b border-line-faint py-2.5 last:border-0 sm:grid-cols-[1fr_10rem_auto]">
                <div className="min-w-0">
                  <span className="flex items-center gap-2 text-[0.875rem] text-bone-50">
                    <span aria-hidden="true" className={m.status === "completed" ? "text-[#7ed0a2]" : "text-bone-500"}>
                      {m.status === "completed" ? "✓" : "○"}
                    </span>
                    <span className="truncate">{m.title}</span>
                  </span>
                  {m.dueDate && <span className="block pl-5 text-[0.6875rem] text-bone-400">Due {fmtDate(m.dueDate)}</span>}
                </div>
                <Progress value={m.progress} tone={m.status === "completed" ? "good" : "hot"} className="hidden sm:flex" label={`${m.title} progress`} />
                <Badge tone={statusTone(m.status)}>{humanise(m.status)}</Badge>
              </li>
            ))}
            {milestones.length === 0 && <li className="text-[0.8125rem] text-bone-400">No milestones yet.</li>}
          </ol>
        </Card>

        {canManage && area === "admin" && (
          <Card>
            <CardHeader title="Grant project access by email" description="Give clients, project managers, or developers access by email and notify them automatically." />
            <div className="px-5 pb-5">
              <GrantEmailAccessForm projectId={project.id} />
            </div>
          </Card>
        )}

        <section><div className="mb-3 flex items-center justify-between"><h2 className="text-[0.9375rem] font-semibold">Open requests</h2><Link href={`/${area}/projects/${project.id}/requests`} className="text-[0.75rem] text-forge-300">All</Link></div><RequestList requests={requests.slice(0, 5)} area={area} /></section>
        {(staff || openTasks.length > 0) && <section><div className="mb-3 flex items-center justify-between"><h2 className="text-[0.9375rem] font-semibold">{staff ? "Tasks" : "Work in progress"}</h2>{staff && <Link href={`/admin/projects/${project.id}/tasks`} className="text-[0.75rem] text-forge-300">Board</Link>}</div><TaskList tasks={openTasks.slice(0, 6)} area={area} emptyTitle="No open tasks" emptyBody="Everything is done or nothing is planned yet." /></section>}
      </div>
      <aside className="flex flex-col gap-6 lg:col-span-4">
        <Card>
          <CardHeader title="Team" description="Click any published profile to view projects handled, progress report, changes, and Pixel Rating." />
          <ul className="flex flex-col gap-2 px-5 pb-5">
            {project.manager && (
              <li className="flex items-center justify-between gap-2 text-[0.8125rem]">
                <span className="flex min-w-0 items-center gap-2">
                  <Avatar name={project.manager.name} image={project.manager.image} size={22} />
                  {project.manager.publicProfile && project.manager.publicSlug ? (
                    <Link href={`/people/${project.manager.publicSlug}`} className="truncate font-medium text-bone-50 hover:text-forge-300">
                      {project.manager.name}
                    </Link>
                  ) : (
                    <span className="truncate text-bone-50">{project.manager.name}</span>
                  )}
                  <span className="shrink-0 text-bone-400">
                    · {project.manager.role === "super_admin" ? "Super Admin" : (project.manager.title ?? "Project Manager")}
                  </span>
                </span>
                {project.manager.publicProfile && project.manager.publicSlug && (
                  <Link href={`/people/${project.manager.publicSlug}`} className="shrink-0 text-[0.75rem] text-forge-300 hover:underline">
                    Profile →
                  </Link>
                )}
              </li>
            )}
            {project.members
              .filter((m) => m.projectRole !== "client" && m.id !== project.manager?.id)
              .map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-2 text-[0.8125rem]">
                  <span className="flex min-w-0 items-center gap-2">
                    <Avatar name={m.name} image={m.image} size={22} />
                    {m.publicProfile && m.publicSlug ? (
                      <Link href={`/people/${m.publicSlug}`} className="truncate font-medium text-bone-50 hover:text-forge-300">
                        {m.name}
                      </Link>
                    ) : (
                      <span className="truncate text-bone-50">{m.name}</span>
                    )}
                    <span className="shrink-0 text-bone-400">
                      · {m.role === "super_admin" ? "Super Admin" : (m.title ?? humanise(m.role))}
                    </span>
                  </span>
                  {m.publicProfile && m.publicSlug && (
                    <Link href={`/people/${m.publicSlug}`} className="shrink-0 text-[0.75rem] text-forge-300 hover:underline">
                      Profile →
                    </Link>
                  )}
                </li>
              ))}
          </ul>
        </Card>
        <Card><CardHeader title="Latest files" action={<Link href={`/${area}/projects/${project.id}/files`} className="text-[0.75rem] text-forge-300">All</Link>} /><div className="px-5 pb-5"><FileList files={files.slice(0, 4)} staff={staff} currentUserId={user.id} /></div></Card>
        <Card><CardHeader title="Activity" action={<Link href={`/${area}/projects/${project.id}/activity`} className="text-[0.75rem] text-forge-300">All</Link>} /><div className="px-5 pb-5"><ActivityFeed items={activity} area={area} compact /></div></Card>
      </aside>
    </div>
  );
}
