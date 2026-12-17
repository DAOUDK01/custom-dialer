import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';
import { z } from 'zod';

/**
 * Normalizes a phone number to E.164 (+12025550123). Numbers without a
 * country code are read as US numbers, the primary calling market.
 * Returns null when the input is not a valid number.
 */
export function toE164(input: string, defaultCountry: CountryCode = 'US'): string | null {
  const parsed = parsePhoneNumberFromString(input.trim(), defaultCountry);
  return parsed?.isValid() ? parsed.number : null;
}

/** Zod field: accepts common formats, outputs E.164, rejects invalid numbers. */
export const e164Phone = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .transform((value, ctx) => {
    const e164 = toE164(value);
    if (!e164) {
      ctx.addIssue({ code: 'custom', message: 'Invalid phone number' });
      return z.NEVER;
    }
    return e164;
  });
