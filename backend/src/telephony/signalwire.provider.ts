import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthUser } from '../auth/auth.types.js';
import type { Env } from '../config/env.schema.js';
import {
  TelephonyProvider,
  TelephonyUnavailableError,
  type AvailableNumber,
  type BrowserCallCredential,
  type NumberSearch,
  type OwnedNumber,
} from './telephony.provider.js';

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

  /* ─── Phone numbers (Relay REST API: /api/relay/rest/phone_numbers) ───── */

  async searchNumbers(query: NumberSearch): Promise<AvailableNumber[]> {
    const params = new URLSearchParams({ number_type: 'local', max_results: String(query.limit) });
    if (query.areaCode) params.set('areacode', query.areaCode);
    if (query.region) params.set('region', query.region);
    if (query.contains) params.set('contains', query.contains);
    const body = await this.relay<{ data?: Record<string, unknown>[] }>('GET', `/phone_numbers/search?${params.toString()}`);
    return (body.data ?? [])
      .map((n) => ({
        number: str(n.e164) ?? str(n.number) ?? '',
        locality: str(n.rate_center) ?? str(n.locality),
        region: str(n.region),
      }))
      .filter((n) => n.number.startsWith('+'));
  }

  async purchaseNumber(number: string): Promise<OwnedNumber> {
    const n = await this.relay<Record<string, unknown>>('POST', '/phone_numbers', { number });
    const providerId = str(n.id);
    if (!providerId) throw new TelephonyUnavailableError('SignalWire did not confirm the purchase');
    return { providerId, number: str(n.number) ?? number, name: str(n.name) };
  }

  async releaseNumber(providerId: string): Promise<void> {
    await this.relay('DELETE', `/phone_numbers/${encodeURIComponent(providerId)}`);
  }

  async listOwnedNumbers(): Promise<OwnedNumber[]> {
    const body = await this.relay<{ data?: Record<string, unknown>[] }>('GET', '/phone_numbers?page_size=1000');
    return (body.data ?? []).flatMap((n) => {
      const providerId = str(n.id);
      const number = str(n.number);
      return providerId && number ? [{ providerId, number, name: str(n.name) }] : [];
    });
  }

  private async relay<T>(method: string, path: string, json?: unknown): Promise<T> {
    if (!this.isConfigured()) throw new TelephonyUnavailableError('SignalWire is not configured');
    let res: Response;
    try {
      res = await fetch(`https://${this.host}/api/relay/rest${path}`, {
        method,
        headers: {
          Authorization: `Basic ${Buffer.from(`${this.projectId}:${this.apiToken}`).toString('base64')}`,
          Accept: 'application/json',
          ...(json !== undefined && { 'Content-Type': 'application/json' }),
        },
        body: json === undefined ? undefined : JSON.stringify(json),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      throw new TelephonyUnavailableError('SignalWire could not be reached', { cause: error });
    }
    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).slice(0, 300);
      this.logger.error(`SignalWire ${method} ${path.split('?')[0]} failed: HTTP ${res.status} ${detail}`);
      throw new TelephonyUnavailableError(
        res.status === 401 ? 'SignalWire rejected the project credentials' : `SignalWire returned HTTP ${res.status}`,
      );
    }
    if (res.status === 204) return undefined as T;
    return (await res.json().catch(() => ({}))) as T;
  }
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v !== '' ? v : null;
}

/** Stable, tenant-safe SignalWire subscriber reference for an app user. */
export function subscriberReference(userId: string): string {
  return `user-${userId}@dialer.local`;
}
