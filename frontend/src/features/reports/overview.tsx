"use client";

import { CalendarCheck, Clock, Loader2, Phone, PhoneIncoming, Sparkles, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDuration } from "@/features/calling/phone-number";
import { OUTCOME_LABELS, type CallOutcome } from "@/features/crm/types";
import { cn } from "@/lib/utils";
import { useOverview, type Overview, type Range } from "./api";

const RANGES: { key: Range; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "week", label: "This week" },
  { key: "month", label: "This month" },
];

export function RangeTabs({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  return (
    <div className="inline-flex rounded-lg bg-slate-100 p-0.5" role="tablist" aria-label="Period">
      {RANGES.map((r) => (
        <button
          key={r.key}
          type="button"
          role="tab"
          aria-selected={value === r.key}
          onClick={() => onChange(r.key)}
          className={cn("rounded-md px-3 py-1 text-sm", value === r.key ? "bg-white shadow-sm" : "text-slate-600")}
        >
          {r.label}
        </button>
      ))}
    </div>
  );
}

function Tile({ label, value, hint, icon: Icon, tone }: { label: string; value: string; hint?: string; icon: typeof Phone; tone?: "warn" }) {
  return (
    <div className="rounded-lg bg-white p-3 ring-1 ring-slate-200">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon className={cn("size-3.5", tone === "warn" && "text-red-600")} aria-hidden /> {label}
      </p>
      <p className="mt-0.5 text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Dials per hour (today) or per day: one series, so one hue and no legend. */
function ActivityChart({ data }: { data: Overview }) {
  const fmt =
    data.range.bucket === "hour"
      ? (b: string) => new Date(b.replace(/Z?$/, "Z")).getUTCHours().toString().padStart(2, "0")
      : (b: string) => String(new Date(b.replace(/Z?$/, "Z")).getUTCDate());
  const points = data.series.map((s) => ({ ...s, label: fmt(s.bucket) }));
  const max = Math.max(1, ...points.map((p) => p.dials));
  if (points.length === 0) return <p className="py-10 text-center text-sm text-muted-foreground">No calls in this period yet.</p>;
  return (
    <figure>
      <div className="flex h-40 items-end gap-0.5 border-b border-slate-200" role="img" aria-label={`Dials per ${data.range.bucket}`}>
        {points.map((p) => (
          <div key={p.bucket} className="group relative flex h-full flex-1 flex-col justify-end" title={`${p.label}: ${p.dials} dials, ${p.connected} connected`}>
            <div className="w-full rounded-t bg-indigo-500 transition-colors group-hover:bg-indigo-700" style={{ height: `${(p.dials / max) * 100}%` }} />
            <span className="pointer-events-none absolute -top-6 left-1/2 hidden -translate-x-1/2 rounded bg-slate-900 px-1.5 py-0.5 text-[10px] whitespace-nowrap text-white group-hover:block">
              {p.dials} dials · {p.connected} connected
            </span>
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-0.5 text-center text-[10px] text-muted-foreground">
        {points.map((p) => (
          <span key={p.bucket} className="flex-1">
            {p.label}
          </span>
        ))}
      </div>
      <figcaption className="mt-1 text-xs text-muted-foreground">Dials per {data.range.bucket === "hour" ? "hour" : "day"} (your time). Hover a bar for connects.</figcaption>
    </figure>
  );
}

function Outcomes({ outcomes }: { outcomes: Overview["outcomes"] }) {
  const entries = (Object.entries(outcomes) as [CallOutcome, number][]).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...entries.map((e) => e[1]));
  if (entries.length === 0) return <p className="text-sm text-muted-foreground">No call outcomes saved yet.</p>;
  return (
    <ul className="space-y-1.5 text-sm">
      {entries.map(([o, n]) => (
        <li key={o} className="grid grid-cols-[9rem_1fr_2.5rem] items-center gap-2">
          <span className="truncate">{OUTCOME_LABELS[o]}</span>
          <span className="h-2 rounded-full bg-slate-100">
            <span className="block h-2 rounded-full bg-indigo-500" style={{ width: `${(n / max) * 100}%` }} />
          </span>
          <span className="text-right tabular-nums">{n}</span>
        </li>
      ))}
    </ul>
  );
}

export function Leaderboard({ data }: { data: Overview }) {
  const rows = [...data.byUser].sort((a, b) => b.dials - a.dials);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm [&_td]:px-1.5 [&_td]:whitespace-nowrap [&_th]:px-1.5 [&_th]:whitespace-nowrap">
        <thead className="text-left text-xs text-muted-foreground">
          <tr>
            <th className="py-1 font-medium">Name</th>
            <th className="py-1 text-right font-medium">Dials</th>
            <th className="py-1 text-right font-medium">Connected</th>
            <th className="py-1 text-right font-medium">Talk</th>
            <th className="py-1 text-right font-medium">Interested</th>
            <th className="py-1 text-right font-medium">Booked</th>
            <th className="py-1 font-medium">Target</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((r) => {
            const pct = r.target ? Math.min(100, Math.round((r.dials / r.target) * 100)) : null;
            return (
              <tr key={r.user.id}>
                <td className="py-1.5">
                  {r.user.firstName} {r.user.lastName}
                  {r.user.team && <span className="block text-xs text-muted-foreground">{r.user.team}</span>}
                </td>
                <td className="text-right tabular-nums">{r.dials}</td>
                <td className="text-right tabular-nums">{r.connected}</td>
                <td className="text-right tabular-nums">{formatDuration(r.talkSeconds)}</td>
                <td className="text-right tabular-nums">{r.interested}</td>
                <td className="text-right tabular-nums">{r.appointments}</td>
                <td>
                  {pct === null ? (
                    <span className="text-xs text-muted-foreground">—</span>
                  ) : (
                    <span className="block text-xs tabular-nums">
                      {r.dials}/{r.target}
                      <span className="mt-1 block h-1.5 w-full min-w-10 rounded-full bg-slate-100">
                        <span className="block h-1.5 rounded-full bg-indigo-500" style={{ width: `${pct}%` }} />
                      </span>
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Role-aware dashboard body (SDR: own numbers; manager: team; admin: company + phone costs). */
export function DashboardOverview({ showTeam }: { showTeam: boolean }) {
  const [range, setRange] = useState<Range>("today");
  const overview = useOverview(range);
  const d = overview.data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <RangeTabs value={range} onChange={setRange} />
        <Button size="sm" nativeButton={false} render={<Link href="/dialer" />}>
          <Phone aria-hidden /> Start calling
        </Button>
      </div>
      {overview.isPending ? (
        <Loader2 className="mx-auto my-10 animate-spin text-muted-foreground" aria-label="Loading" />
      ) : overview.isError ? (
        <p className="text-sm text-red-700">{overview.error.message}</p>
      ) : (
        d && (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              <Tile label="Dials" value={String(d.totals.dials)} icon={Phone} />
              <Tile label="Connected" value={String(d.totals.connected)} hint={`${d.totals.connectRate}% connect rate`} icon={PhoneIncoming} />
              <Tile label="Talk time" value={formatDuration(d.totals.talkSeconds)} icon={Clock} />
              <Tile label="Interested" value={String(d.totals.interested)} icon={Sparkles} />
              <Tile label="Appointments" value={String(d.totals.appointments)} icon={CalendarCheck} />
              <Link href="/tasks" className="rounded-lg focus-visible:ring-2 focus-visible:ring-indigo-400">
                <Tile
                  label="Callbacks"
                  value={String(d.followUps.overdue)}
                  hint={`overdue · ${d.followUps.next24h} in next 24 h`}
                  icon={TriangleAlert}
                  tone={d.followUps.overdue > 0 ? "warn" : undefined}
                />
              </Link>
            </div>
            <div className="grid gap-4 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Activity</CardTitle>
                </CardHeader>
                <CardContent>
                  <ActivityChart data={d} />
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Call outcomes</CardTitle>
                </CardHeader>
                <CardContent>
                  <Outcomes outcomes={d.outcomes} />
                </CardContent>
              </Card>
            </div>
            <div className="grid gap-4 lg:grid-cols-3">
              <Card className={showTeam ? "lg:col-span-2" : "lg:col-span-3"}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">{showTeam ? "People" : "Your target"}</CardTitle>
                </CardHeader>
                <CardContent>
                  <Leaderboard data={d} />
                </CardContent>
              </Card>
              {showTeam && (
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Pipeline (all time)</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <dl className="grid grid-cols-2 gap-2 text-sm">
                      {(
                        [
                          ["OPEN", "Working"],
                          ["BOOKED", "Booked"],
                          ["WON", "Won"],
                          ["LOST", "Lost"],
                          ["DNC", "Do not contact"],
                        ] as const
                      ).map(([k, l]) => (
                        <div key={k} className="rounded-md bg-slate-50 px-2 py-1.5">
                          <dt className="text-xs text-muted-foreground">{l}</dt>
                          <dd className="text-lg font-semibold tabular-nums">{d.pipeline[k]}</dd>
                        </div>
                      ))}
                    </dl>
                  </CardContent>
                </Card>
              )}
            </div>
            {d.phone && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Phone usage &amp; costs</CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  <Tile label="Active numbers" value={String(d.phone.activeNumbers)} icon={Phone} />
                  <Tile label="Billed minutes" value={String(d.phone.billedMinutes)} icon={Clock} />
                  <Tile label="Call cost (est.)" value={`$${d.phone.callCost.toFixed(2)}`} hint={`at $${d.phone.ratePerMinute}/min`} icon={Phone} />
                  <Tile label="Number rental" value={`$${d.phone.monthlyRental.toFixed(2)}`} hint="per month" icon={Phone} />
                </CardContent>
              </Card>
            )}
          </>
        )
      )}
    </div>
  );
}
