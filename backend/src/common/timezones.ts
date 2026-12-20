/**
 * Time zone rules for US prospects called from Pakistan.
 *
 * All conversions go through the IANA database built into Node (Intl), so US
 * daylight-saving changes (and Arizona / Hawaii, which do not observe DST) are
 * handled without hand-written offsets. Pakistan (Asia/Karachi) has no DST.
 */

/** Zones offered in the interface. */
export const SUPPORTED_TIMEZONES = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Phoenix',
  'America/Los_Angeles',
  'America/Anchorage',
  'Pacific/Honolulu',
  'America/Indiana/Indianapolis',
  'America/Detroit',
  'America/Boise',
  'Asia/Karachi',
  'UTC',
] as const;

export const PAKISTAN_TZ = 'Asia/Karachi';

/**
 * Timezone of each US state (and DC / territories). Split states use the zone
 * most of their population lives in; a sheet can still give an exact zone per
 * lead, which always wins.
 */
const STATE_TZ: Record<string, string> = {
  AL: 'America/Chicago', AK: 'America/Anchorage', AZ: 'America/Phoenix', AR: 'America/Chicago',
  CA: 'America/Los_Angeles', CO: 'America/Denver', CT: 'America/New_York', DE: 'America/New_York',
  DC: 'America/New_York', FL: 'America/New_York', GA: 'America/New_York', HI: 'Pacific/Honolulu',
  ID: 'America/Boise', IL: 'America/Chicago', IN: 'America/Indiana/Indianapolis', IA: 'America/Chicago',
  KS: 'America/Chicago', KY: 'America/New_York', LA: 'America/Chicago', ME: 'America/New_York',
  MD: 'America/New_York', MA: 'America/New_York', MI: 'America/Detroit', MN: 'America/Chicago',
  MS: 'America/Chicago', MO: 'America/Chicago', MT: 'America/Denver', NE: 'America/Chicago',
  NV: 'America/Los_Angeles', NH: 'America/New_York', NJ: 'America/New_York', NM: 'America/Denver',
  NY: 'America/New_York', NC: 'America/New_York', ND: 'America/Chicago', OH: 'America/New_York',
  OK: 'America/Chicago', OR: 'America/Los_Angeles', PA: 'America/New_York', RI: 'America/New_York',
  SC: 'America/New_York', SD: 'America/Chicago', TN: 'America/Chicago', TX: 'America/Chicago',
  UT: 'America/Denver', VT: 'America/New_York', VA: 'America/New_York', WA: 'America/Los_Angeles',
  WV: 'America/New_York', WI: 'America/Chicago', WY: 'America/Denver', PR: 'America/Puerto_Rico',
  GU: 'Pacific/Guam', VI: 'America/St_Thomas',
};

const STATE_NAMES: Record<string, string> = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA', colorado: 'CO',
  connecticut: 'CT', delaware: 'DE', 'district of columbia': 'DC', florida: 'FL', georgia: 'GA',
  hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA', kansas: 'KS', kentucky: 'KY',
  louisiana: 'LA', maine: 'ME', maryland: 'MD', massachusetts: 'MA', michigan: 'MI', minnesota: 'MN',
  mississippi: 'MS', missouri: 'MO', montana: 'MT', nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH',
  'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY', 'north carolina': 'NC', 'north dakota': 'ND',
  ohio: 'OH', oklahoma: 'OK', oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI',
  'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT',
  virginia: 'VA', washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI', wyoming: 'WY',
  'puerto rico': 'PR', guam: 'GU',
};

/** Common spellings of US zones found in lead sheets. */
const ZONE_ALIASES: Record<string, string> = {
  eastern: 'America/New_York', est: 'America/New_York', edt: 'America/New_York', et: 'America/New_York',
  central: 'America/Chicago', cst: 'America/Chicago', cdt: 'America/Chicago', ct: 'America/Chicago',
  mountain: 'America/Denver', mst: 'America/Denver', mdt: 'America/Denver', mt: 'America/Denver',
  arizona: 'America/Phoenix',
  pacific: 'America/Los_Angeles', pst: 'America/Los_Angeles', pdt: 'America/Los_Angeles', pt: 'America/Los_Angeles',
  alaska: 'America/Anchorage', akst: 'America/Anchorage', hawaii: 'Pacific/Honolulu', hst: 'Pacific/Honolulu',
  pakistan: PAKISTAN_TZ, pkt: PAKISTAN_TZ,
};

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** "Texas", "tx", "TX " → "TX"; unknown → the trimmed input (or null if empty). */
export function normalizeState(input: string | null | undefined): string | null {
  const v = input?.trim();
  if (!v) return null;
  const upper = v.toUpperCase();
  if (STATE_TZ[upper]) return upper;
  return STATE_NAMES[v.toLowerCase()] ?? v.slice(0, 40);
}

/** Reads "Eastern", "EST", "America/Chicago", ... → IANA zone, or null. */
export function parseTimezone(input: string | null | undefined): string | null {
  const v = input?.trim();
  if (!v) return null;
  const alias = ZONE_ALIASES[v.toLowerCase().replace(/\s*(time|standard|daylight)\s*/g, '').trim()];
  if (alias) return alias;
  return isValidTimezone(v) && v.includes('/') ? v : null;
}

/** The prospect's zone: explicit value, else their state, else the campaign's. */
export function resolveLeadTimezone(explicit: string | null | undefined, state: string | null | undefined, fallback: string): string {
  return parseTimezone(explicit) ?? (state ? STATE_TZ[state.toUpperCase()] : undefined) ?? fallback;
}

export interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  /** ISO weekday, 1 = Monday ... 7 = Sunday. */
  weekday: number;
}

const WEEKDAYS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

/** Wall-clock parts of `instant` in `timeZone`. */
export function localParts(instant: Date, timeZone: string): LocalParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
  }).formatToParts(instant);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '0';
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    hour: Number(get('hour')),
    minute: Number(get('minute')),
    second: Number(get('second')),
    weekday: WEEKDAYS[get('weekday')] ?? 1,
  };
}

/** Offset of `timeZone` from UTC at `instant`, in minutes (New York in winter: -300). */
export function offsetMinutes(instant: Date, timeZone: string): number {
  const p = localParts(instant, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(instant.getTime() / 1000) * 1000) / 60_000);
}

/**
 * The instant at which the wall clock in `timeZone` shows the given local
 * date and time ("2026-03-10", "14:30"). A time skipped by a DST jump moves
 * forward by the gap, as clocks do; an ambiguous time takes the earlier one.
 */
export function zonedTimeToUtc(date: string, time: string, timeZone: string): Date {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  const naive = Date.UTC(y, mo - 1, d, h, mi);
  const target = `${y}-${mo}-${d} ${h}:${mi}`;
  // Offsets in force a little before and after: they differ only around a DST change.
  const before = offsetMinutes(new Date(naive - 86_400_000), timeZone);
  const after = offsetMinutes(new Date(naive + 86_400_000), timeZone);
  const candidates = [...new Set([before, after])]
    .map((offset) => naive - offset * 60_000)
    .filter((t) => formatLocal(new Date(t), timeZone) === target)
    .sort((a, b) => a - b);
  // Ambiguous (fall back): the earlier instant. Skipped (spring forward): the
  // pre-change offset, which lands just past the gap.
  return new Date(candidates[0] ?? naive - before * 60_000);
}

function formatLocal(instant: Date, timeZone: string): string {
  const p = localParts(instant, timeZone);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

/** "HH:MM" → minutes since midnight. */
export function minutesOfDay(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Whether `instant` falls in the calling window in the prospect's local time.
 * An end before the start means the window crosses midnight.
 */
export function isWithinCallingHours(
  instant: Date,
  timeZone: string,
  window: { start: string; end: string; days: number[] },
): boolean {
  const p = localParts(instant, timeZone);
  if (!window.days.includes(p.weekday)) return false;
  const now = p.hour * 60 + p.minute;
  const start = minutesOfDay(window.start);
  const end = minutesOfDay(window.end);
  return start <= end ? now >= start && now < end : now >= start || now < end;
}

/** Week of the month as people say it: days 1–7 are week 1, 8–14 week 2, ... */
export function weekOfMonth(day: number): number {
  return Math.ceil(day / 7);
}
