/** Mirrors backend/src/users/user.view.ts */
export type UserRole = "ADMIN" | "AGENT";
export type AgentStatus = "AVAILABLE" | "ON_CALL" | "WRAP_UP" | "AWAY" | "OFFLINE";

export interface AgentProfile {
  status: AgentStatus;
  statusChangedAt: string;
  maxConcurrentCalls: number;
  dailyCallLimit: number | null;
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
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  agentProfile: AgentProfile | null;
}

export interface SessionUser extends UserView {
  company: { id: string; name: string; slug: string; timezone: string };
}
