import { publicConfig } from "@/lib/config";

/** Mirrors ApiErrorBody in backend/src/common/filters/all-exceptions.filter.ts */
export interface ApiErrorBody {
  statusCode: number;
  error: string;
  message: string | string[];
  path: string;
  timestamp: string;
  details?: unknown;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: ApiErrorBody | null,
  ) {
    const msg = body?.message;
    super(Array.isArray(msg) ? msg.join(", ") : (msg ?? `Request failed (${status})`));
    this.name = "ApiError";
  }
}

/** Thrown when the API cannot be reached at all (server down, CORS, offline). */
export class NetworkError extends Error {
  constructor(cause: unknown) {
    super("Cannot reach the API server", { cause });
    this.name = "NetworkError";
  }
}

/**
 * Single entry point for calls to the NestJS API. Auth headers are added here
 * in Phase 2, so features never build requests by hand.
 */
export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${publicConfig.apiUrl}${path}`, {
      ...init,
      credentials: "include",
      headers: { Accept: "application/json", ...init?.headers },
    });
  } catch (error) {
    throw new NetworkError(error);
  }

  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, body as ApiErrorBody | null);
  return body as T;
}
