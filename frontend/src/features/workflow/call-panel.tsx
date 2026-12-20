"use client";

import { Grid3x3, Loader2, Mic, MicOff, Pause, Phone, PhoneOff, Play, RefreshCw, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatDuration, formatUsNumber } from "@/features/calling/phone-number";
import type { Lead } from "@/features/crm/types";
import { cn } from "@/lib/utils";
import { reportCallEvent, startCall } from "./api";
import { useOutboundNumbers, useSelectedOutbound } from "./outbound-numbers";
import { useSharedSoftphone } from "./softphone-provider";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];

function Timer({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="font-mono tabular-nums">{formatDuration(Math.max(0, Math.round((now - since) / 1000)))}</span>;
}

/**
 * The integrated dialer of the lead screen. Every call is logged: it is
 * created before dialing and its progress (ringing, answered, ended) is
 * reported as it happens. `onCallLogged` hands the call id to the after-call
 * panel.
 */
export function CallPanel({
  lead,
  autoCall,
  disabledReason,
  onCallLogged,
}: {
  lead: Lead;
  autoCall: boolean;
  /** Why calling is blocked (do not contact), if it is. */
  disabledReason: string | null;
  onCallLogged: (callId: string) => void;
}) {
  const phone = useSharedSoftphone();
  const numbers = useOutboundNumbers();
  const [selected, setSelected] = useState<string | null>(null);
  const [saved, setSaved] = useSelectedOutbound();
  const [showKeypad, setShowKeypad] = useState(false);
  const callIdRef = useRef<string | null>(null);
  const autoCalled = useRef(false);

  const targets = [
    { number: lead.phone, label: "Main" },
    ...lead.altPhones.map((p, i) => ({ number: p, label: `Other ${i + 1}` })),
    ...(lead.decisionMakerPhone ? [{ number: lead.decisionMakerPhone, label: "Decision maker" }] : []),
  ];
  const to = selected ?? lead.phone;
  const fromOptions = numbers.data ?? [];
  const from = fromOptions.find((n) => n.number === saved)?.number ?? fromOptions[0]?.number ?? null;

  const { activate } = phone;
  useEffect(() => activate(), [activate]);

  // Report call progress to the call log.
  const phase = phone.call.phase;
  const problem = phone.call.phase === "ended" ? phone.call.problem : undefined;
  useEffect(() => {
    const id = callIdRef.current;
    if (!id) return;
    if (phase === "ringing") void reportCallEvent(id, "ringing").catch(() => undefined);
    if (phase === "connected") void reportCallEvent(id, "answered").catch(() => undefined);
    if (phase === "ended") {
      void reportCallEvent(id, problem ? "failed" : "ended", problem).catch(() => undefined);
      callIdRef.current = null;
    }
  }, [phase, problem]);

  const inCall = phase === "starting" || phase === "ringing" || phase === "connected";
  const canCall = phone.line.status === "ready" && !inCall && !disabledReason;

  const place = async (number: string) => {
    if (!canCall) return;
    try {
      const record = await startCall({ leadId: lead.id, toNumber: number, fromNumber: from ?? undefined });
      callIdRef.current = record.id;
      onCallLogged(record.id);
      await phone.dial(number, from);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not start the call");
    }
  };

  // "Open and call" from the sheet / board / queue: dial once the line is ready.
  useEffect(() => {
    if (!autoCall || autoCalled.current || !canCall) return;
    autoCalled.current = true;
    void place(lead.phone);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoCall, canCall]);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Phone className="size-4" aria-hidden /> Dialer
        </CardTitle>
        <LineBadge status={phone.line.status} onRetry={phone.reconnect} message={phone.line.status === "error" ? phone.line.message : ""} />
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-2">
          <div>
            <p className="mb-1 text-xs text-muted-foreground">Call</p>
            <Select
              items={Object.fromEntries(targets.map((t) => [t.number, `${formatUsNumber(t.number)} · ${t.label}`]))}
              value={to}
              onValueChange={(v) => v && setSelected(v as string)}
              disabled={inCall}
            >
              <SelectTrigger className="w-full" aria-label="Number to call">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {targets.map((t) => (
                  <SelectItem key={t.number} value={t.number}>
                    {formatUsNumber(t.number)} · {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <p className="mb-1 text-xs text-muted-foreground">From (your number)</p>
            {fromOptions.length > 0 ? (
              <Select
                items={Object.fromEntries(fromOptions.map((n) => [n.number, `${formatUsNumber(n.number)} · ${n.label}`]))}
                value={from}
                onValueChange={(v) => v && setSaved(v as string)}
                disabled={inCall}
              >
                <SelectTrigger className="w-full" aria-label="Outbound number">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {fromOptions.map((n) => (
                    <SelectItem key={n.number} value={n.number}>
                      {formatUsNumber(n.number)} · {n.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <p className="flex h-8 items-center gap-1 text-xs text-amber-700">
                <TriangleAlert className="size-3.5" aria-hidden /> No outbound number assigned
              </p>
            )}
          </div>
        </div>

        <div
          className={cn(
            "flex items-center justify-between rounded-lg px-3 py-2 text-sm",
            phase === "connected" ? "bg-emerald-50 text-emerald-900" : inCall ? "bg-amber-50 text-amber-900" : "bg-slate-50",
          )}
          role="status"
          aria-live="polite"
        >
          <span>
            {phase === "idle" && "Ready"}
            {phase === "starting" && "Starting…"}
            {phase === "ringing" && `Ringing ${formatUsNumber(phone.call.to)}…`}
            {phase === "connected" && (phone.held ? "On hold" : `Connected · ${formatUsNumber(phone.call.to)}`)}
            {phase === "ended" &&
              (phone.call.problem
                ? phone.call.problem
                : `Call ended${phone.call.durationSeconds !== null ? ` · ${formatDuration(phone.call.durationSeconds)}` : " · not answered"}`)}
          </span>
          {phone.call.phase === "connected" && <Timer since={phone.call.connectedAt} />}
        </div>

        {disabledReason && <p className="text-sm text-red-700">{disabledReason}</p>}

        <div className="flex flex-wrap gap-2">
          {!inCall ? (
            <Button className="flex-1 bg-emerald-600 hover:bg-emerald-700" disabled={!canCall} onClick={() => void place(to)}>
              <Phone aria-hidden /> Call
            </Button>
          ) : (
            <Button className="flex-1" variant="destructive" onClick={phone.hangup}>
              <PhoneOff aria-hidden /> End call
            </Button>
          )}
          <Button variant="outline" disabled={phase !== "connected"} aria-pressed={phone.muted} onClick={phone.toggleMute}>
            {phone.muted ? <MicOff aria-hidden /> : <Mic aria-hidden />}
            {phone.muted ? "Unmute" : "Mute"}
          </Button>
          <Button variant="outline" disabled={phase !== "connected"} aria-pressed={phone.held} onClick={phone.toggleHold}>
            {phone.held ? <Play aria-hidden /> : <Pause aria-hidden />}
            {phone.held ? "Resume" : "Hold"}
          </Button>
          <Button variant="outline" disabled={phase !== "connected"} aria-pressed={showKeypad} onClick={() => setShowKeypad((s) => !s)}>
            <Grid3x3 aria-hidden /> Keypad
          </Button>
        </div>

        {showKeypad && phase === "connected" && (
          <div className="grid grid-cols-3 gap-1.5" aria-label="Keypad">
            {KEYS.map((k) => (
              <Button key={k} variant="outline" className="h-10 text-lg" onClick={() => phone.sendDigit(k)}>
                {k}
              </Button>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function LineBadge({ status, message, onRetry }: { status: "connecting" | "ready" | "error"; message: string; onRetry: () => void }) {
  if (status === "ready") return <Badge className="bg-emerald-600">Line ready</Badge>;
  if (status === "connecting")
    return (
      <Badge variant="outline">
        <Loader2 className="size-3 animate-spin" aria-hidden /> Connecting
      </Badge>
    );
  return (
    <Button size="xs" variant="outline" className="text-red-700" title={message} onClick={onRetry}>
      <RefreshCw aria-hidden /> Line error · retry
    </Button>
  );
}
