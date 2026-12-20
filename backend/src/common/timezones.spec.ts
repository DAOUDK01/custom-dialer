import {
  isWithinCallingHours,
  localParts,
  normalizeState,
  parseTimezone,
  resolveLeadTimezone,
  weekOfMonth,
  zonedTimeToUtc,
} from './timezones.js';

describe('timezones', () => {
  describe('zonedTimeToUtc', () => {
    it('converts New York winter (EST, UTC-5) and summer (EDT, UTC-4) times', () => {
      expect(zonedTimeToUtc('2026-01-15', '10:00', 'America/New_York').toISOString()).toBe('2026-01-15T15:00:00.000Z');
      expect(zonedTimeToUtc('2026-07-15', '10:00', 'America/New_York').toISOString()).toBe('2026-07-15T14:00:00.000Z');
    });

    it('a 10 AM Eastern callback is 8 PM in Pakistan in winter and 7 PM in summer', () => {
      const winter = localParts(zonedTimeToUtc('2026-01-15', '10:00', 'America/New_York'), 'Asia/Karachi');
      const summer = localParts(zonedTimeToUtc('2026-07-15', '10:00', 'America/New_York'), 'Asia/Karachi');
      expect([winter.hour, winter.minute]).toEqual([20, 0]);
      expect([summer.hour, summer.minute]).toEqual([19, 0]);
    });

    it('handles the DST change week: the day after the spring-forward Sunday is already EDT', () => {
      // 2026 US DST starts Sunday March 8.
      expect(zonedTimeToUtc('2026-03-07', '09:00', 'America/Chicago').toISOString()).toBe('2026-03-07T15:00:00.000Z');
      expect(zonedTimeToUtc('2026-03-09', '09:00', 'America/Chicago').toISOString()).toBe('2026-03-09T14:00:00.000Z');
    });

    it('moves a time skipped by spring-forward past the gap', () => {
      // 02:30 does not exist on 2026-03-08 in New York; clocks jump 02:00 → 03:00.
      const t = zonedTimeToUtc('2026-03-08', '02:30', 'America/New_York');
      const p = localParts(t, 'America/New_York');
      expect(p.hour).toBe(3);
    });

    it('Arizona has no DST', () => {
      expect(zonedTimeToUtc('2026-01-15', '09:00', 'America/Phoenix').toISOString()).toBe('2026-01-15T16:00:00.000Z');
      expect(zonedTimeToUtc('2026-07-15', '09:00', 'America/Phoenix').toISOString()).toBe('2026-07-15T16:00:00.000Z');
    });
  });

  it('resolves a lead timezone from explicit value, state, then campaign', () => {
    expect(resolveLeadTimezone('Pacific', 'TX', 'America/New_York')).toBe('America/Los_Angeles');
    expect(resolveLeadTimezone(null, 'AZ', 'America/New_York')).toBe('America/Phoenix');
    expect(resolveLeadTimezone('nonsense', null, 'America/Denver')).toBe('America/Denver');
  });

  it('reads state names and zone spellings from sheets', () => {
    expect(normalizeState(' texas ')).toBe('TX');
    expect(normalizeState('ny')).toBe('NY');
    expect(parseTimezone('Eastern Time')).toBe('America/New_York');
    expect(parseTimezone('CST')).toBe('America/Chicago');
    expect(parseTimezone('America/Boise')).toBe('America/Boise');
  });

  it('checks calling hours in the prospect\'s local time and weekday', () => {
    const window = { start: '09:00', end: '18:00', days: [1, 2, 3, 4, 5] };
    // Thu 2026-01-15 15:00Z = 10:00 in New York, 07:00 in Los Angeles.
    const t = new Date('2026-01-15T15:00:00Z');
    expect(isWithinCallingHours(t, 'America/New_York', window)).toBe(true);
    expect(isWithinCallingHours(t, 'America/Los_Angeles', window)).toBe(false);
    // Saturday.
    expect(isWithinCallingHours(new Date('2026-01-17T15:00:00Z'), 'America/New_York', window)).toBe(false);
  });

  it('numbers weeks of the month 1–5', () => {
    expect([1, 7, 8, 14, 15, 28, 29, 31].map(weekOfMonth)).toEqual([1, 1, 2, 2, 3, 4, 5, 5]);
  });
});
