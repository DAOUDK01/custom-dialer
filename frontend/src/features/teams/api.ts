import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { UserRole } from "@/features/auth/types";
import { apiFetch } from "@/lib/api-client";

/** Mirrors teamViewSelect in backend/src/teams/teams.service.ts */
export interface TeamMember {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: UserRole;
  isActive: boolean;
}

export interface TeamView {
  id: string;
  name: string;
  description: string | null;
  managerId: string | null;
  manager: TeamMember | null;
  members: TeamMember[];
  createdAt: string;
  updatedAt: string;
}

const teamsKey = ["teams"] as const;

export function useTeams(enabled = true) {
  return useQuery({ queryKey: teamsKey, queryFn: () => apiFetch<TeamView[]>("/teams"), enabled });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: teamsKey }), qc.invalidateQueries({ queryKey: ["users"] })]);
}

export function useSaveTeam() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, payload }: { id?: string; payload: { name: string; description: string | null; managerId: string | null } }) =>
      id
        ? apiFetch<TeamView>(`/teams/${id}`, { method: "PATCH", json: payload })
        : apiFetch<TeamView>("/teams", { method: "POST", json: payload }),
    onSuccess: invalidate,
  });
}

export function useDeleteTeam() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/teams/${id}`, { method: "DELETE" }),
    onSuccess: invalidate,
  });
}

export function useAddMembers() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, userIds }: { id: string; userIds: string[] }) =>
      apiFetch<TeamView>(`/teams/${id}/members`, { method: "POST", json: { userIds } }),
    onSuccess: invalidate,
  });
}

export function useRemoveMember() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, userId }: { id: string; userId: string }) =>
      apiFetch<TeamView>(`/teams/${id}/members/${userId}`, { method: "DELETE" }),
    onSuccess: invalidate,
  });
}
