import { RateLimitStore } from './rate-limit.js';

describe('RateLimitStore', () => {
  it('counts hits per key within a window and starts over after it', () => {
    const store = new RateLimitStore();
    expect(store.hit('a', 1000, 0).count).toBe(1);
    expect(store.hit('a', 1000, 500).count).toBe(2);
    expect(store.hit('b', 1000, 500).count).toBe(1);
    expect(store.hit('a', 1000, 1000).count).toBe(1); // window over
  });

  it('reset clears every counter', () => {
    const store = new RateLimitStore();
    store.hit('a', 60_000, 0);
    store.hit('a', 60_000, 0);
    store.reset();
    expect(store.hit('a', 60_000, 1).count).toBe(1);
  });
});
