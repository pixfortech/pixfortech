import { redirect } from "next/navigation";
import { requirePageUser } from "@/server/auth/session";
import { isAdmin } from "@/server/auth/permissions";
import { listClients, listTeam } from "@/server/services/directory";
import { Card, PageTitle } from "@/components/app/primitives";
import { ProjectForm } from "@/components/workspace/forms";

export default async function Page() {
  const user = await requirePageUser("/admin/projects/new");
  if (!isAdmin(user)) redirect("/admin/projects");
  const [clients, team] = await Promise.all([listClients(user), listTeam(user)]);
  return (
    <div className="max-w-3xl">
      <PageTitle
        eyebrow="Admin · Exclusive"
        title="Create project in detail"
        description="Set the brand logo, category hierarchy, full requirements, source repo, in-app site preview URL, and tentative deadline."
      />
      <Card className="p-5 sm:p-6">
        <ProjectForm
          clients={clients.map((c) => ({ id: c.id, name: c.name }))}
          managers={team.filter((t) => t.role !== "team_member").map((t) => ({ id: t.id, name: t.name }))}
        />
      </Card>
    </div>
  );
}
