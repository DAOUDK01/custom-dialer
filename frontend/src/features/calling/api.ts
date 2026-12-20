import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";

export interface TelephonyStatus {
  configured: boolean;
  /** Number shown to the people we call (E.164), or null if none is set. */
  callerId: string | null;
}

export interface CallCredential {
  token: string;
  /** Unix time in milliseconds. */
  expiresAt: number;
  callerId: string | null;
}

export function useTelephonyStatus() {
  return useQuery({
    queryKey: ["telephony", "status"],
    queryFn: () => apiFetch<TelephonyStatus>("/telephony/status"),
    staleTime: 60_000,
  });
}

/** Short-lived browser calling credential for the signed-in user. */
export function fetchCallCredential(): Promise<CallCredential> {
  return apiFetch<CallCredential>("/telephony/token", { method: "POST" });
}
