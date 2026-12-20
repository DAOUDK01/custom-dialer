import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";
import type { ManagerPermission, UserRole, UserView } from "@/features/auth/types";

export interface UserFilters {
  role?: UserRole;
  status?: "active" | "inactive" | "all";
  search?: string;
}

export interface CreateUserPayload {
  email: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  role: UserRole;
  password: string;
  agent?: { dailyCallLimit?: number | null; dailyCallTarget?: number | null; timezone?: string };
  teamId?: string | null;
  managerPermissions?: ManagerPermission[];
}

export type UpdateUserPayload = Partial<Omit<CreateUserPayload, "password">>;

const usersKey = ["users"] as const;

export function useUsers(filters: UserFilters, enabled = true) {
  const params = new URLSearchParams();
  if (filters.role) params.set("role", filters.role);
  if (filters.status) params.set("status", filters.status);
  if (filters.search?.trim()) params.set("search", filters.search.trim());
  const qs = params.toString();

  return useQuery({
    queryKey: [...usersKey, filters],
    queryFn: () => apiFetch<UserView[]>(`/users${qs ? `?${qs}` : ""}`),
    enabled,
  });
}

function useInvalidateUsers() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: usersKey });
}

export function useCreateUser() {
  const invalidate = useInvalidateUsers();
  return useMutation({
    mutationFn: (payload: CreateUserPayload) => apiFetch<UserView>("/users", { method: "POST", json: payload }),
    onSuccess: invalidate,
  });
}

export function useUpdateUser() {
  const invalidate = useInvalidateUsers();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateUserPayload }) =>
      apiFetch<UserView>(`/users/${id}`, { method: "PATCH", json: payload }),
    onSuccess: invalidate,
  });
}

export function useSetActive() {
  const invalidate = useInvalidateUsers();
  return useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      apiFetch<UserView>(`/users/${id}/${active ? "activate" : "deactivate"}`, { method: "POST" }),
    onSuccess: invalidate,
  });
}

export function useResetPassword() {
  return useMutation({
    mutationFn: ({ id, password }: { id: string; password: string }) =>
      apiFetch<void>(`/users/${id}/reset-password`, { method: "POST", json: { password } }),
  });
}
