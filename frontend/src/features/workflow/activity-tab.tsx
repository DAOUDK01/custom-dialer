"use client";

import { ArrowRight, MessageSquare, Phone } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { formatDuration, formatUsNumber } from "@/features/calling/phone-number";
import { stageColor } from "@/features/crm/stage-colors";
import { OUTCOME_LABELS } from "@/features/crm/types";
import { formatWhen } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useLeadCalls, useLeadNotes, useStageHistory } from "./api";

type Entry =
  | { kind: "call"; at: string; key: string; node: React.ReactNode }
  | { kind: "note"; at: string; key: string; node: React.ReactNode }
  | { kind: "stage"; at: string; key: string; node: React.ReactNode };

/** Calls (with recordings where available), notes and stage changes, newest first. */
export function ActivityTab({ leadId }: { leadId: string }) {
  const calls = useLeadCalls(leadId);
  const notes = useLeadNotes(leadId);
  const history = useStageHistory(leadId);

  const entries: Entry[] = [
    ...(calls.data?.items ?? []).map((c) => ({
      kind: "call" as const,
      at: c.startedAt,
      key: `c${c.id}`,
      node: (
        <div>
          <p className="font-medium">
            {c.outcome ? OUTCOME_LABELS[c.outcome] : c.status === "FAILED" ? "Not connected" : "Call"}
            <span className="ml-2 font-normal text-muted-foreground">
              {formatUsNumber(c.toNumber)}
              {c.fromNumber && ` from ${formatUsNumber(c.fromNumber)}`} · {c.durationSec ? formatDuration(c.durationSec) : "not answered"}
              {c.user && ` · ${c.user.firstName} ${c.user.lastName}`}
            </span>
          </p>
          {c.notes && <p className="mt-0.5 whitespace-pre-wrap text-slate-700">{c.notes}</p>}
          {c.recordingUrl && (
            <audio controls preload="none" src={c.recordingUrl} className="mt-1 h-8 w-full max-w-sm">
              <a href={c.recordingUrl}>Recording</a>
            </audio>
          )}
        </div>
      ),
    })),
    ...(notes.data ?? []).map((n) => ({
      kind: "note" as const,
      at: n.createdAt,
      key: `n${n.id}`,
      node: (
        <div>
          <p className="text-xs text-muted-foreground">Note{n.author && ` by ${n.author.firstName} ${n.author.lastName}`}</p>
          <p className="whitespace-pre-wrap">{n.body}</p>
        </div>
      ),
    })),
    ...(history.data ?? []).map((h) => ({
      kind: "stage" as const,
      at: h.createdAt,
      key: `s${h.id}`,
      node: (
        <p className="flex flex-wrap items-center gap-1.5">
          {h.from ? <StageChip name={h.from.name} color={h.from.color} /> : <span className="text-muted-foreground">Created in</span>}
          {h.from && <ArrowRight className="size-3.5 text-muted-foreground" aria-label="to" />}
          {h.to && <StageChip name={h.to.name} color={h.to.color} />}
          {h.changedBy && <span className="text-xs text-muted-foreground">by {h.changedBy.firstName} {h.changedBy.lastName}</span>}
        </p>
      ),
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  const callList = calls.data?.items ?? [];
  const talk = callList.reduce((s, c) => s + c.durationSec, 0);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Calls" value={String(calls.data?.total ?? 0)} />
        <Stat label="Connected" value={String(callList.filter((c) => c.durationSec > 0).length)} />
        <Stat label="Talk time" value={formatDuration(talk)} />
      </div>
      <Card>
        <CardContent className="pt-6">
          {entries.length === 0 ? (
            <p className="text-sm text-muted-foreground">No activity yet.</p>
          ) : (
            <ol className="space-y-4">
              {entries.map((e) => (
                <li key={e.key} className="flex gap-3 text-sm">
                  <span
                    className={cn(
                      "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full",
                      e.kind === "call" ? "bg-emerald-100 text-emerald-700" : e.kind === "note" ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-600",
                    )}
                    aria-hidden
                  >
                    {e.kind === "call" ? <Phone className="size-3.5" /> : e.kind === "note" ? <MessageSquare className="size-3.5" /> : <ArrowRight className="size-3.5" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-muted-foreground">{formatWhen(e.at)}</p>
                    {e.node}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function StageChip({ name, color }: { name: string; color: string }) {
  return <span className={cn("rounded-full px-2 py-0.5 text-xs ring-1", stageColor(color).badge)}>{name}</span>;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-white p-3 ring-1 ring-slate-200">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}
