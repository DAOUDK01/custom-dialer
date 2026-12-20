"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StagePicker } from "@/features/crm/stage-picker";
import { OUTCOME_LABELS, type CallOutcome, type Campaign, type Lead } from "@/features/crm/types";
import { dateTimeIn, PAKISTAN_TZ, TIMEZONE_OPTIONS, todayIn, zonedTimeToUtc } from "@/lib/time";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";
import { useDisposition, type FollowUp } from "./api";

const OUTCOMES = Object.keys(OUTCOME_LABELS) as CallOutcome[];

/** Stage the outcome usually leads to (matched by stage meaning, then by name). */
export function suggestedStage(outcome: CallOutcome, campaign: Campaign, currentId: string): string {
  const byName = (...names: string[]) =>
    campaign.stages.find((s) => names.some((n) => s.name.toLowerCase().includes(n)))?.id;
  const byKind = (kind: string) => campaign.stages.find((s) => s.kind === kind)?.id;
  const pick = (() => {
    switch (outcome) {
      case "NO_ANSWER":
      case "BUSY":
      case "VOICEMAIL":
        return byName("attempt");
      case "GATEKEEPER":
        return byName("gatekeeper");
      case "INTERESTED":
        return campaign.stages.find((s) => s.name.toLowerCase() === "interested")?.id;
      case "NOT_INTERESTED":
        return byName("not interested");
      case "CALLBACK_REQUESTED":
        return byName("follow-up", "follow up", "callback");
      case "APPOINTMENT_BOOKED":
        return byKind("BOOKED");
      case "DO_NOT_CONTACT":
        return byKind("DNC");
      case "WRONG_NUMBER":
        return undefined;
    }
  })();
  return pick ?? currentId;
}

type FollowUpKind = "none" | "callback" | "task";

/**
 * Shown after every call: 1) outcome, 2) pipeline stage, 3) follow-up
 * (none / callback at the prospect's local time / another task). Saving
 * records everything at once; "Save & next" then loads the next lead.
 */
export function AfterCallPanel({
  open,
  callId,
  lead,
  campaign,
  callFailed,
  inSession,
  onSaved,
  onDiscard,
}: {
  open: boolean;
  callId: string | null;
  lead: Lead;
  campaign: Campaign | undefined;
  callFailed: boolean;
  inSession: boolean;
  onSaved: (next: boolean) => void;
  onDiscard: () => void;
}) {
  const disposition = useDisposition();
  const now = useNow(15_000);
  const [outcome, setOutcome] = useState<CallOutcome | null>(null);
  const [stageId, setStageId] = useState(lead.stageId);
  const [followKind, setFollowKind] = useState<FollowUpKind>("none");
  const [notes, setNotes] = useState("");
  const [cbDate, setCbDate] = useState(() => todayIn(lead.timezone));
  const [cbTime, setCbTime] = useState("10:00");
  const [cbTz, setCbTz] = useState(lead.timezone);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDue, setTaskDue] = useState("");

  const chooseOutcome = (o: CallOutcome) => {
    setOutcome(o);
    if (campaign) setStageId(suggestedStage(o, campaign, lead.stageId));
    if (o === "CALLBACK_REQUESTED") setFollowKind("callback");
    if (o === "DO_NOT_CONTACT") setFollowKind("none");
  };

  let cbInstant: Date | null = null;
  try {
    if (cbDate && cbTime) cbInstant = zonedTimeToUtc(cbDate, cbTime, cbTz);
  } catch {
    cbInstant = null;
  }
  const cbInPast = cbInstant !== null && cbInstant.getTime() < now - 60_000;

  const followUp = (): FollowUp | null => {
    if (followKind === "none") return { type: "none" };
    if (followKind === "callback") return cbInstant && !cbInPast ? { type: "callback", date: cbDate, time: cbTime, timezone: cbTz } : null;
    if (!taskTitle.trim() || !taskDue) return null;
    return { type: "task", title: taskTitle.trim(), dueAt: new Date(taskDue).toISOString(), priority: "MEDIUM" };
  };

  const save = (next: boolean) => {
    const f = followUp();
    if (!callId || !outcome || !f) return;
    disposition.mutate(
      { id: callId, outcome, stageId: stageId !== lead.stageId ? stageId : undefined, notes: notes.trim() || undefined, followUp: f },
      {
        onSuccess: () => {
          toast.success("Call saved");
          onSaved(next);
        },
        onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save the call"),
      },
    );
  };

  const stage = campaign?.stages.find((s) => s.id === stageId) ?? lead.stage;
  const valid = !!outcome && followUp() !== null;

  return (
    <Dialog open={open} onOpenChange={() => undefined} disablePointerDismissal>
      <DialogContent className="sm:max-w-2xl" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>How did the call go?</DialogTitle>
          <DialogDescription>{lead.businessName ?? lead.contactName ?? lead.phone}</DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <section>
            <h3 className="mb-2 text-sm font-medium">1. Outcome</h3>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5" role="radiogroup" aria-label="Call outcome">
              {OUTCOMES.map((o) => (
                <button
                  key={o}
                  type="button"
                  role="radio"
                  aria-checked={outcome === o}
                  onClick={() => chooseOutcome(o)}
                  className={cn(
                    "rounded-lg px-2 py-2 text-xs font-medium ring-1 transition-colors",
                    outcome === o ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white ring-slate-200 hover:bg-slate-50",
                    o === "DO_NOT_CONTACT" && outcome !== o && "text-red-700",
                  )}
                >
                  {OUTCOME_LABELS[o]}
                </button>
              ))}
            </div>
          </section>

          <section className="grid gap-4 sm:grid-cols-2">
            <div>
              <h3 className="mb-2 text-sm font-medium">2. Pipeline stage</h3>
              <StagePicker stage={stage} stages={campaign?.stages ?? []} onChange={setStageId} disabled={!campaign} />
            </div>
            <div>
              <h3 className="mb-2 text-sm font-medium">Notes</h3>
              <textarea
                className="min-h-16 w-full rounded-lg border px-2.5 py-1.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                placeholder="What was said (saved to the lead)"
                aria-label="Call notes"
                maxLength={5000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </section>

          <section>
            <h3 className="mb-2 text-sm font-medium">3. Next step</h3>
            <div className="mb-3 inline-flex rounded-lg bg-slate-100 p-0.5" role="radiogroup" aria-label="Next step">
              {(
                [
                  ["none", "No follow-up"],
                  ["callback", "Schedule a callback"],
                  ["task", "Create a task"],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={followKind === k}
                  disabled={outcome === "DO_NOT_CONTACT" && k !== "none"}
                  onClick={() => setFollowKind(k)}
                  className={cn("rounded-md px-3 py-1.5 text-sm disabled:opacity-40", followKind === k ? "bg-white shadow-sm" : "text-slate-600")}
                >
                  {label}
                </button>
              ))}
            </div>

            {followKind === "callback" && (
              <div className="grid gap-3 rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200 sm:grid-cols-3">
                <Field>
                  <FieldLabel htmlFor="cb-date">Prospect&apos;s date</FieldLabel>
                  <Input id="cb-date" type="date" value={cbDate} onChange={(e) => setCbDate(e.target.value)} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="cb-time">Prospect&apos;s time</FieldLabel>
                  <Input id="cb-time" type="time" value={cbTime} onChange={(e) => setCbTime(e.target.value)} />
                </Field>
                <Field>
                  <FieldLabel>Prospect&apos;s time zone</FieldLabel>
                  <Select
                    items={Object.fromEntries(TIMEZONE_OPTIONS.map((t) => [t.value, t.label]))}
                    value={cbTz}
                    onValueChange={(v) => v && setCbTz(v as string)}
                  >
                    <SelectTrigger className="w-full" aria-label="Prospect time zone">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TIMEZONE_OPTIONS.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <p className={cn("text-sm sm:col-span-3", cbInPast ? "text-red-700" : "text-slate-700")} aria-live="polite">
                  {cbInstant
                    ? cbInPast
                      ? "That time has already passed."
                      : `Prospect: ${dateTimeIn(cbTz, cbInstant)} → Pakistan: ${dateTimeIn(PAKISTAN_TZ, cbInstant)}. You'll get a reminder 10 minutes before.`
                    : "Choose a date and time."}
                </p>
              </div>
            )}

            {followKind === "task" && (
              <div className="grid gap-3 rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="t-title">Task</FieldLabel>
                  <Input id="t-title" maxLength={200} placeholder="e.g. Email the pricing sheet" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="t-due">Due (your time)</FieldLabel>
                  <Input id="t-due" type="datetime-local" value={taskDue} onChange={(e) => setTaskDue(e.target.value)} />
                </Field>
              </div>
            )}
          </section>
        </div>

        <DialogFooter className="mt-2 gap-2">
          {callFailed && (
            <Button variant="ghost" className="mr-auto" onClick={onDiscard}>
              The call didn&apos;t go through: discard
            </Button>
          )}
          <Button variant="outline" disabled={!valid || disposition.isPending} onClick={() => save(false)}>
            Save
          </Button>
          {inSession && (
            <Button disabled={!valid || disposition.isPending} onClick={() => save(true)}>
              {disposition.isPending && <Loader2 className="animate-spin" aria-hidden />}
              Save &amp; next lead
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
