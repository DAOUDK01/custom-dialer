import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { leadsKey } from "@/features/crm/api";
import type { CallOutcome } from "@/features/crm/types";
import { apiFetch } from "@/lib/api-client";

/** Mirrors callViewSelect in backend/src/calls/calls.service.ts */
export interface CallRecord {
  id: string;
  userId: string;
  leadId: string | null;
  campaignId: string | null;
  direction: "OUTBOUND" | "INBOUND";
  fromNumber: string | null;
  toNumber: string;
  status: "INITIATED" | "RINGING" | "ANSWERED" | "COMPLETED" | "FAILED";
  startedAt: string;
  answeredAt: string | null;
  endedAt: string | null;
  durationSec: number;
  outcome: CallOutcome | null;
  notes: string | null;
  recordingUrl: string | null;
  dispositionAt: string | null;
  failureReason: string | null;
  lead: { id: string; businessName: string | null; contactName: string | null } | null;
  user?: { id: string; firstName: string; lastName: string } | null;
}

export type FollowUp =
  | { type: "none" }
  | { type: "callback"; date: string; time: string; timezone?: string; note?: string }
  | { type: "task"; title: string; description?: string; dueAt: string; priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT" };

export interface QueueItem {
  id: string;
  businessName: string | null;
  contactName: string | null;
  phone: string;
  timezone: string;
  callAttempts: number;
  lastCalledAt: string | null;
  nextFollowUpAt: string | null;
  reason: "overdue" | "due" | "new" | "retry";
  stage: { id: string; name: string; color: string };
  campaign: { id: string; name: string };
}

export interface QueueResponse {
  items: QueueItem[];
  outsideHours: number;
  scheduledLater: number;
}

export interface Script {
  id: string;
  campaignId: string | null;
  name: string;
  body: string;
  objections: { objection: string; response: string }[];
  isActive: boolean;
  campaign: { id: string; name: string } | null;
}

function qs(params: Record<string, unknown>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}

export function useLeadCalls(leadId: string | undefined) {
  return useQuery({
    queryKey: ["calls", { leadId }],
    queryFn: () => apiFetch<{ items: CallRecord[]; total: number }>(`/calls${qs({ leadId, pageSize: 100 })}`),
    enabled: !!leadId,
  });
}

export function useCalls(filters: { userId?: string; fromNumber?: string; from?: string; to?: string; page?: number }) {
  return useQuery({
    queryKey: ["calls", filters],
    queryFn: () => apiFetch<{ items: CallRecord[]; total: number }>(`/calls${qs({ ...filters, pageSize: 50 })}`),
  });
}

export function startCall(body: { leadId?: string; toNumber: string; fromNumber?: string }) {
  return apiFetch<CallRecord>("/calls", { method: "POST", json: body });
}

export function reportCallEvent(id: string, event: "ringing" | "answered" | "ended" | "failed", failureReason?: string) {
  return apiFetch<CallRecord>(`/calls/${id}`, { method: "PATCH", json: { event, failureReason } });
}

export function useDisposition() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; outcome: CallOutcome; stageId?: string; notes?: string; followUp: FollowUp }) =>
      apiFetch<{ call: CallRecord; followUpId: string | null }>(`/calls/${id}/disposition`, { method: "POST", json: body }),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: leadsKey }),
        qc.invalidateQueries({ queryKey: ["calls"] }),
        qc.invalidateQueries({ queryKey: ["queue"] }),
        qc.invalidateQueries({ queryKey: ["tasks"] }),
      ]),
  });
}

export interface QueueFilters {
  campaignId?: string;
  year?: number;
  month?: number;
  week?: number;
}

export function useQueue(filters: QueueFilters, enabled = true) {
  return useQuery({
    queryKey: ["queue", filters],
    queryFn: () => apiFetch<QueueResponse>(`/dialer/queue${qs({ ...filters, limit: 50 })}`),
    enabled,
  });
}

export function fetchQueue(filters: QueueFilters) {
  return apiFetch<QueueResponse>(`/dialer/queue${qs({ ...filters, limit: 10 })}`);
}

export function useScripts(campaignId?: string, includeInactive = false) {
  return useQuery({
    queryKey: ["scripts", campaignId ?? null, includeInactive],
    queryFn: () => apiFetch<Script[]>(`/scripts${qs({ campaignId, includeInactive })}`),
    staleTime: 60_000,
  });
}

export function useSaveScript() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id?: string; payload: Partial<Omit<Script, "id" | "campaign">> }) =>
      id ? apiFetch<Script>(`/scripts/${id}`, { method: "PATCH", json: payload }) : apiFetch<Script>("/scripts", { method: "POST", json: payload }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["scripts"] }),
  });
}

export function useDeleteScript() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/scripts/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["scripts"] }),
  });
}

export function useLeadNotes(leadId: string | undefined) {
  return useQuery({
    queryKey: [...leadsKey, "notes", leadId],
    queryFn: () =>
      apiFetch<{ id: string; body: string; createdAt: string; author: { id: string; firstName: string; lastName: string } | null }[]>(
        `/leads/${leadId}/notes`,
      ),
    enabled: !!leadId,
  });
}

export function useAddNote(leadId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => apiFetch(`/leads/${leadId}/notes`, { method: "POST", json: { body } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: [...leadsKey, "notes", leadId] }),
  });
}

export function useStageHistory(leadId: string | undefined) {
  return useQuery({
    queryKey: [...leadsKey, "stage-history", leadId],
    queryFn: () =>
      apiFetch<
        {
          id: string;
          createdAt: string;
          from: { id: string; name: string; color: string } | null;
          to: { id: string; name: string; color: string } | null;
          changedBy: { id: string; firstName: string; lastName: string } | null;
        }[]
      >(`/leads/${leadId}/stage-history`),
    enabled: !!leadId,
  });
}
