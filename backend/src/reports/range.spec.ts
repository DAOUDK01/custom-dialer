import { rangeBounds } from './reports.service.js';

describe('rangeBounds', () => {
  const at = new Date('2026-03-11T20:00:00Z'); // Thu 01:00 Mar 12 in Karachi
  it('today, week (Mon) and month in the given zone', () => {
    expect(rangeBounds('today', 'Asia/Karachi', at).from.toISOString()).toBe('2026-03-11T19:00:00.000Z');
    expect(rangeBounds('week', 'Asia/Karachi', at).from.toISOString()).toBe('2026-03-08T19:00:00.000Z');
    expect(rangeBounds('month', 'Asia/Karachi', at).to.toISOString()).toBe('2026-03-31T19:00:00.000Z');
  });
  it('a New York day across the DST change is 23 hours', () => {
    const r = rangeBounds('today', 'America/New_York', new Date('2026-03-08T12:00:00Z'));
    expect((r.to.getTime() - r.from.getTime()) / 3_600_000).toBe(23);
  });
});
