import { envSchema } from './env.schema.js';

const base = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db?schema=public',
  JWT_SECRET: 'x'.repeat(48),
};

describe('envSchema', () => {
  it('applies defaults for a minimal valid environment', () => {
    const env = envSchema.parse(base);
    expect(env.PORT).toBe(4000);
    expect(env.NODE_ENV).toBe('development');
    expect(env.FRONTEND_URL).toBe('http://localhost:3000');
    expect(env.DATABASE_POOL_MAX).toBe(10);
  });

  it('coerces numeric strings from the environment', () => {
    const env = envSchema.parse({ ...base, PORT: '4100', DATABASE_POOL_MAX: '5' });
    expect(env.PORT).toBe(4100);
    expect(env.DATABASE_POOL_MAX).toBe(5);
  });

  it('rejects a missing DATABASE_URL', () => {
    expect(envSchema.safeParse({ JWT_SECRET: 'x'.repeat(48) }).success).toBe(false);
  });

  it('rejects a missing JWT_SECRET', () => {
    const { JWT_SECRET: _omit, ...rest } = base;
    expect(envSchema.safeParse(rest).success).toBe(false);
  });

  it('rejects a non-postgres DATABASE_URL', () => {
    const r = envSchema.safeParse({ DATABASE_URL: 'mysql://x' });
    expect(r.success).toBe(false);
  });

  it('treats empty optional telephony values as unset', () => {
    const env = envSchema.parse({ ...base, SIGNALWIRE_TOKEN: '' });
    expect(env.SIGNALWIRE_TOKEN).toBeUndefined();
  });

  it('reduces SIGNALWIRE_SPACE_URL to its host', () => {
    const env = envSchema.parse({ ...base, SIGNALWIRE_SPACE_URL: 'https://Example.SignalWire.com/dashboard' });
    expect(env.SIGNALWIRE_SPACE_URL).toBe('example.signalwire.com');
    expect(envSchema.parse({ ...base, SIGNALWIRE_SPACE_URL: 'x.signalwire.com' }).SIGNALWIRE_SPACE_URL).toBe(
      'x.signalwire.com',
    );
  });

  it('requires SIGNALWIRE_PHONE_NUMBER in E.164 when set', () => {
    expect(envSchema.safeParse({ ...base, SIGNALWIRE_PHONE_NUMBER: '(202) 555-0123' }).success).toBe(false);
    expect(envSchema.parse({ ...base, SIGNALWIRE_PHONE_NUMBER: '+12025550123' }).SIGNALWIRE_PHONE_NUMBER).toBe(
      '+12025550123',
    );
    expect(envSchema.parse({ ...base, SIGNALWIRE_PHONE_NUMBER: '' }).SIGNALWIRE_PHONE_NUMBER).toBeUndefined();
  });

  it('rejects a JWT_SECRET under 32 bytes', () => {
    const r = envSchema.safeParse({ ...base, JWT_SECRET: 'x'.repeat(31) });
    expect(r.success).toBe(false);
  });

  it('accepts a strong JWT_SECRET', () => {
    const secret = 'x'.repeat(48);
    expect(envSchema.parse({ ...base, JWT_SECRET: secret }).JWT_SECRET).toBe(secret);
  });
});
