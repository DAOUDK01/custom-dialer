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

  // Auth: HS256 signing key for access tokens, at least 32 bytes.
  JWT_SECRET: z
    .string()
    .trim()
    .refine((s) => Buffer.byteLength(s, 'utf8') >= 32, 'JWT_SECRET must be at least 32 bytes'),

  // Telephony (required from Phase 6). Placeholders only, never commit values.
  SIGNALWIRE_PROJECT_ID: optionalString,
  SIGNALWIRE_TOKEN: optionalString,
  SIGNALWIRE_SPACE_URL: optionalString,
  SIGNALWIRE_PHONE_NUMBER: optionalString,
});

export type Env = z.infer<typeof envSchema>;
