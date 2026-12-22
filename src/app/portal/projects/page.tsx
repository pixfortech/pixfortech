import { requirePageUser } from "@/server/auth/session";
import { listProjects } from "@/server/services/projects";
import { projectReleaseSummaries } from "@/server/services/releases";
import { PageTitle } from "@/components/app/primitives";
import { ProjectCards } from "@/components/workspace/lists";

export default async function PortalProjects() {
  const user = await requirePageUser("/portal/projects");
  const projects = await listProjects(user);
  const releaseSummaries = await projectReleaseSummaries(user, projects.map((p) => p.id));
  return (<div><PageTitle eyebrow="Portal" title="Projects" description="Everything the studio is building for you." /><ProjectCards projects={projects} area="portal" releaseSummaries={releaseSummaries} /></div>);
}
