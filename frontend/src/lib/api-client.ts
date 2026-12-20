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

/* ─── Session state ──────────────────────────────────────────────────────────
 * The access token lives only in memory (never localStorage), so an XSS bug
 * cannot read a long-lived credential. The refresh token is an httpOnly
 * cookie the browser sends to /api/auth/* by itself.
 */

export interface TokenResponse<User = unknown> {
  accessToken: string;
  expiresIn: number;
  user: User;
}

let accessToken: string | null = null;
let refreshInFlight: Promise<TokenResponse | null> | null = null;
let sessionExpiredHandler: (() => void) | null = null;

export const session = {
  setAccessToken(token: string | null) {
    accessToken = token;
  },
  hasAccessToken() {
    return accessToken !== null;
  },
  /** Called when a request needed auth and the session could not be renewed. */
  onExpired(handler: (() => void) | null) {
    sessionExpiredHandler = handler;
  },
};

/**
 * Exchanges the refresh cookie for a new access token (and a rotated cookie).
 *
 * Refresh tokens are single-use and reusing one revokes the whole session,
 * so concurrent refreshes must never send the same cookie twice:
 *  - within this tab, callers share one in-flight request;
 *  - across tabs, the Web Locks API runs them one after another (each tab then
 *    sends the cookie the previous one rotated).
 */
export function refreshSession<User>(): Promise<TokenResponse<User> | null> {
  refreshInFlight ??= withCrossTabLock(async () => {
    try {
      const res = await request<TokenResponse>("/auth/refresh", { method: "POST" }, false);
      accessToken = res.accessToken;
      return res;
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        accessToken = null;
        return null;
      }
      throw error;
    }
  }).finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight as Promise<TokenResponse<User> | null>;
}

function withCrossTabLock<T>(fn: () => Promise<T>): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks?.request) {
    return navigator.locks.request("bd-auth-refresh", fn) as Promise<T>;
  }
  return fn();
}

/* ─── Requests ─────────────────────────────────────────────────────────────── */

export interface ApiRequestInit extends Omit<RequestInit, "body"> {
  /** JSON-serializable body. */
  json?: unknown;
}

/**
 * Single entry point for calls to the NestJS API. Adds the bearer token, and
 * on a 401 renews the session once and retries the request.
 */
export async function apiFetch<T>(path: string, init: ApiRequestInit = {}): Promise<T> {
  try {
    return await request<T>(path, init, true);
  } catch (error) {
    const isAuthRoute = path.startsWith("/auth/login") || path.startsWith("/auth/refresh");
    if (!(error instanceof ApiError) || error.status !== 401 || isAuthRoute) throw error;

    const renewed = await refreshSession();
    if (!renewed) {
      sessionExpiredHandler?.();
      throw error;
    }
    return request<T>(path, init, true);
  }
}

async function request<T>(path: string, init: ApiRequestInit, withAuth: boolean): Promise<T> {
  const { json, headers, ...rest } = init;
  const finalHeaders = new Headers(headers);
  finalHeaders.set("Accept", "application/json");
  if (json !== undefined) finalHeaders.set("Content-Type", "application/json");
  if (withAuth && accessToken) finalHeaders.set("Authorization", `Bearer ${accessToken}`);

  let res: Response;
  try {
    res = await fetch(`${publicConfig.apiUrl}${path}`, {
      ...rest,
      headers: finalHeaders,
      body: json !== undefined ? JSON.stringify(json) : undefined,
      credentials: "include", // sends the refresh cookie to /api/auth/*
    });
  } catch (error) {
    throw new NetworkError(error);
  }

  if (res.status === 204) return undefined as T;
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, body as ApiErrorBody | null);
  return body as T;
}
