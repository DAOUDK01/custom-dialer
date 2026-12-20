import { z } from 'zod';

/**
 * Backend environment contract. Validated once at startup by ConfigModule:
 * the process refuses to boot with a missing or malformed value instead of
 * failing later at the first request that needs it.
 *
 * Secrets (JWT, SignalWire) live only here, never in the frontend.
 */
const optionalString = z
  .string()
  .trim()
  .transform((v) => (v === '' ? undefined : v))
  .optional();

export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  FRONTEND_URL: z.url().default('http://localhost:3000'),
  LOG_FORMAT: z.enum(['json', 'pretty']).default('pretty'),

  // Database (PostgreSQL via Prisma + pg pool)
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//, 'DATABASE_URL must be a postgresql:// URL'),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),

  // Redis (background jobs / queues, used from the phases that need them)
  REDIS_URL: optionalString,

  // Rate limiting (per client, per minute)
  THROTTLE_LIMIT: z.coerce.number().int().positive().default(120),
  // Number of reverse proxies in front of the API (load balancer = 1). Only
  // then is X-Forwarded-For trusted for the client IP; with 0, a client could
  // otherwise fake its IP and bypass rate limits.
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),

  // Auth: HS256 signing key for access tokens, at least 32 bytes.
  JWT_SECRET: z
    .string()
    .trim()
    .refine((s) => Buffer.byteLength(s, 'utf8') >= 32, 'JWT_SECRET must be at least 32 bytes'),

  // Public sign-up page: anyone can create a company and become its admin.
  // Set to false to allow only accounts made by an admin or the CLI.
  SIGNUP_ENABLED: z.enum(['true', 'false']).default('true'),

  // Task reminders: a worker turns due reminders into in-app notifications
  // every 30 s. Off in tests, which run the sweep themselves.
  REMINDERS_ENABLED: z.enum(['true', 'false']).default('true'),

  // Telephony. Optional: without them the API runs and calling reports "not
  // set up". Placeholders only, never commit values.
  SIGNALWIRE_PROJECT_ID: optionalString,
  SIGNALWIRE_TOKEN: optionalString,
  // Space host, e.g. example.signalwire.com (a pasted https:// URL is accepted)
  SIGNALWIRE_SPACE_URL: optionalString.transform((v) =>
    v?.replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase(),
  ),
  // Caller ID for outbound calls: a number owned in SignalWire, in E.164
  SIGNALWIRE_PHONE_NUMBER: optionalString.refine(
    (v) => v === undefined || /^\+[1-9]\d{7,14}$/.test(v),
    'SIGNALWIRE_PHONE_NUMBER must be in E.164 format, e.g. +12025550123',
  ),
});

export type Env = z.infer<typeof envSchema>;
