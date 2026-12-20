"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";
import type { LeadFilters } from "./types";

export interface LeadListState {
  campaignId?: string;
  /** "2026", "2026-1" or "2026-1-2" (year, month, week of month). */
  period?: string;
  search?: string;
  stageId?: string;
  assignedTo?: string;
  batchId?: string;
}

const KEYS: (keyof LeadListState)[] = ["campaignId", "period", "search", "stageId", "assignedTo", "batchId"];

/**
 * The lead list filters live in the URL, so the sheet and the Kanban board
 * show the same list, and a link or reload keeps it.
 */
export function useLeadListState() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const state = useMemo(() => {
    const s: LeadListState = {};
    for (const k of KEYS) {
      const v = params.get(k);
      if (v) s[k] = v;
    }
    return s;
  }, [params]);

  const update = useCallback(
    (patch: Partial<LeadListState>) => {
      const next = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v) next.set(k, v);
        else next.delete(k);
      }
      const q = next.toString();
      router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
    },
    [params, router, pathname],
  );

  return { state, update };
}

export function filtersFrom(state: LeadListState): LeadFilters {
  const [year, month, week] = (state.period ?? "").split("-").map((x) => (x ? Number(x) : undefined));
  return {
    campaignId: state.campaignId,
    search: state.search,
    stageId: state.stageId,
    assignedTo: state.assignedTo,
    batchId: state.batchId,
    year,
    month,
    week,
  };
}
