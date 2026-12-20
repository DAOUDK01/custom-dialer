import { nextOccurrence } from './tasks.service.js';

describe('nextOccurrence', () => {
  it('adds a day or a week, keeping the time', () => {
    expect(nextOccurrence(new Date('2026-03-07T04:00:00Z'), 'DAILY').toISOString()).toBe('2026-03-08T04:00:00.000Z');
    expect(nextOccurrence(new Date('2026-12-28T04:00:00Z'), 'WEEKLY').toISOString()).toBe('2027-01-04T04:00:00.000Z');
  });

  it('monthly clamps to the last day of shorter months', () => {
    expect(nextOccurrence(new Date('2026-01-31T09:00:00Z'), 'MONTHLY').toISOString()).toBe('2026-02-28T09:00:00.000Z');
    expect(nextOccurrence(new Date('2026-12-15T09:00:00Z'), 'MONTHLY').toISOString()).toBe('2027-01-15T09:00:00.000Z');
  });
});
