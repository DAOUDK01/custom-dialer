import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useUsers } from "@/features/agents/api";
import { useCurrentUser } from "@/features/auth/auth-provider";
import { useTeams } from "@/features/teams/api";
import { apiFetch } from "@/lib/api-client";
import type { Campaign, ImportReport, Lead, LeadFilters, LeadPage, LeadUpdate, PeriodTree, StageKind } from "./types";

export const leadsKey = ["leads"] as const;
const campaignsKey = ["campaigns"] as const;

function qs(params: Record<string, unknown>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}

/* ─── Campaigns ─────────────────────────────────────────────────────────── */

export function useCampaigns(includeInactive = false) {
  return useQuery({
    queryKey: [...campaignsKey, { includeInactive }],
    queryFn: () => apiFetch<Campaign[]>(`/campaigns${qs({ includeInactive })}`),
    staleTime: 60_000,
  });
}

export function useCampaign(id: string | undefined) {
  return useQuery({
    queryKey: [...campaignsKey, id],
    queryFn: () => apiFetch<Campaign>(`/campaigns/${id}`),
    enabled: !!id,
    staleTime: 60_000,
  });
}

export interface CampaignPayload {
  name: string;
  description: string | null;
  teamId: string | null;
  timezone: string;
  callingHoursStart: string;
  callingHoursEnd: string;
  callingDays: number[];
  isActive: boolean;
}

function invalidateCrm(qc: QueryClient) {
  return Promise.all([qc.invalidateQueries({ queryKey: campaignsKey }), qc.invalidateQueries({ queryKey: leadsKey })]);
}

export function useSaveCampaign() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id?: string; payload: CampaignPayload }) =>
      id
        ? apiFetch<Campaign>(`/campaigns/${id}`, { method: "PATCH", json: payload })
        : apiFetch<Campaign>("/campaigns", { method: "POST", json: payload }),
    onSuccess: () => invalidateCrm(qc),
  });
}

export function useSaveStages() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, stages }: { id: string; stages: { id?: string; name: string; color: string; kind: StageKind }[] }) =>
      apiFetch<Campaign>(`/campaigns/${id}/stages`, { method: "PUT", json: { stages } }),
    onSuccess: () => invalidateCrm(qc),
  });
}

export function useSaveFields() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      fields,
    }: {
      id: string;
      fields: { id?: string; label: string; type: string; options: string[]; showOnCard: boolean }[];
    }) => apiFetch<Campaign>(`/campaigns/${id}/fields`, { method: "PUT", json: { fields } }),
    onSuccess: () => invalidateCrm(qc),
  });
}

/* ─── Leads ─────────────────────────────────────────────────────────────── */

export function useLeads(filters: LeadFilters, enabled = true) {
  return useQuery({
    queryKey: [...leadsKey, "list", filters],
    queryFn: () => apiFetch<LeadPage>(`/leads${qs({ ...filters })}`),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useLead(id: string | undefined) {
  return useQuery({
    queryKey: [...leadsKey, "one", id],
    queryFn: () => apiFetch<Lead>(`/leads/${id}`),
    enabled: !!id,
  });
}

export function usePeriods(campaignId: string | undefined) {
  return useQuery({
    queryKey: [...leadsKey, "periods", campaignId ?? null],
    queryFn: () => apiFetch<PeriodTree[]>(`/leads/periods${qs({ campaignId })}`),
  });
}

/**
 * Writes a changed lead into every cached list and the single-lead cache, so
 * the sheet, the Kanban board and the lead screen all show it at once.
 */
export function patchLeadInCache(qc: QueryClient, lead: Pick<Lead, "id"> & Partial<Lead>) {
  qc.setQueriesData<LeadPage>({ queryKey: [...leadsKey, "list"] }, (page) =>
    page ? { ...page, items: page.items.map((l) => (l.id === lead.id ? { ...l, ...lead } : l)) } : page,
  );
  qc.setQueryData<Lead>([...leadsKey, "one", lead.id], (old) => (old ? { ...old, ...lead } : old));
}

/** Optimistic: the change shows immediately and is rolled back if the server refuses it. */
export function useUpdateLead(campaign?: Campaign) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: LeadUpdate }) => apiFetch<Lead>(`/leads/${id}`, { method: "PATCH", json: patch }),
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: leadsKey });
      const snapshot = qc.getQueriesData({ queryKey: leadsKey });
      const optimistic: Partial<Lead> & { id: string } = { id, ...(patch as Partial<Lead>) };
      if (patch.customFields) {
        const current = findCachedLead(qc, id);
        optimistic.customFields = { ...(current?.customFields ?? {}), ...patch.customFields };
      }
      if (patch.stageId && campaign) {
        const stage = campaign.stages.find((s) => s.id === patch.stageId);
        if (stage) optimistic.stage = stage;
      }
      patchLeadInCache(qc, optimistic);
      return { snapshot };
    },
    onError: (_e, _v, ctx) => ctx?.snapshot.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSuccess: (lead) => patchLeadInCache(qc, lead),
    onSettled: () => qc.invalidateQueries({ queryKey: [...leadsKey, "periods"] }),
  });
}

function findCachedLead(qc: QueryClient, id: string): Lead | undefined {
  const one = qc.getQueryData<Lead>([...leadsKey, "one", id]);
  if (one) return one;
  for (const [, page] of qc.getQueriesData<LeadPage>({ queryKey: [...leadsKey, "list"] })) {
    const found = page?.items.find((l) => l.id === id);
    if (found) return found;
  }
  return undefined;
}

export type BulkAction =
  | { action: "assign"; ids: string[]; assignedToId: string | null }
  | { action: "stage"; ids: string[]; stageId: string }
  | { action: "delete"; ids: string[] };

export function useBulkLeads() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: BulkAction) => apiFetch<{ count: number }>("/leads/bulk", { method: "POST", json: body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: leadsKey }),
  });
}

export function useCreateLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => apiFetch<Lead>("/leads", { method: "POST", json: body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: leadsKey }),
  });
}

export interface ImportPayload {
  campaignId: string;
  batchName: string;
  fileName?: string;
  listDate: string;
  timezone?: string;
  duplicates: "skip" | "import";
  dryRun: boolean;
  assign: { mode: "none" | "single" | "roundRobin"; userIds: string[] };
  rows: Record<string, unknown>[];
}

export function useImportLeads() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ImportPayload) => apiFetch<ImportReport>("/leads/import", { method: "POST", json: body }),
    onSuccess: (_r, body) => {
      if (!body.dryRun) void qc.invalidateQueries({ queryKey: leadsKey });
    },
  });
}

/* ─── People a lead can be given to ─────────────────────────────────────── */

export interface Assignee {
  id: string;
  name: string;
}

/** Admins: every active SDR. Managers: the SDRs of their teams. SDRs: nobody. */
export function useAssignees(): { data: Assignee[]; isPending: boolean } {
  const me = useCurrentUser();
  const isAdmin = me.role === "ADMIN";
  const users = useUsers({ role: "AGENT", status: "active" }, isAdmin);
  const teams = useTeams(me.role === "MANAGER");
  if (isAdmin) {
    return { data: (users.data ?? []).map((u) => ({ id: u.id, name: `${u.firstName} ${u.lastName}` })), isPending: users.isPending };
  }
  if (me.role === "MANAGER") {
    const members = (teams.data ?? []).flatMap((t) => t.members.filter((m) => m.isActive && m.role === "AGENT"));
    return { data: members.map((m) => ({ id: m.id, name: `${m.firstName} ${m.lastName}` })), isPending: teams.isPending };
  }
  return { data: [], isPending: false };
}
