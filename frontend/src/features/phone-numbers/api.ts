import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";

type Person = { id: string; firstName: string; lastName: string };

export interface NumberUsage {
  calls: number;
  connected: number;
  talkSeconds: number;
  billedMinutes: number;
  callCost: number;
  lastUsedAt: string | null;
}

/** Mirrors PhoneNumbersService.list in backend/src/phone-numbers */
export interface PhoneNumberRow {
  id: string;
  number: string;
  label: string | null;
  locality: string | null;
  region: string | null;
  status: "ACTIVE" | "RELEASED";
  monthlyCost: number;
  createdAt: string;
  releasedAt: string | null;
  assignees: (Person & { role: string; teamId: string | null })[];
  usage: NumberUsage;
  inUseBy: Person[];
}

export interface PhoneNumberList {
  period: { from: string; to: string };
  callRatePerMinute: number;
  companyLine: { number: string; usage: NumberUsage; inUseBy: Person[] } | null;
  items: PhoneNumberRow[];
}

export interface AvailableNumber {
  number: string;
  locality: string | null;
  region: string | null;
}

const key = ["phone-numbers"] as const;

export function usePhoneNumbers(days: number, includeReleased: boolean) {
  return useQuery({
    queryKey: [...key, "list", days, includeReleased],
    queryFn: () => {
      const from = new Date(Date.now() - days * 86_400_000).toISOString();
      return apiFetch<PhoneNumberList>(`/phone-numbers?from=${encodeURIComponent(from)}&includeReleased=${includeReleased}`);
    },
    refetchInterval: 20_000,
  });
}

export function searchAvailable(q: { areaCode?: string; region?: string; contains?: string }) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v) p.set(k, v);
  return apiFetch<AvailableNumber[]>(`/phone-numbers/available?${p.toString()}`);
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: key });
}

export function usePurchaseNumber() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: { number: string; label?: string; locality?: string; region?: string; monthlyCost: number }) =>
      apiFetch<PhoneNumberRow>("/phone-numbers", { method: "POST", json: body }),
    onSuccess: invalidate,
  });
}

export function useUpdateNumber() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; label?: string | null; monthlyCost?: number }) =>
      apiFetch(`/phone-numbers/${id}`, { method: "PATCH", json: body }),
    onSuccess: invalidate,
  });
}

export function useSetAssignees() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, userIds }: { id: string; userIds: string[] }) => apiFetch(`/phone-numbers/${id}/assignees`, { method: "PUT", json: { userIds } }),
    onSuccess: invalidate,
  });
}

export function useReleaseNumber() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/phone-numbers/${id}`, { method: "DELETE" }),
    onSuccess: invalidate,
  });
}

export function useImportNumbers() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: () => apiFetch<{ imported: number; total: number }>("/phone-numbers/import", { method: "POST" }),
    onSuccess: invalidate,
  });
}

export function useSetCallRate() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (callRatePerMinute: number) => apiFetch("/phone-numbers/call-rate", { method: "PUT", json: { callRatePerMinute } }),
    onSuccess: invalidate,
  });
}
