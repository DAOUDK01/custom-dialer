import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { leadsKey } from "@/features/crm/api";
import { apiFetch } from "@/lib/api-client";

export type TaskStatus = "OPEN" | "IN_PROGRESS" | "DONE" | "CANCELLED";
export type TaskPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";
export type Recurrence = "NONE" | "DAILY" | "WEEKLY" | "MONTHLY";

/** Mirrors taskViewSelect in backend/src/tasks/tasks.service.ts */
export interface Task {
  id: string;
  type: "TASK" | "FOLLOW_UP";
  title: string;
  description: string | null;
  assigneeId: string;
  createdById: string | null;
  leadId: string | null;
  dueAt: string | null;
  prospectTimezone: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  reminderAt: string | null;
  checklist: { text: string; done: boolean }[];
  recurrence: Recurrence;
  recurrenceEndsAt: string | null;
  seriesId: string | null;
  completedAt: string | null;
  createdAt: string;
  lead: { id: string; businessName: string | null; contactName: string | null; phone: string; timezone: string } | null;
  assignee: { id: string; firstName: string; lastName: string } | null;
  createdBy: { id: string; firstName: string; lastName: string } | null;
}

export interface TaskQuery {
  scope?: "mine" | "team" | "created";
  view?: "all" | "today" | "upcoming" | "overdue" | "completed";
  type?: "TASK" | "FOLLOW_UP";
  leadId?: string;
  assigneeId?: string;
}

const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

function qs(params: Record<string, unknown>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  return `?${p.toString()}`;
}

export function useTasks(q: TaskQuery, enabled = true) {
  return useQuery({
    queryKey: ["tasks", q],
    queryFn: () => apiFetch<Task[]>(`/tasks${qs({ ...q, tz: tz() })}`),
    enabled,
  });
}

export function useTaskCounts() {
  return useQuery({
    queryKey: ["tasks", "counts"],
    queryFn: () => apiFetch<Record<"today" | "upcoming" | "overdue" | "completed", number>>(`/tasks/counts${qs({ tz: tz() })}`),
    refetchInterval: 60_000,
  });
}

export interface TaskPayload {
  title?: string;
  description?: string | null;
  assigneeId?: string;
  leadId?: string | null;
  type?: "TASK" | "FOLLOW_UP";
  dueAt?: string | null;
  priority?: TaskPriority;
  status?: TaskStatus;
  remindMinutesBefore?: number | null;
  checklist?: { text: string; done: boolean }[];
  recurrence?: Recurrence;
  recurrenceEndsAt?: string | null;
}

export function useSaveTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id?: string; payload: TaskPayload }) =>
      id ? apiFetch<Task>(`/tasks/${id}`, { method: "PATCH", json: payload }) : apiFetch<Task>("/tasks", { method: "POST", json: payload }),
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ["tasks"] }), qc.invalidateQueries({ queryKey: leadsKey }), qc.invalidateQueries({ queryKey: ["queue"] })]),
  });
}

export function useDeleteTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/tasks/${id}`, { method: "DELETE" }),
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ["tasks"] }), qc.invalidateQueries({ queryKey: leadsKey })]),
  });
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export function useNotifications() {
  return useQuery({
    queryKey: ["notifications"],
    queryFn: () => apiFetch<{ items: AppNotification[]; unread: number }>("/notifications"),
    refetchInterval: 30_000,
    refetchIntervalInBackground: true,
  });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[] | "all") => apiFetch("/notifications/read", { method: "POST", json: { ids } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
}
