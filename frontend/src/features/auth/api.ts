import { apiFetch, session, type TokenResponse } from "@/lib/api-client";
import type { SessionUser } from "./types";

export async function loginRequest(email: string, password: string) {
  const res = await apiFetch<TokenResponse<SessionUser>>("/auth/login", {
    method: "POST",
    json: { email, password },
  });
  session.setAccessToken(res.accessToken);
  return res.user;
}

export async function logoutRequest() {
  try {
    await apiFetch<void>("/auth/logout", { method: "POST" });
  } finally {
    session.setAccessToken(null);
  }
}

export async function changePasswordRequest(currentPassword: string, newPassword: string) {
  const res = await apiFetch<TokenResponse<SessionUser>>("/auth/change-password", {
    method: "POST",
    json: { currentPassword, newPassword },
  });
  // The server ended every other session and issued a fresh token for this one.
  session.setAccessToken(res.accessToken);
  return res.user;
}
