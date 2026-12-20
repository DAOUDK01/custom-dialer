import { e164Phone, toE164 } from './phone.js';

describe('toE164', () => {
  it.each([
    ['(202) 555-0147', '+12025550147'],
    ['202.555.0147', '+12025550147'],
    ['+1 202 555 0147', '+12025550147'],
    ['1-202-555-0147', '+12025550147'],
    ['+92 300 1234567', '+923001234567'], // explicit country code wins over the US default
  ])('normalizes %s', (input, expected) => {
    expect(toE164(input)).toBe(expected);
  });

  it.each(['123', 'not a phone', '', '+1 000 000 0000'])('rejects %s', (input) => {
    expect(toE164(input)).toBeNull();
  });
});

describe('e164Phone schema', () => {
  it('outputs E.164', () => {
    expect(e164Phone.parse(' (202) 555-0147 ')).toBe('+12025550147');
  });

  it('fails with a readable message', () => {
    const r = e164Phone.safeParse('12');
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('Invalid phone number');
  });
});
