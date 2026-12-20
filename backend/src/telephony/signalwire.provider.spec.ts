import type { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../auth/auth.types.js';
import type { Env } from '../config/env.schema.js';
import { BROWSER_TOKEN_TTL_SECONDS, SignalWireProvider, subscriberReference } from './signalwire.provider.js';
import { TelephonyUnavailableError } from './telephony.provider.js';

const user: AuthUser = {
  id: '6f1c2f4e-0000-4000-8000-000000000001',
  companyId: 'c1',
  role: 'AGENT',
  email: 'agent@acme.test',
  firstName: 'Ana',
  lastName: 'Lee',
};

const fullEnv: Partial<Env> = {
  SIGNALWIRE_SPACE_URL: 'acme.signalwire.com',
  SIGNALWIRE_PROJECT_ID: 'project-id',
  SIGNALWIRE_TOKEN: 'secret-api-token',
  SIGNALWIRE_PHONE_NUMBER: '+12025550123',
};

function provider(env: Partial<Env> = fullEnv) {
  const config = { get: (key: keyof Env) => env[key] } as unknown as ConfigService<Env, true>;
  return new SignalWireProvider(config);
}

describe('SignalWireProvider', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    fetchMock.mockReset();
  });

  it('is configured only with space, project and token', () => {
    expect(provider().isConfigured()).toBe(true);
    expect(provider({ ...fullEnv, SIGNALWIRE_TOKEN: undefined }).isConfigured()).toBe(false);
    expect(provider({ ...fullEnv, SIGNALWIRE_PHONE_NUMBER: undefined }).isConfigured()).toBe(true);
  });

  it('exposes the configured caller ID, or null', () => {
    expect(provider().callerId()).toBe('+12025550123');
    expect(provider({ ...fullEnv, SIGNALWIRE_PHONE_NUMBER: undefined }).callerId()).toBeNull();
  });

  it('mints a subscriber token with Basic auth and an id-based reference', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ token: 'sat-123', refresh_token: 'r' }), { status: 200 }));

    const credential = await provider().createBrowserCredential(user);

    const expireAt = 1_800_000_000 + BROWSER_TOKEN_TTL_SECONDS;
    expect(credential).toEqual({ token: 'sat-123', expiresAt: expireAt * 1000 });

    const [url, maybeInit] = fetchMock.mock.calls[0]!;
    const init = maybeInit!;
    expect(url).toBe('https://acme.signalwire.com/api/fabric/subscribers/tokens');
    expect(init.method).toBe('POST');
    const auth = (init.headers as Record<string, string>).Authorization;
    expect(auth).toBe(`Basic ${Buffer.from('project-id:secret-api-token').toString('base64')}`);
    expect(JSON.parse(init.body as string)).toMatchObject({
      reference: subscriberReference(user.id),
      expire_at: expireAt,
      first_name: 'Ana',
      last_name: 'Lee',
    });
  });

  it('uses the user id, not the email, as the subscriber reference', () => {
    expect(subscriberReference(user.id)).toContain(user.id);
    expect(subscriberReference(user.id)).not.toContain(user.email);
  });

  it('reports rejected credentials without leaking the API token', async () => {
    fetchMock.mockResolvedValue(new Response('Unauthorized', { status: 401 }));
    const error = await provider()
      .createBrowserCredential(user)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TelephonyUnavailableError);
    expect((error as Error).message).toBe('SignalWire rejected the project credentials');
    expect((error as Error).message).not.toContain('secret-api-token');
  });

  it('reports an unreachable SignalWire', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await expect(provider().createBrowserCredential(user)).rejects.toThrow('SignalWire could not be reached');
  });

  it('rejects a response without a token', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));
    await expect(provider().createBrowserCredential(user)).rejects.toThrow('SignalWire returned no token');
  });

  it('refuses to call SignalWire when not configured', async () => {
    await expect(provider({}).createBrowserCredential(user)).rejects.toThrow('SignalWire is not configured');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
