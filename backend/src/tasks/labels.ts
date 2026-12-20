import { PAKISTAN_TZ } from '../common/timezones.js';

function format(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(at);
}

/** "Thu, Jan 15, 10:00 AM EST (8:00 PM PKT)": prospect time first when known, then Pakistan time. */
export function dateTimeLabel(at: Date, prospectTimezone: string | null): string {
  const pk = format(at, PAKISTAN_TZ);
  if (!prospectTimezone || prospectTimezone === PAKISTAN_TZ) return pk;
  const pkTime = new Intl.DateTimeFormat('en-US', { timeZone: PAKISTAN_TZ, hour: 'numeric', minute: '2-digit' }).format(at);
  return `${format(at, prospectTimezone)} (${pkTime} PKT)`;
}
