"use client";

import { Delete, Grid3x3, Loader2, Mic, MicOff, Phone, PhoneOff, RefreshCw, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useTelephonyStatus } from "./api";
import { formatDuration, formatUsNumber, parseDialNumber } from "./phone-number";
import { useSoftphone, type CallState, type LineState } from "./use-softphone";

const KEYS: [string, string][] = [
  ["1", ""],
  ["2", "ABC"],
  ["3", "DEF"],
  ["4", "GHI"],
  ["5", "JKL"],
  ["6", "MNO"],
  ["7", "PQRS"],
  ["8", "TUV"],
  ["9", "WXYZ"],
  ["*", ""],
  ["0", "+"],
  ["#", ""],
];

/** Dialer screen: checks that calling is set up, then mounts the softphone. */
export function Dialer() {
  const status = useTelephonyStatus();

  if (status.isPending) {
    return (
      <div className="flex justify-center py-16 text-muted-foreground">
        <Loader2 className="size-5 animate-spin" aria-label="Loading" />
      </div>
    );
  }

  if (status.isError || !status.data.configured) {
    return (
      <Card className="mx-auto max-w-md">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <TriangleAlert className="size-4 text-amber-500" aria-hidden />
            Calling is not available
          </CardTitle>
          <CardDescription>
            {status.isError
              ? status.error.message
              : "SignalWire is not set up on the server. An administrator needs to add the SignalWire project ID, API token and space URL to the backend configuration."}
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return <Softphone callerId={status.data.callerId} />;
}

function Softphone({ callerId }: { callerId: string | null }) {
  const { line, call, muted, audioRef, dial, hangup, toggleMute, sendDigit, reset, reconnect } = useSoftphone();
  const [number, setNumber] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const [showKeypad, setShowKeypad] = useState(false);
  const [sentDigits, setSentDigits] = useState("");

  const inCall = call.phase === "starting" || call.phase === "ringing" || call.phase === "connected";

  const startCall = () => {
    const parsed = parseDialNumber(number);
    if (!parsed.ok) {
      setInputError(parsed.reason);
      return;
    }
    setInputError(null);
    setSentDigits("");
    setShowKeypad(false);
    setNumber(formatUsNumber(parsed.e164));
    void dial(parsed.e164);
  };

  const pressKey = (key: string) => {
    if (inCall) {
      if (call.phase !== "connected") return;
      sendDigit(key);
      setSentDigits((d) => (d + key).slice(-24));
    } else {
      reset();
      setInputError(null);
      setNumber((n) => n + key);
    }
  };

  return (
    <Card className="mx-auto w-full max-w-sm">
      <CardHeader className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">Dialer</CardTitle>
          <LineBadge line={line} onReconnect={reconnect} />
        </div>
        <CardDescription>
          {callerId ? (
            <>Calling from {formatUsNumber(callerId)}</>
          ) : (
            <span className="text-amber-700">
              No caller ID number is set. Calls to phones need a SignalWire number (SIGNALWIRE_PHONE_NUMBER).
            </span>
          )}
        </CardDescription>
        {line.status === "error" && (
          <p role="alert" className="rounded-md bg-red-50 p-2 text-sm text-red-700 ring-1 ring-red-200">
            {line.message}
          </p>
        )}
      </CardHeader>

      <CardContent className="space-y-5">
        {inCall ? (
          <ActiveCall call={call} sentDigits={sentDigits} />
        ) : (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              startCall();
            }}
            noValidate
          >
            <label htmlFor="dial-number" className="sr-only">
              Phone number
            </label>
            <div className="relative">
              <Input
                id="dial-number"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                placeholder="(202) 555-0123"
                value={number}
                onChange={(e) => {
                  setNumber(e.target.value);
                  setInputError(null);
                  reset();
                }}
                aria-invalid={!!inputError}
                aria-describedby={inputError ? "dial-error" : undefined}
                className="h-12 pr-10 text-center text-xl tracking-wide"
              />
              {number && (
                <button
                  type="button"
                  onClick={() => setNumber((n) => n.slice(0, -1))}
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1.5 text-muted-foreground hover:bg-slate-100"
                  aria-label="Delete last digit"
                >
                  <Delete className="size-4" aria-hidden />
                </button>
              )}
            </div>
            {inputError && (
              <p id="dial-error" className="text-center text-sm text-red-600">
                {inputError}
              </p>
            )}
            {call.phase === "ended" && <CallSummary call={call} />}
          </form>
        )}

        {(!inCall || showKeypad) && <Keypad onPress={pressKey} disabled={inCall && call.phase !== "connected"} />}

        <div className="flex items-center justify-center gap-4">
          {inCall ? (
            <>
              <RoundButton
                label={muted ? "Unmute" : "Mute"}
                onClick={toggleMute}
                disabled={call.phase !== "connected"}
                className={muted ? "bg-amber-100 text-amber-800 hover:bg-amber-200" : undefined}
              >
                {muted ? <MicOff aria-hidden /> : <Mic aria-hidden />}
              </RoundButton>
              <RoundButton
                label="Hang up"
                onClick={hangup}
                className="size-16 bg-red-600 text-white hover:bg-red-700"
              >
                <PhoneOff className="size-6" aria-hidden />
              </RoundButton>
              <RoundButton
                label={showKeypad ? "Hide keypad" : "Show keypad"}
                onClick={() => setShowKeypad((s) => !s)}
                pressed={showKeypad}
              >
                <Grid3x3 aria-hidden />
              </RoundButton>
            </>
          ) : (
            <RoundButton
              label="Call"
              onClick={startCall}
              disabled={line.status !== "ready"}
              className="size-16 bg-emerald-600 text-white hover:bg-emerald-700"
            >
              <Phone className="size-6" aria-hidden />
            </RoundButton>
          )}
        </div>

        {/* Remote party audio; the SDK hands us the stream, we play it. */}
        <audio ref={audioRef} autoPlay className="hidden" />
      </CardContent>
    </Card>
  );
}

function LineBadge({ line, onReconnect }: { line: LineState; onReconnect: () => void }) {
  if (line.status === "ready") {
    return <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">Ready</Badge>;
  }
  if (line.status === "connecting") {
    return (
      <Badge variant="secondary" className="gap-1">
        <Loader2 className="size-3 animate-spin" aria-hidden />
        Connecting
      </Badge>
    );
  }
  return (
    <Button size="sm" variant="outline" onClick={onReconnect}>
      <RefreshCw aria-hidden />
      Reconnect
    </Button>
  );
}

function ActiveCall({ call, sentDigits }: { call: CallState & { to: string }; sentDigits: string }) {
  return (
    <div className="space-y-1 py-2 text-center" aria-live="polite">
      <p className="text-2xl font-semibold tracking-wide">{formatUsNumber(call.to)}</p>
      <p className="text-sm text-muted-foreground">
        {call.phase === "starting" && "Starting…"}
        {call.phase === "ringing" && "Ringing…"}
        {call.phase === "connected" && <CallTimer since={call.connectedAt} />}
      </p>
      {sentDigits && <p className="font-mono text-sm text-slate-500">{sentDigits}</p>}
    </div>
  );
}

function CallSummary({ call }: { call: Extract<CallState, { phase: "ended" }> }) {
  if (call.problem) {
    return (
      <p role="alert" className="text-center text-sm text-red-600">
        {call.problem}
      </p>
    );
  }
  return (
    <p className="text-center text-sm text-muted-foreground" aria-live="polite">
      Call ended{call.durationSeconds !== null ? ` · ${formatDuration(call.durationSeconds)}` : " · not answered"}
    </p>
  );
}

function CallTimer({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return <span className="font-mono text-emerald-700">{formatDuration((now - since) / 1000)}</span>;
}

function Keypad({ onPress, disabled }: { onPress: (key: string) => void; disabled?: boolean }) {
  return (
    <div className="mx-auto grid max-w-64 grid-cols-3 gap-3" role="group" aria-label="Keypad">
      {KEYS.map(([key, letters]) => (
        <button
          key={key}
          type="button"
          disabled={disabled}
          onClick={() => onPress(key)}
          className="flex h-14 flex-col items-center justify-center rounded-full bg-slate-100 transition-colors hover:bg-slate-200 focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:outline-none active:bg-slate-300 disabled:opacity-40"
          aria-label={key === "*" ? "Star" : key === "#" ? "Pound" : key}
        >
          <span className="text-xl leading-none font-medium">{key}</span>
          {letters && <span className="text-[10px] tracking-widest text-slate-500">{letters}</span>}
        </button>
      ))}
    </div>
  );
}

function RoundButton({
  label,
  onClick,
  disabled,
  pressed,
  className,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className={cn(
        "flex size-12 items-center justify-center rounded-full bg-slate-100 text-slate-700 transition-colors hover:bg-slate-200 focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-40 [&_svg]:size-5",
        pressed && "bg-slate-300",
        className,
      )}
    >
      {children}
    </button>
  );
}
