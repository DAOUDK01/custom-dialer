import { useQuery } from "@tanstack/react-query";
import type { CallOutcome } from "@/features/crm/types";
import { apiFetch } from "@/lib/api-client";

export type Range = "today" | "week" | "month";

export interface UserStats {
  user: { id: string; firstName: string; lastName: string; role: string; team: string | null };
  dials: number;
  connected: number;
  talkSeconds: number;
  interested: number;
  appointments: number;
  target: number | null;
}

/** Mirrors ReportsService.overview in backend/src/reports */
export interface Overview {
  range: { name: Range; from: string; to: string; timezone: string; bucket: "hour" | "day" };
  totals: { dials: number; connected: number; talkSeconds: number; interested: number; appointments: number; tasksDone: number; connectRate: number };
  byUser: UserStats[];
  outcomes: Partial<Record<CallOutcome, number>>;
  series: { bucket: string; dials: number; connected: number }[];
  followUps: { overdue: number; next24h: number };
  pipeline: Record<"OPEN" | "BOOKED" | "WON" | "LOST" | "DNC", number>;
  phone: { callCost: number; billedMinutes: number; monthlyRental: number; activeNumbers: number; ratePerMinute: number } | null;
}

export function useOverview(range: Range) {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return useQuery({
    queryKey: ["reports", "overview", range, tz],
    queryFn: () => apiFetch<Overview>(`/reports/overview?range=${range}&tz=${encodeURIComponent(tz)}`),
    refetchInterval: 60_000,
  });
}
