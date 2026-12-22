import { requirePageUser } from "@/server/auth/session";
import { listTeam } from "@/server/services/directory";
import { getStagingConfig } from "@/server/services/releases";
import { ProjectPage } from "@/components/workspace/projectPage";
import { ProjectForm, WorkflowForm } from "@/components/workspace/forms";
import { StagingConfigForm } from "@/components/workspace/StagingConfigForm";
import { Card, CardHeader } from "@/components/app/primitives";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requirePageUser(`/admin/projects/${id}/settings`);
  const team = listTeam(user);
  return (
    <ProjectPage user={user} id={id} area="admin" tab="/settings">
      {async (project) => {
        const stagingConfig = await getStagingConfig(user, project.id);
        return (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="flex flex-col gap-6 lg:col-span-8">
              <Card>
                <CardHeader title="Project details" />
                <div className="px-5 pb-5">
                  <ProjectForm clients={[]} managers={team.filter((t) => t.role !== "team_member").map((t) => ({ id: t.id, name: t.name }))} project={project} workflow={project.workflow} />
                </div>
              </Card>
              <Card>
                <CardHeader title="Private staging preview & automatic changelogs" description="Connect a real staging deployment so clients can test builds in the portal and receive automatic plain-language release notes." />
                <div className="px-5 pb-5">
                  <StagingConfigForm projectId={project.id} config={stagingConfig} />
                </div>
              </Card>
            </div>
            <Card className="lg:col-span-4 h-fit">
              <CardHeader title="Workflow" description="Customise the status pipeline for this project." />
              <div className="px-5 pb-5">
                <WorkflowForm projectId={project.id} workflow={project.workflow} />
              </div>
            </Card>
          </div>
        );
      }}
    </ProjectPage>
  );
}
