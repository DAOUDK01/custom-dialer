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

/** "10:32 AM CST" in the given zone. */
export function clockIn(tz: string, at: Date | string = new Date()): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(
    typeof at === "string" ? new Date(at) : at,
  );
}

/** "Thu, Jan 15, 10:00 AM EST" in the given zone. */
export function dateTimeIn(tz: string, at: Date | string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(typeof at === "string" ? new Date(at) : at);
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
