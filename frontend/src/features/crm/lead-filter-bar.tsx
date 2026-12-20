"use client";

import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCurrentUser } from "@/features/auth/auth-provider";
import { useAssignees, useCampaigns, usePeriods } from "./api";
import type { LeadListState } from "./list-state";
import { stageColor } from "./stage-colors";
import { MONTHS, type Campaign } from "./types";

function SimpleSelect({
  label,
  value,
  items,
  onChange,
  className = "w-full sm:w-48",
}: {
  label: string;
  value: string;
  items: { value: string; label: string; indent?: number; dot?: string }[];
  onChange: (v: string) => void;
  className?: string;
}) {
  const map = Object.fromEntries(items.map((i) => [i.value, i.label]));
  return (
    <Select items={map} value={value} onValueChange={(v) => onChange((v as string | null) ?? "")}>
      <SelectTrigger className={`bg-white ${className}`} aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((i) => (
          <SelectItem key={i.value} value={i.value}>
            <span style={{ paddingLeft: (i.indent ?? 0) * 12 }} className="flex items-center gap-2">
              {i.dot && <span className={`size-2 rounded-full ${i.dot}`} aria-hidden />}
              {i.label}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Campaign, period (year / month / week), stage, SDR and search filters. */
export function LeadFilterBar({
  state,
  update,
  campaign,
}: {
  state: LeadListState;
  update: (patch: Partial<LeadListState>) => void;
  campaign: Campaign | undefined;
}) {
  const me = useCurrentUser();
  const campaigns = useCampaigns();
  const periods = usePeriods(state.campaignId);
  const assignees = useAssignees();
  const [search, setSearch] = useState(state.search ?? "");

  // Debounced search into the URL.
  useEffect(() => {
    const t = setTimeout(() => {
      if ((state.search ?? "") !== search.trim()) update({ search: search.trim() || undefined });
    }, 300);
    return () => clearTimeout(t);
  }, [search, state.search, update]);

  const periodItems: { value: string; label: string; indent?: number }[] = [{ value: "", label: "All dates" }];
  for (const y of periods.data ?? []) {
    periodItems.push({ value: `${y.year}`, label: `${y.year} (${y.count})` });
    for (const m of y.months) {
      periodItems.push({ value: `${y.year}-${m.month}`, label: `${MONTHS[m.month - 1]} ${y.year} (${m.count})`, indent: 1 });
      for (const w of m.weeks) {
        periodItems.push({
          value: `${y.year}-${m.month}-${w.week}`,
          label: `${MONTHS[m.month - 1]} — Week ${w.week} (${w.count})`,
          indent: 2,
        });
      }
    }
  }

  return (
    <div className="flex flex-col flex-wrap gap-2 sm:flex-row sm:items-center">
      <SimpleSelect
        label="Campaign"
        value={state.campaignId ?? ""}
        onChange={(v) => update({ campaignId: v || undefined, stageId: undefined, period: undefined })}
        items={[{ value: "", label: "All campaigns" }, ...(campaigns.data ?? []).map((c) => ({ value: c.id, label: c.name }))]}
      />
      <SimpleSelect label="Period" value={state.period ?? ""} onChange={(v) => update({ period: v || undefined })} items={periodItems} />
      {campaign && (
        <SimpleSelect
          label="Stage"
          className="w-full sm:w-44"
          value={state.stageId ?? ""}
          onChange={(v) => update({ stageId: v || undefined })}
          items={[
            { value: "", label: "All stages" },
            ...campaign.stages.map((s) => ({ value: s.id, label: s.name, dot: stageColor(s.color).dot })),
          ]}
        />
      )}
      {me.role !== "AGENT" && (
        <SimpleSelect
          label="SDR"
          className="w-full sm:w-44"
          value={state.assignedTo ?? ""}
          onChange={(v) => update({ assignedTo: v || undefined })}
          items={[
            { value: "", label: "All SDRs" },
            { value: "unassigned", label: "Unassigned" },
            { value: "me", label: "Assigned to me" },
            ...assignees.data.map((a) => ({ value: a.id, label: a.name })),
          ]}
        />
      )}
      <div className="relative w-full sm:w-64">
        <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          className="bg-white pl-8"
          placeholder="Search business, contact, phone…"
          aria-label="Search leads"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
    </div>
  );
}
