import { describe, expect, it } from "vitest";
import { staffDashboardFor } from "../role-config";

describe("staffDashboardFor", () => {
  it("gives admins full studio actions including team invite and open request", () => {
    const view = staffDashboardFor("super_admin");
    expect(view.eyebrow).toContain("Admin");
    expect(view.showTeamWorkload).toBe(true);
    expect(view.quickActions.map((a) => a.href)).toContain("/admin/team");
    expect(view.quickActions.map((a) => a.href)).toContain("/admin/requests/new");
  });

  it("gives project managers delivery actions without admin-only team invites or project creation", () => {
    const view = staffDashboardFor("project_manager");
    expect(view.eyebrow).toBe("Manager");
    expect(view.showTeamWorkload).toBe(true);
    expect(view.quickActions.map((a) => a.href)).not.toContain("/admin/team");
    expect(view.quickActions.map((a) => a.href)).not.toContain("/admin/projects/new");
    expect(view.quickActions.map((a) => a.href)).toContain("/admin/requests/new");
  });

  it("gives developers a task-first workbench without unauthorized admin actions", () => {
    const view = staffDashboardFor("team_member");
    expect(view.eyebrow).toBe("Developer");
    expect(view.promoteMyTasks).toBe(true);
    expect(view.showTeamWorkload).toBe(false);
    expect(view.quickActions.map((a) => a.href)).not.toContain("/admin/team");
    expect(view.quickActions.map((a) => a.href)).not.toContain("/admin/projects/new");
    expect(view.quickActions.map((a) => a.href)).toContain("/admin/requests/new");
    expect(view.quickActions.map((a) => a.href)).toContain("/admin/tasks/new");
  });
});
