import { requirePageUser } from "@/server/auth/session";
import { listMilestones } from "@/server/services/projects";
import { listFiles } from "@/server/services/files";
import { listProjectChangelogs } from "@/server/services/changelogs";
import { listSharedCommits } from "@/server/services/github-viewer";
import { listTeam } from "@/server/services/directory";
import { ProjectPage } from "@/components/workspace/projectPage";
import { Milestones } from "@/components/workspace/Milestones";
import { InteractiveTimeline } from "@/components/workspace/InteractiveTimeline";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requirePageUser(`/admin/projects/${id}/timeline`);
  return (
    <ProjectPage user={user} id={id} area="admin" tab="/timeline">
      {async (project) => {
        const [milestones, team, files, changelogs, sharedCommits] = await Promise.all([
          listMilestones(user, project.id),
          listTeam(user),
          listFiles(user, { projectId: project.id }),
          listProjectChangelogs(user, project.id),
          listSharedCommits(user, project.id),
        ]);
        return (
          <>
            <Milestones items={milestones} projectId={project.id} staff people={team.map((t) => ({ id: t.id, name: t.name }))} />
            <InteractiveTimeline
              projectId={project.id}
              projectTitle={project.title}
              area="admin"
              githubRepo={project.githubRepo ?? null}
              defaultBranch={project.githubDefaultBranch ?? null}
              previewUrl={project.previewUrl ?? null}
              publicLiveUrl={project.publicLiveUrl ?? null}
              milestones={milestones}
              changelogs={changelogs}
              mediaFiles={files.map((f) => ({ id: f.id, name: f.name, mimeType: f.mime, createdAt: f.createdAt }))}
              sharedCommits={sharedCommits}
            />
          </>
        );
      }}
    </ProjectPage>
  );
}
