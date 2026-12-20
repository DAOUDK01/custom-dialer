/**
 * Phone numbers for the dialer. The product calls the US (and, by the same
 * +1 plan, Canada) only: anything else is refused here, which also keeps an
 * accidental premium-rate or international call from being placed.
 */

export type ParsedNumber = { ok: true; e164: string } | { ok: false; reason: string };

/** Parses what an agent typed or pasted into an E.164 +1 number. */
export function parseDialNumber(input: string): ParsedNumber {
  const trimmed = input.trim();
  if (trimmed === "") return { ok: false, reason: "Enter a phone number" };
  if (/[a-z]/i.test(trimmed)) return { ok: false, reason: "Use digits only" };

  const digits = trimmed.replace(/\D/g, "");
  const hasPlus = trimmed.startsWith("+");

  let national: string;
  if (digits.length === 11 && digits.startsWith("1")) {
    national = digits.slice(1);
  } else if (digits.length === 10 && !hasPlus) {
    national = digits;
  } else if (hasPlus && !digits.startsWith("1")) {
    return { ok: false, reason: "Only US and Canada (+1) numbers can be called" };
  } else {
    return { ok: false, reason: "Enter a 10-digit US number" };
  }

  // North American Numbering Plan: area code and exchange start with 2-9.
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(national)) {
    return { ok: false, reason: "That is not a valid US number" };
  }
  return { ok: true, e164: `+1${national}` };
}

/** +12025550123 -> (202) 555-0123 */
export function formatUsNumber(e164: string): string {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : e164;
}

/** mm:ss, or h:mm:ss past an hour. */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
