import type { Role } from "@/server/db/schema";

export type DashboardAction = {
  label: string;
  href: string;
  primary?: boolean;
};

export type StaffDashboardView = {
  eyebrow: string;
  badge: string;
  lead: string;
  primaryActions: DashboardAction[];
  quickActions: DashboardAction[];
  promoteMyTasks: boolean;
  showTeamWorkload: boolean;
};

/**
 * Role-tailored dashboard configuration for Admins, Managers, and Developers.
 * Keeps every quick action aligned with server-side RBAC permissions and puts
 * each role's highest-leverage progress and request workflows up front.
 */
export function staffDashboardFor(role: Role): StaffDashboardView {
  if (role === "project_manager") {
    return {
      eyebrow: "Manager",
      badge: "Delivery lead",
      lead: "Live project progress, milestones, and client requests across your portfolio.",
      primaryActions: [
        { label: "New project", href: "/admin/projects/new", primary: true },
        { label: "Open request", href: "/admin/requests/new" },
      ],
      quickActions: [
        { label: "Create project", href: "/admin/projects/new" },
        { label: "Add client", href: "/admin/clients" },
        { label: "New task", href: "/admin/tasks/new" },
        { label: "Open request", href: "/admin/requests/new" },
        { label: "Triage requests", href: "/admin/requests" },
        { label: "Send update", href: "/admin/messages" },
      ],
      promoteMyTasks: false,
      showTeamWorkload: true,
    };
  }

  if (role === "team_member") {
    return {
      eyebrow: "Developer",
      badge: "Forge engineer",
      lead: "Your assigned tasks, live project progress, and requests in one workbench.",
      primaryActions: [
        { label: "New task", href: "/admin/tasks/new", primary: true },
        { label: "Open request", href: "/admin/requests/new" },
      ],
      quickActions: [
        { label: "New task", href: "/admin/tasks/new" },
        { label: "Open request", href: "/admin/requests/new" },
        { label: "My tasks", href: "/admin/tasks?assignee=me" },
        { label: "All requests", href: "/admin/requests" },
        { label: "Send update", href: "/admin/messages" },
        { label: "Projects", href: "/admin/projects" },
      ],
      promoteMyTasks: true,
      showTeamWorkload: false,
    };
  }

  return {
    eyebrow: role === "super_admin" ? "Owner · Admin" : "Admin",
    badge: role === "super_admin" ? "Studio owner" : "Studio admin",
    lead: "The state of the forge right now — live progress, requests, and team workload.",
    primaryActions: [
      { label: "New project", href: "/admin/projects/new", primary: true },
      { label: "Triage requests", href: "/admin/requests" },
    ],
    quickActions: [
      { label: "Create project", href: "/admin/projects/new" },
      { label: "Add client", href: "/admin/clients" },
      { label: "New task", href: "/admin/tasks/new" },
      { label: "Send update", href: "/admin/messages" },
      { label: "Invite member", href: "/admin/team" },
      { label: "Open request", href: "/admin/requests/new" },
    ],
    promoteMyTasks: false,
    showTeamWorkload: true,
  };
}
