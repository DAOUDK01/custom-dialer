"use client";

import { CalendarClock, Loader2, Play } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatUsNumber } from "@/features/calling/phone-number";
import { useCampaigns, usePeriods } from "@/features/crm/api";
import { MONTHS } from "@/features/crm/types";
import { clockIn, timezoneLabel } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useQueue, type QueueItem } from "./api";
import { useOutboundNumbers, useSelectedOutbound } from "./outbound-numbers";

const REASON: Record<QueueItem["reason"], { label: string; style: string }> = {
  overdue: { label: "Overdue callback", style: "bg-red-100 text-red-800" },
  due: { label: "Callback due", style: "bg-violet-100 text-violet-800" },
  new: { label: "New", style: "bg-sky-100 text-sky-800" },
  retry: { label: "Retry", style: "bg-slate-100 text-slate-700" },
};

const ALL = "all";

/**
 * Start a calling session: campaign → list period (month / week) → outbound
 * number → first lead. Callbacks that are due always come first.
 */
export function SessionStart() {
  const campaigns = useCampaigns();
  const [campaignId, setCampaignId] = useState<string>(ALL);
  const [period, setPeriod] = useState<string>(ALL);
  const periods = usePeriods(campaignId === ALL ? undefined : campaignId);
  const numbers = useOutboundNumbers();
  const [saved, setSaved] = useSelectedOutbound();

  const periodItems: Record<string, string> = { [ALL]: "All lists" };
  for (const y of periods.data ?? []) {
    for (const m of y.months) {
      periodItems[`${y.year}-${m.month}`] = `${MONTHS[m.month - 1]} ${y.year} (${m.count})`;
      for (const w of m.weeks) periodItems[`${y.year}-${m.month}-${w.week}`] = `${MONTHS[m.month - 1]} ${y.year} — Week ${w.week} (${w.count})`;
    }
  }
  const [year, month, week] = period === ALL ? [] : period.split("-").map(Number);
  const filters = { campaignId: campaignId === ALL ? undefined : campaignId, year, month, week };
  const queue = useQueue(filters);

  const numberItems = Object.fromEntries((numbers.data ?? []).map((n) => [n.number, `${formatUsNumber(n.number)} · ${n.label}`]));
  const from = numbers.data?.find((n) => n.number === saved)?.number ?? numbers.data?.[0]?.number ?? null;

  const sessionQs = new URLSearchParams({ session: "1", call: "1" });
  if (filters.campaignId) sessionQs.set("campaignId", filters.campaignId);
  if (year) sessionQs.set("year", String(year));
  if (month) sessionQs.set("month", String(month));
  if (week) sessionQs.set("week", String(week));
  const items = queue.data?.items ?? [];
  const first = items[0];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Calling session</CardTitle>
        <CardDescription>Pick what to work on. Callbacks that are due come first, then new leads in their calling hours.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <p className="mb-1 text-xs text-muted-foreground">Campaign</p>
            <Select
              items={{ [ALL]: "All campaigns", ...Object.fromEntries((campaigns.data ?? []).map((c) => [c.id, c.name])) }}
              value={campaignId}
              onValueChange={(v) => {
                if (!v) return;
                setCampaignId(v as string);
                setPeriod(ALL);
              }}
            >
              <SelectTrigger className="w-full" aria-label="Campaign">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All campaigns</SelectItem>
                {(campaigns.data ?? []).map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <p className="mb-1 text-xs text-muted-foreground">List (month / week)</p>
            <Select items={periodItems} value={period} onValueChange={(v) => v && setPeriod(v as string)}>
              <SelectTrigger className="w-full" aria-label="List period">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(periodItems).map(([v, l]) => (
                  <SelectItem key={v} value={v} className={cn(v.split("-").length === 3 && "pl-6")}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <p className="mb-1 text-xs text-muted-foreground">Call from</p>
            {numbers.data && numbers.data.length > 0 ? (
              <Select items={numberItems} value={from} onValueChange={(v) => v && setSaved(v as string)}>
                <SelectTrigger className="w-full" aria-label="Outbound number">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {numbers.data.map((n) => (
                    <SelectItem key={n.number} value={n.number}>
                      {numberItems[n.number]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <p className="flex h-8 items-center text-xs text-amber-700">No outbound number assigned to you yet.</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={!first} nativeButton={!first} render={first ? <Link href={`/leads/${first.id}?${sessionQs.toString()}`} /> : undefined}>
            <Play aria-hidden /> Start calling
          </Button>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {queue.isPending ? (
              <Loader2 className="size-4 animate-spin" aria-label="Loading queue" />
            ) : (
              <>
                {items.length} ready to call
                {queue.data && queue.data.outsideHours > 0 && ` · ${queue.data.outsideHours} outside calling hours`}
                {queue.data && queue.data.scheduledLater > 0 && ` · ${queue.data.scheduledLater} callbacks later`}
              </>
            )}
          </p>
        </div>

        {items.length > 0 && (
          <ol className="divide-y rounded-lg ring-1 ring-slate-200">
            {items.slice(0, 12).map((i) => (
              <li key={i.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <Badge className={REASON[i.reason].style}>{REASON[i.reason].label}</Badge>
                <Link href={`/leads/${i.id}?${new URLSearchParams({ ...Object.fromEntries(sessionQs), call: "0" }).toString()}`} className="min-w-0 flex-1 truncate font-medium hover:underline">
                  {i.businessName ?? i.contactName ?? formatUsNumber(i.phone)}
                </Link>
                {i.nextFollowUpAt && (
                  <span className="hidden items-center gap-1 text-xs text-violet-700 sm:inline-flex">
                    <CalendarClock className="size-3" aria-hidden /> {clockIn(i.timezone, i.nextFollowUpAt)}
                  </span>
                )}
                <span className="text-xs text-muted-foreground">
                  {clockIn(i.timezone)} {timezoneLabel(i.timezone)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
