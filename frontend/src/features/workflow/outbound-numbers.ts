"use client";

import { useQuery } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";
import { apiFetch } from "@/lib/api-client";

export interface OutboundNumber {
  /** E.164 */
  number: string;
  label: string;
}

/** Numbers the signed-in user may call from: their assigned numbers, else the company default. */
export function useOutboundNumbers() {
  return useQuery({
    queryKey: ["phone-numbers", "mine"],
    queryFn: () => apiFetch<OutboundNumber[]>("/phone-numbers/mine"),
    staleTime: 60_000,
  });
}

const KEY = "bd:outbound-number";
const listeners = new Set<() => void>();

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** The outbound number chosen for this calling session (remembered in this browser). */
export function useSelectedOutbound(): [string | null, (n: string) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => window.localStorage.getItem(KEY),
    () => null,
  );
  const set = useCallback((n: string) => {
    window.localStorage.setItem(KEY, n);
    listeners.forEach((l) => l());
  }, []);
  return [value, set];
}
