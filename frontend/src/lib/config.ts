import { z } from "zod";

/**
 * Public (browser-visible) configuration. Everything here is inlined into the
 * JS bundle at build time, so it must NEVER hold secrets: no API tokens, no
 * SignalWire credentials, no JWT secret. Those live only in backend/.env.
 *
 * Each variable is referenced literally (process.env.NEXT_PUBLIC_X) because
 * Next.js only inlines static references.
 */
const publicConfigSchema = z.object({
  apiUrl: z.url().default("http://localhost:4000/api"),
});

export const publicConfig = publicConfigSchema.parse({
  apiUrl: process.env.NEXT_PUBLIC_API_URL || undefined,
});
