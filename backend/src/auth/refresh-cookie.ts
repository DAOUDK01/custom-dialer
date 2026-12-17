import { ForbiddenException } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';

export const REFRESH_COOKIE = 'bd_refresh';
/** Matches refreshToken.absoluteTtl in AuthModule (the family lifetime). */
export const REFRESH_COOKIE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

function cookieOptions(secure: boolean): CookieOptions {
  return {
    httpOnly: true, // never readable by page scripts (XSS can't steal it)
    secure, // HTTPS only in production
    sameSite: 'lax', // not sent on cross-site POSTs (CSRF)
    path: '/api/auth', // only sent to the endpoints that use it
  };
}

export function setRefreshCookie(res: Response, token: string, secure: boolean): void {
  res.cookie(REFRESH_COOKIE, token, { ...cookieOptions(secure), maxAge: REFRESH_COOKIE_MAX_AGE_MS });
}

export function clearRefreshCookie(res: Response, secure: boolean): void {
  res.clearCookie(REFRESH_COOKIE, cookieOptions(secure));
}

export function readRefreshCookie(req: Request): string | undefined {
  const value = (req.cookies as Record<string, unknown> | undefined)?.[REFRESH_COOKIE];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/**
 * Defense in depth for the cookie-authenticated endpoints: a browser request
 * must come from the configured frontend origin. (Requests without an Origin
 * header are not browser cross-site requests and carry no victim cookies.)
 */
export function assertTrustedOrigin(req: Request, frontendUrl: string): void {
  const origin = req.get('origin');
  if (origin && origin !== new URL(frontendUrl).origin) {
    throw new ForbiddenException('Untrusted origin');
  }
}
