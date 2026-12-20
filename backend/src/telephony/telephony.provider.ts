import type { AuthUser } from '../auth/auth.types.js';

/** Short-lived credential the browser uses to place calls directly. */
export interface BrowserCallCredential {
  token: string;
  /** Expiry as a Unix timestamp in milliseconds. */
  expiresAt: number;
}

/**
 * Telephony provider seam. SignalWire is the first implementation; Twilio or
 * Telnyx could be added behind the same contract without touching callers.
 *
 * The provider's own API credentials never leave the server: the browser only
 * ever receives a short-lived, per-user credential.
 */
export abstract class TelephonyProvider {
  /** True when the provider has everything it needs to mint credentials. */
  abstract isConfigured(): boolean;

  /** Number shown to the called party, in E.164, or null if none is configured. */
  abstract callerId(): string | null;

  /** Mints a browser calling credential for this user. */
  abstract createBrowserCredential(user: AuthUser): Promise<BrowserCallCredential>;

  /** Numbers available to buy (US local numbers). */
  abstract searchNumbers(query: NumberSearch): Promise<AvailableNumber[]>;

  /** Buys a number found by searchNumbers. Charges the provider account. */
  abstract purchaseNumber(number: string): Promise<OwnedNumber>;

  /** Gives a number back to the provider (stops its monthly rental). */
  abstract releaseNumber(providerId: string): Promise<void>;

  /** Numbers the provider account already owns (to import them). */
  abstract listOwnedNumbers(): Promise<OwnedNumber[]>;
}

export interface NumberSearch {
  areaCode?: string;
  region?: string;
  contains?: string;
  limit: number;
}

export interface AvailableNumber {
  /** E.164 */
  number: string;
  locality: string | null;
  region: string | null;
}

export interface OwnedNumber {
  providerId: string;
  /** E.164 */
  number: string;
  name: string | null;
}

/** Thrown when the provider cannot be reached or rejects the request. */
export class TelephonyUnavailableError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'TelephonyUnavailableError';
  }
}
