import { useQuery } from "@tanstack/react-query";
import { ApiError, apiFetch } from "@/lib/api-client";

export interface Liveness {
  status: "ok";
  service: string;
  uptimeSeconds: number;
  timestamp: string;
}

export type DependencyStatus = Record<string, { status: "up" | "down"; message?: string }>;

export interface Readiness {
  ready: boolean;
  dependencies: DependencyStatus;
}

export function useLiveness() {
  return useQuery({
    queryKey: ["system", "liveness"],
    queryFn: () => apiFetch<Liveness>("/health"),
    refetchInterval: 15_000,
  });
}

/**
 * Readiness answers 503 when a dependency is down; that is a valid status to
 * display, not a failed request, so it is mapped to { ready: false }.
 */
export function useReadiness() {
  return useQuery({
    queryKey: ["system", "readiness"],
    queryFn: async (): Promise<Readiness> => {
      try {
        const res = await apiFetch<{ details: DependencyStatus }>("/health/ready");
        return { ready: true, dependencies: res.details };
      } catch (error) {
        if (error instanceof ApiError && error.status === 503) {
          return {
            ready: false,
            dependencies: (error.body?.details ?? {}) as DependencyStatus,
          };
        }
        throw error;
      }
    },
    refetchInterval: 15_000,
  });
}
