import { freeSlots, withinWindows, workingWindows } from './slots.js';

describe('calendar slots', () => {
  const hours = [{ day: 4, start: '09:00', end: '11:00' }]; // Thursdays

  it('turns weekly hours into instants in the closer zone, across DST', () => {
    const jan = workingWindows(hours, 'America/New_York', '2026-01-12', 7);
    expect(jan).toHaveLength(1);
    expect(jan[0].start.toISOString()).toBe('2026-01-15T14:00:00.000Z');
    const jul = workingWindows(hours, 'America/New_York', '2026-07-13', 7);
    expect(jul[0].start.toISOString()).toBe('2026-07-16T13:00:00.000Z');
  });

  it('skips booked times with buffer and the past', () => {
    const w = workingWindows(hours, 'America/New_York', '2026-01-15', 1);
    const booked = [{ start: new Date('2026-01-15T15:00:00Z'), end: new Date('2026-01-15T15:30:00Z') }];
    const slots = freeSlots(w, booked, 30, 0, new Date('2026-01-15T14:10:00Z'));
    expect(slots.map((s) => s.start.toISOString().slice(11, 16))).toEqual(['14:30', '15:30']);
    const buffered = freeSlots(w, booked, 30, 15, new Date('2026-01-01T00:00:00Z'));
    // Steps of 45 min: 14:00, 14:45 (clashes with buffer), 15:30 (clashes), 16:15 (past end)
    expect(buffered.map((s) => s.start.toISOString().slice(11, 16))).toEqual(['14:00']);
    expect(withinWindows(w, new Date('2026-01-15T15:30:00Z'), new Date('2026-01-15T16:00:00Z'))).toBe(true);
    expect(withinWindows(w, new Date('2026-01-15T15:45:00Z'), new Date('2026-01-15T16:15:00Z'))).toBe(false);
  });
});
