/** Mirrors backend/src/users/user.view.ts */
export type UserRole = "ADMIN" | "MANAGER" | "AGENT";
export type ManagerPermission =
  | "IMPORT_LEADS"
  | "ASSIGN_LEADS"
  | "MANAGE_CAMPAIGNS"
  | "MANAGE_SCRIPTS"
  | "MANAGE_TASKS"
  | "PURCHASE_NUMBERS"
  | "ASSIGN_NUMBERS";

/** How each role is named in the interface (AGENT is an SDR). */
export const ROLE_LABELS: Record<UserRole, string> = { ADMIN: "Administrator", MANAGER: "Manager", AGENT: "SDR" };
export type AgentStatus = "AVAILABLE" | "ON_CALL" | "WRAP_UP" | "AWAY" | "OFFLINE";

export interface AgentProfile {
  status: AgentStatus;
  statusChangedAt: string;
  maxConcurrentCalls: number;
  dailyCallLimit: number | null;
  dailyCallTarget: number | null;
  timezone: string;
}

export interface UserView {
  id: string;
  companyId: string;
  email: string;
  role: UserRole;
  firstName: string;
  lastName: string;
  phone: string | null;
  isActive: boolean;
  teamId: string | null;
  team: { id: string; name: string } | null;
  managerPermissions: ManagerPermission[];
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  agentProfile: AgentProfile | null;
}

export interface SessionUser extends UserView {
  company: { id: string; name: string; slug: string; timezone: string };
}
