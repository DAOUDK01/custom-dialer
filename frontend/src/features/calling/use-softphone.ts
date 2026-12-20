"use client";

import type { Call, CallStatus, CredentialProvider, DialOptions, SDKCredential, SignalWire } from "@signalwire/js";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Subscription } from "rxjs";
import { ApiError, NetworkError } from "@/lib/api-client";
import { fetchCallCredential } from "./api";

/** Connection of this browser to SignalWire. */
export type LineState = { status: "connecting" } | { status: "ready" } | { status: "error"; message: string };

/** The current (or last) call. */
export type CallState =
  | { phase: "idle" }
  | { phase: "starting"; to: string }
  | { phase: "ringing"; to: string }
  | { phase: "connected"; to: string; connectedAt: number }
  | { phase: "ended"; to: string; durationSeconds: number | null; problem?: string };

const FINAL_STATUSES = new Set<CallStatus>(["disconnected", "failed", "destroyed"]);

function errorMessage(error: unknown): string {
  if (error instanceof ApiError || error instanceof NetworkError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "Unexpected error";
}

function microphoneProblem(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Microphone access is blocked. Allow it in the browser's address bar, then try again.";
  }
  if (name === "NotFoundError") return "No microphone was found. Connect a headset and try again.";
  if (name === "NotReadableError") return "The microphone is in use by another app.";
  return `Could not open the microphone: ${errorMessage(error)}`;
}

/**
 * Browser softphone on SignalWire's Browser SDK.
 *
 * The SDK is loaded only in the browser (it needs WebRTC), when the dialer
 * mounts, and the connection is closed on unmount: leaving the dialer ends a
 * call in progress. Credentials come from our API, never from the bundle, and
 * are renewed by the SDK through `refresh` before they expire.
 */
export function useSoftphone({ enabled = true }: { enabled?: boolean } = {}) {
  const [line, setLine] = useState<LineState>({ status: "connecting" });
  const [call, setCall] = useState<CallState>({ phase: "idle" });
  const [muted, setMuted] = useState(false);
  const [held, setHeld] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const clientRef = useRef<SignalWire | null>(null);
  const callRef = useRef<Call | null>(null);
  const callSubs = useRef<Subscription[]>([]);
  const callerIdRef = useRef<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // --- connection ---------------------------------------------------------
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let client: SignalWire | null = null;
    const subs: Subscription[] = [];

    const credential = async (): Promise<SDKCredential> => {
      try {
        const c = await fetchCallCredential();
        callerIdRef.current = c.callerId;
        return { token: c.token, expiry_at: c.expiresAt };
      } catch (error) {
        if (!cancelled) setLine({ status: "error", message: errorMessage(error) });
        throw error;
      }
    };

    void (async () => {
      try {
        const { SignalWire } = await import("@signalwire/js");
        if (cancelled) return;
        const provider: CredentialProvider = { authenticate: credential, refresh: credential };
        client = new SignalWire(provider, { logLevel: "warn" });
        clientRef.current = client;
        subs.push(
          client.ready$.subscribe((ready) => {
            if (ready) setLine({ status: "ready" });
          }),
          client.errors$.subscribe((error) => setLine({ status: "error", message: errorMessage(error) })),
        );
      } catch (error) {
        if (!cancelled) setLine({ status: "error", message: errorMessage(error) });
      }
    })();

    return () => {
      cancelled = true;
      subs.forEach((s) => s.unsubscribe());
      callSubs.current.forEach((s) => s.unsubscribe());
      callSubs.current = [];
      void callRef.current?.hangup().catch(() => undefined);
      callRef.current = null;
      client?.destroy();
      clientRef.current = null;
    };
  }, [attempt, enabled]);

  const reconnect = useCallback(() => {
    setLine({ status: "connecting" });
    setAttempt((n) => n + 1);
  }, []);

  // --- calls --------------------------------------------------------------
  const endCall = useCallback((ended: Call, to: string, connectedAt: number | null, problem?: string) => {
    if (callRef.current !== ended) return; // already handled (several final statuses arrive)
    callRef.current = null;
    callSubs.current.forEach((s) => s.unsubscribe());
    callSubs.current = [];
    if (audioRef.current) audioRef.current.srcObject = null;
    setMuted(false);
    setHeld(false);
    setCall({
      phase: "ended",
      to,
      durationSeconds: connectedAt === null ? null : Math.round((Date.now() - connectedAt) / 1000),
      problem,
    });
  }, []);

  /** `from`: caller ID to show (an assigned number); defaults to the server's number. */
  const dial = useCallback(
    async (to: string, from?: string | null) => {
      const client = clientRef.current;
      if (!client || callRef.current) return;
      setCall({ phase: "starting", to });

      // Ask for the microphone first: dial() would otherwise wait silently on the prompt.
      try {
        const probe = await navigator.mediaDevices.getUserMedia({ audio: true });
        probe.getTracks().forEach((t) => t.stop());
      } catch (error) {
        setCall({ phase: "ended", to, durationSeconds: null, problem: microphoneProblem(error) });
        return;
      }

      let placed: Call;
      try {
        // `from` (caller ID) is passed through to SignalWire as caller_id_number;
        // it is not in the SDK's public DialOptions type yet.
        const options = {
          audio: true,
          video: false,
          ...((from ?? callerIdRef.current) ? { from: from ?? callerIdRef.current } : {}),
        } as DialOptions;
        placed = await client.dial(to, options);
      } catch (error) {
        setCall({
          phase: "ended",
          to,
          durationSeconds: null,
          problem: `The call could not be placed: ${errorMessage(error)}`,
        });
        return;
      }

      callRef.current = placed;
      setMuted(false);
      setCall({ phase: "ringing", to });
      let connectedAt: number | null = null;
      let lastProblem: string | undefined;

      callSubs.current.push(
        placed.status$.subscribe((status) => {
          if (status === "connected" && connectedAt === null) {
            connectedAt = Date.now();
            setCall({ phase: "connected", to, connectedAt });
          } else if (FINAL_STATUSES.has(status)) {
            endCall(placed, to, connectedAt, status === "failed" ? (lastProblem ?? "The call failed") : lastProblem);
          }
        }),
        placed.remoteStream$.subscribe((stream) => {
          const audio = audioRef.current;
          if (!audio) return;
          audio.srcObject = stream;
          void audio.play().catch(() => undefined);
        }),
        placed.errors$.subscribe((error) => {
          lastProblem = errorMessage(error);
        }),
      );
    },
    [endCall],
  );

  const hangup = useCallback(() => {
    const current = callRef.current;
    if (!current) {
      setCall((c) => (c.phase === "starting" ? { phase: "idle" } : c));
      return;
    }
    void current.hangup().catch(() => undefined);
  }, []);

  const toggleMute = useCallback(() => {
    const current = callRef.current;
    if (!current) return;
    setMuted((wasMuted) => {
      const next = !wasMuted;
      // Disabling the local track mutes instantly and works on any call type.
      current.localStream?.getAudioTracks().forEach((t) => (t.enabled = !next));
      return next;
    });
  }, []);

  /** Hold pauses our media both ways (the prospect hears silence). */
  const toggleHold = useCallback(() => {
    const current = callRef.current;
    if (!current) return;
    void current
      .toggleHold()
      .then(() => setHeld((h) => !h))
      .catch(() => undefined);
  }, []);

  const sendDigit = useCallback((digit: string) => {
    void callRef.current?.sendDigits(digit).catch(() => undefined);
  }, []);

  const reset = useCallback(() => {
    setCall((c) => (c.phase === "ended" ? { phase: "idle" } : c));
  }, []);

  return { line, call, muted, held, audioRef, dial, hangup, toggleMute, toggleHold, sendDigit, reset, reconnect };
}
