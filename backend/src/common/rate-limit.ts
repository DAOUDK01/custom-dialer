import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import type { Env } from '../config/env.schema.js';

/**
 * Per-client rate limiting: a fixed window per route and client IP.
 *
 * Replaces @nestjs/throttler, whose CommonJS build require()s the ESM-only
 * @nestjs/common and so cannot load on Vercel's Node runtime. The decorators
 * keep its shape. Counters live in memory, so with several API instances
 * (serverless) each instance counts on its own: a brake on abuse, not a quota.
 */

export interface RateLimit {
  /** Requests allowed per window. */
  limit: number;
  /** Window length in milliseconds. */
  ttl: number;
}

const LIMIT_KEY = 'rate-limit:limit';
const SKIP_KEY = 'rate-limit:skip';

/** Overrides the default limit for a route or a controller. */
export const Throttle = (options: { default: RateLimit }) => SetMetadata(LIMIT_KEY, options.default);

/** Exempts a route or a controller (e.g. health checks) from rate limiting. */
export const SkipThrottle = () => SetMetadata(SKIP_KEY, true);

interface Window {
  count: number;
  resetAt: number;
}

@Injectable()
export class RateLimitStore {
  private readonly windows = new Map<string, Window>();
  private nextSweep = 0;

  /** Counts one request; returns the window it falls in. */
  hit(key: string, ttl: number, now = Date.now()): Window {
    this.sweep(now);
    let window = this.windows.get(key);
    if (!window || window.resetAt <= now) {
      window = { count: 0, resetAt: now + ttl };
      this.windows.set(key, window);
    }
    window.count++;
    return window;
  }

  /** Forgets every counter (tests sign in more often than the limit allows). */
  reset(): void {
    this.windows.clear();
  }

  /** Drops expired windows at most once a minute, so memory stays bounded. */
  private sweep(now: number): void {
    if (now < this.nextSweep) return;
    this.nextSweep = now + 60_000;
    for (const [key, window] of this.windows) if (window.resetAt <= now) this.windows.delete(key);
  }
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly defaultLimit: RateLimit;

  constructor(
    private readonly reflector: Reflector,
    private readonly store: RateLimitStore,
    config: ConfigService<Env, true>,
  ) {
    this.defaultLimit = { limit: config.get('THROTTLE_LIMIT', { infer: true }), ttl: 60_000 };
  }

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(SKIP_KEY, targets)) return true;
    const { limit, ttl } = this.reflector.getAllAndOverride<RateLimit>(LIMIT_KEY, targets) ?? this.defaultLimit;

    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    // req.ip honours TRUST_PROXY, so a client cannot fake its address.
    const key = `${req.ip ?? 'unknown'}:${context.getClass().name}.${context.getHandler().name}`;
    const window = this.store.hit(key, ttl);

    if (window.count > limit) {
      res.setHeader('Retry-After', Math.max(1, Math.ceil((window.resetAt - Date.now()) / 1000)));
      throw new HttpException('Too many requests, try again later', HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }
}
