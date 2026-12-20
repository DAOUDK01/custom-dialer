/** Time display helpers. All instants come from the API in UTC (ISO strings). */

export const PAKISTAN_TZ = "Asia/Karachi";

/** Zones offered for campaigns, leads and callbacks (mirrors backend SUPPORTED_TIMEZONES). */
export const TIMEZONE_OPTIONS = [
  { value: "America/New_York", label: "US Eastern" },
  { value: "America/Chicago", label: "US Central" },
  { value: "America/Denver", label: "US Mountain" },
  { value: "America/Phoenix", label: "US Mountain – Arizona (no DST)" },
  { value: "America/Los_Angeles", label: "US Pacific" },
  { value: "America/Anchorage", label: "US Alaska" },
  { value: "Pacific/Honolulu", label: "US Hawaii (no DST)" },
  { value: "America/Indiana/Indianapolis", label: "US Eastern – Indiana" },
  { value: "America/Detroit", label: "US Eastern – Michigan" },
  { value: "America/Boise", label: "US Mountain – Idaho" },
  { value: "Asia/Karachi", label: "Pakistan (PKT)" },
] as const;

export function timezoneLabel(tz: string): string {
  return TIMEZONE_OPTIONS.find((t) => t.value === tz)?.label ?? tz;
}

/** Browsers name Pakistan's zone "GMT+5"; the team knows it as PKT. */
function withZoneName(tz: string, text: string): string {
  return tz === "Asia/Karachi" ? text.replace(/GMT\+5$/, "PKT") : text;
}

/** "10:32 AM CST" in the given zone. */
export function clockIn(tz: string, at: Date | string = new Date()): string {
  const text = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(
    typeof at === "string" ? new Date(at) : at,
  );
  return withZoneName(tz, text);
}

/** "Thu, Jan 15, 10:00 AM EST" in the given zone. */
export function dateTimeIn(tz: string, at: Date | string): string {
  const text = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(typeof at === "string" ? new Date(at) : at);
  return withZoneName(tz, text);
}

/** "Jan 15, 2026" for a date-only value ("2026-01-15T00:00:00.000Z"). */
export function formatDay(value: string | null | undefined): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
}

/** Short relative-ish timestamp in the viewer's own zone. */
export function formatWhen(value: string | null | undefined): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

/** Local hour (0–23) in the zone, for "is it a good time to call" hints. */
export function hourIn(tz: string, at: Date = new Date()): number {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(at));
}

/** Today's date (YYYY-MM-DD) in the viewer's zone. */
export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/* ─── Conversions (same algorithm as backend/src/common/timezones.ts) ────── */

interface Parts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number;
}

const WEEKDAYS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

export function partsIn(tz: string, at: Date): Parts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "0";
  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    hour: Number(get("hour")),
    minute: Number(get("minute")),
    weekday: WEEKDAYS[get("weekday")] ?? 1,
  };
}

function offsetMinutes(at: Date, tz: string): number {
  const p = partsIn(tz, at);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return Math.round((asUtc - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000);
}

/** The instant at which the wall clock in `tz` shows `date` ("2026-03-10") `time` ("14:30"). */
export function zonedTimeToUtc(date: string, time: string, tz: string): Date {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const naive = Date.UTC(y, mo - 1, d, h, mi);
  const target = `${y}-${mo}-${d} ${h}:${mi}`;
  const before = offsetMinutes(new Date(naive - 86_400_000), tz);
  const after = offsetMinutes(new Date(naive + 86_400_000), tz);
  const candidates = [...new Set([before, after])]
    .map((o) => naive - o * 60_000)
    .filter((t) => {
      const p = partsIn(tz, new Date(t));
      return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}` === target;
    })
    .sort((a, b) => a - b);
  return new Date(candidates[0] ?? naive - before * 60_000);
}

/** Today's date (YYYY-MM-DD) in a zone. */
export function todayIn(tz: string, at: Date = new Date()): string {
  const p = partsIn(tz, at);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** Whether it is calling time for the prospect (window in their local time). */
export function isCallingTime(tz: string, window: { start: string; end: string; days: number[] }, at: Date = new Date()): boolean {
  const p = partsIn(tz, at);
  if (!window.days.includes(p.weekday)) return false;
  const now = p.hour * 60 + p.minute;
  const [sh, sm] = window.start.split(":").map(Number);
  const [eh, em] = window.end.split(":").map(Number);
  const start = sh * 60 + sm;
  const end = eh * 60 + em;
  return start <= end ? now >= start && now < end : now >= start || now < end;
}
