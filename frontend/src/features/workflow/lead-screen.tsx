"use client";

import { ArrowLeft, CalendarClock, Clock, Loader2, ShieldBan, SkipForward } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCampaign, useLead, useUpdateLead } from "@/features/crm/api";
import { StagePicker } from "@/features/crm/stage-picker";
import { clockIn, isCallingTime, PAKISTAN_TZ, timezoneLabel } from "@/lib/time";
import { cn } from "@/lib/utils";
import { LeadAppointments } from "@/features/calendar/lead-appointments";
import { ActivityTab } from "./activity-tab";
import { AfterCallPanel } from "./after-call-panel";
import { fetchQueue } from "./api";
import { CallPanel } from "./call-panel";
import { LeadInfo } from "./lead-info";
import { QuickNotes } from "./quick-notes";
import { ScriptPanel } from "./script-panel";
import { useSharedSoftphone } from "./softphone-provider";
import { TasksTab } from "./tasks-tab";

type Tab = "call" | "activity" | "tasks";

/** Session filters carried from lead to lead (campaign, list period). */
const SESSION_KEYS = ["session", "campaignId", "year", "month", "week"] as const;

/**
 * The SDR's working screen for one lead: details, dialer, script and notes
 * (tab 1), history (tab 2), follow-ups, tasks and appointments (tab 3).
 */
export function LeadScreen({ leadId }: { leadId: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const lead = useLead(leadId);
  const campaign = useCampaign(lead.data?.campaignId);
  const update = useUpdateLead(campaign.data);
  const phone = useSharedSoftphone();
  const [tab, setTab] = useState<Tab>((params.get("tab") as Tab) ?? "call");
  const [callId, setCallId] = useState<string | null>(null);
  const [loadingNext, setLoadingNext] = useState(false);
  const inSession = params.get("session") === "1";

  if (lead.isPending) return <Loader2 className="mx-auto mt-16 animate-spin text-muted-foreground" aria-label="Loading" />;
  if (lead.isError) {
    return (
      <div className="mx-auto mt-16 max-w-md text-center">
        <p className="text-sm text-red-700">{lead.error.message}</p>
        <Button variant="link" nativeButton={false} render={<Link href="/leads" />}>
          Back to lead lists
        </Button>
      </div>
    );
  }
  const l = lead.data;
  const c = campaign.data;
  const window = c ? { start: c.callingHoursStart, end: c.callingHoursEnd, days: c.callingDays } : null;
  const callingTime = window ? isCallingTime(l.timezone, window) : true;
  const dnc = l.doNotContact || l.stage.kind === "DNC";
  const ended = phone.call.phase === "ended";
  const afterCallOpen = callId !== null && ended;
  const callFailed = ended && phone.call.phase === "ended" && !!phone.call.problem;

  const sessionQuery = () => {
    const q = new URLSearchParams();
    for (const k of SESSION_KEYS) {
      const v = params.get(k);
      if (v) q.set(k, v);
    }
    return q;
  };

  const goNext = async () => {
    setLoadingNext(true);
    try {
      const q = sessionQuery();
      const res = await fetchQueue({
        campaignId: q.get("campaignId") ?? undefined,
        year: q.get("year") ? Number(q.get("year")) : undefined,
        month: q.get("month") ? Number(q.get("month")) : undefined,
        week: q.get("week") ? Number(q.get("week")) : undefined,
      });
      const next = res.items.find((i) => i.id !== l.id);
      if (!next) {
        toast.info(res.outsideHours > 0 ? `No more leads right now (${res.outsideHours} outside calling hours).` : "Queue finished: no more leads to call.");
        router.push("/dialer");
        return;
      }
      router.push(`/leads/${next.id}?${q.toString()}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load the next lead");
    } finally {
      setLoadingNext(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href={inSession ? "/dialer" : "/leads"} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-slate-900">
            <ArrowLeft className="size-3" aria-hidden /> {inSession ? "Calling session" : "Lead lists"}
          </Link>
          <h1 className="truncate text-2xl font-semibold tracking-tight">{l.businessName ?? l.contactName ?? l.phone}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {c && <span>{c.name}</span>}
            <span className={cn("inline-flex items-center gap-1", callingTime ? "text-emerald-700" : "text-amber-700")}>
              <Clock className="size-3.5" aria-hidden />
              {clockIn(l.timezone)} prospect time ({timezoneLabel(l.timezone)}) · {clockIn(PAKISTAN_TZ)}
              {!callingTime && " · outside calling hours"}
            </span>
            {l.nextFollowUpAt && (
              <span className="inline-flex items-center gap-1 text-violet-700">
                <CalendarClock className="size-3.5" aria-hidden /> callback {clockIn(l.timezone, l.nextFollowUpAt)}
              </span>
            )}
            {dnc && (
              <Badge variant="destructive">
                <ShieldBan aria-hidden /> Do not contact
              </Badge>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-52">
            <StagePicker
              stage={l.stage}
              stages={c?.stages ?? []}
              disabled={!c}
              onChange={(stageId) => update.mutate({ id: l.id, patch: { stageId } }, { onError: (e) => toast.error(e.message) })}
            />
          </div>
          {inSession && (
            <Button variant="outline" disabled={loadingNext || phone.call.phase === "connected" || phone.call.phase === "ringing"} onClick={() => void goNext()}>
              {loadingNext ? <Loader2 className="animate-spin" aria-hidden /> : <SkipForward aria-hidden />}
              Skip to next
            </Button>
          )}
        </div>
      </header>

      <div className="flex gap-1 border-b" role="tablist" aria-label="Lead sections">
        {(
          [
            ["call", "Lead & calling"],
            ["activity", "Activity"],
            ["tasks", "Tasks & appointments"],
          ] as const
        ).map(([t, label]) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn("-mb-px border-b-2 px-4 py-2 text-sm", tab === t ? "border-indigo-600 font-medium text-indigo-700" : "border-transparent text-slate-600 hover:text-slate-900")}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab 1 stays mounted so a call keeps its controls while you look at history. */}
      <div role="tabpanel" hidden={tab !== "call"} className="grid gap-4 xl:grid-cols-[minmax(0,22rem)_minmax(0,1fr)_minmax(0,22rem)] lg:grid-cols-2">
        <LeadInfo lead={l} campaign={c} />
        <div className="space-y-4">
          <CallPanel
            lead={l}
            autoCall={params.get("call") === "1"}
            disabledReason={dnc ? "This lead is marked “do not contact”." : null}
            onCallLogged={setCallId}
          />
          <ScriptPanel lead={l} />
        </div>
        <QuickNotes leadId={l.id} />
      </div>
      {tab === "activity" && (
        <div role="tabpanel">
          <ActivityTab leadId={l.id} />
        </div>
      )}
      {tab === "tasks" && (
        <div role="tabpanel">
          <TasksTab leadId={l.id}>
            <LeadAppointments lead={l} />
          </TasksTab>
        </div>
      )}

      <AfterCallPanel
        key={callId ?? "none"}
        open={afterCallOpen}
        callId={callId}
        lead={l}
        campaign={c}
        callFailed={callFailed}
        inSession={inSession}
        onDiscard={() => {
          setCallId(null);
          phone.reset();
        }}
        onSaved={(next) => {
          setCallId(null);
          phone.reset();
          if (next) void goNext();
        }}
      />
    </div>
  );
}
