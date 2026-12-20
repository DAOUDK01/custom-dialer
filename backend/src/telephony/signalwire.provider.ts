import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthUser } from '../auth/auth.types.js';
import type { Env } from '../config/env.schema.js';
import { TelephonyProvider, TelephonyUnavailableError, type BrowserCallCredential } from './telephony.provider.js';

/** Lifetime of a browser token; the web app renews it before it runs out. */
export const BROWSER_TOKEN_TTL_SECONDS = 60 * 60;
const REQUEST_TIMEOUT_MS = 10_000;

/**
 * SignalWire implementation: mints a Subscriber Access Token (SAT) through
 * the Fabric REST API, which the Browser SDK uses to dial from the browser.
 * https://signalwire.com/docs/apis/rest/subscribers/tokens/create-subscriber-token
 *
 * Each app user maps to one SignalWire subscriber, keyed by a reference built
 * from the user's id (not their email): ids are unique across companies, so
 * two tenants can never share a subscriber, and the reference does not change
 * when someone's email does. SignalWire creates the subscriber on first use.
 */
@Injectable()
export class SignalWireProvider extends TelephonyProvider {
  private readonly logger = new Logger(SignalWireProvider.name);
  private readonly host: string | undefined;
  private readonly projectId: string | undefined;
  private readonly apiToken: string | undefined;
  private readonly phoneNumber: string | undefined;

  constructor(config: ConfigService<Env, true>) {
    super();
    this.host = config.get('SIGNALWIRE_SPACE_URL', { infer: true });
    this.projectId = config.get('SIGNALWIRE_PROJECT_ID', { infer: true });
    this.apiToken = config.get('SIGNALWIRE_TOKEN', { infer: true });
    this.phoneNumber = config.get('SIGNALWIRE_PHONE_NUMBER', { infer: true });
  }

  isConfigured(): boolean {
    return !!(this.host && this.projectId && this.apiToken);
  }

  callerId(): string | null {
    return this.phoneNumber ?? null;
  }

  async createBrowserCredential(user: AuthUser): Promise<BrowserCallCredential> {
    if (!this.isConfigured()) throw new TelephonyUnavailableError('SignalWire is not configured');

    const expireAt = Math.floor(Date.now() / 1000) + BROWSER_TOKEN_TTL_SECONDS;
    let res: Response;
    try {
      res = await fetch(`https://${this.host}/api/fabric/subscribers/tokens`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${this.projectId}:${this.apiToken}`).toString('base64')}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          reference: subscriberReference(user.id),
          expire_at: expireAt,
          first_name: user.firstName,
          last_name: user.lastName,
          display_name: `${user.firstName} ${user.lastName}`,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      throw new TelephonyUnavailableError('SignalWire could not be reached', { cause: error });
    }

    if (!res.ok) {
      // Log status and SignalWire's message (never the request: it carries the API token).
      const detail = (await res.text().catch(() => '')).slice(0, 300);
      this.logger.error(`SignalWire token request failed: HTTP ${res.status} ${detail}`);
      throw new TelephonyUnavailableError(
        res.status === 401 ? 'SignalWire rejected the project credentials' : `SignalWire returned HTTP ${res.status}`,
      );
    }

    const body = (await res.json().catch(() => null)) as { token?: unknown } | null;
    if (typeof body?.token !== 'string' || body.token === '') {
      throw new TelephonyUnavailableError('SignalWire returned no token');
    }
    return { token: body.token, expiresAt: expireAt * 1000 };
  }
}

/** Stable, tenant-safe SignalWire subscriber reference for an app user. */
export function subscriberReference(userId: string): string {
  return `user-${userId}@dialer.local`;
}
