import { localParts, zonedTimeToUtc } from '../common/timezones.js';
import type { WeeklyHours } from './calendar.schemas.js';

export interface Interval {
  start: Date;
  end: Date;
}

/** `date` plus `n` days, both YYYY-MM-DD. */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function dateIn(tz: string, at: Date): string {
  const p = localParts(at, tz);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

function isoWeekday(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return wd === 0 ? 7 : wd;
}

/** Working windows of the closer between two local dates (inclusive), as instants. */
export function workingWindows(hours: WeeklyHours, tz: string, firstDay: string, days: number): Interval[] {
  const out: Interval[] = [];
  for (let i = 0; i < days; i++) {
    const day = addDays(firstDay, i);
    const wd = isoWeekday(day);
    for (const h of hours.filter((x) => x.day === wd)) {
      out.push({ start: zonedTimeToUtc(day, h.start, tz), end: zonedTimeToUtc(day, h.end, tz) });
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** Whether [start, end) lies inside one of the windows. */
export function withinWindows(windows: Interval[], start: Date, end: Date): boolean {
  return windows.some((w) => w.start <= start && end <= w.end);
}

/**
 * Free meeting slots: steps of `meeting + buffer` minutes through each window,
 * skipping the past and anything overlapping a booking (padded by the buffer).
 */
export function freeSlots(windows: Interval[], booked: Interval[], meetingMin: number, bufferMin: number, now: Date): Interval[] {
  const meeting = meetingMin * 60_000;
  const buffer = bufferMin * 60_000;
  const slots: Interval[] = [];
  for (const w of windows) {
    for (let t = w.start.getTime(); t + meeting <= w.end.getTime(); t += meeting + buffer) {
      const start = new Date(t);
      const end = new Date(t + meeting);
      if (start <= now) continue;
      const clash = booked.some((b) => start.getTime() < b.end.getTime() + buffer && b.start.getTime() - buffer < end.getTime());
      if (!clash) slots.push({ start, end });
    }
  }
  return slots;
}
