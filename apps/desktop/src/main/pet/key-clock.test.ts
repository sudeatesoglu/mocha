import { describe, expect, it } from 'vitest';
import { createKeyClock } from './key-clock.ts';

function setup() {
  let at = 100_000;
  const clock = createKeyClock({ now: () => at });
  return {
    clock,
    advance: (ms: number) => {
      at += ms;
    },
  };
}
const HERE = { x: 5, y: 5 };

describe('createKeyClock', () => {
  it('knows of no key before any input', () => {
    const { clock } = setup();

    expect(clock.sinceKey()).toBe(Number.POSITIVE_INFINITY);
  });

  it('does not take a long idle first sample for a key', () => {
    const { clock } = setup();
    clock.sample(60_000, HERE);

    expect(clock.sinceKey()).toBe(Number.POSITIVE_INFINITY);
  });

  it('takes input with a still cursor for a key, at the time the input came', () => {
    const { clock, advance } = setup();
    clock.sample(30_000, HERE);
    advance(1_000);
    clock.sample(400, HERE); // idle dropped, the cursor stayed

    expect(clock.sinceKey()).toBe(400);
    advance(5_000);
    expect(clock.sinceKey()).toBe(5_400);
  });

  it('does not take input that moved the cursor for a key', () => {
    const { clock, advance } = setup();
    clock.sample(30_000, HERE);
    advance(1_000);
    clock.sample(200, { x: 9, y: 5 });

    expect(clock.sinceKey()).toBe(Number.POSITIVE_INFINITY);
  });

  it('does not move the key time while the idle time only grows', () => {
    const { clock, advance } = setup();
    clock.sample(30_000, HERE);
    advance(1_000);
    clock.sample(400, HERE);
    advance(1_000);
    clock.sample(1_400, HERE);

    expect(clock.sinceKey()).toBe(1_400);
  });

  it('moves to the latest key', () => {
    const { clock, advance } = setup();
    clock.sample(30_000, HERE);
    advance(1_000);
    clock.sample(400, HERE);
    advance(10_000);
    clock.sample(10_400, HERE);
    advance(1_000);
    clock.sample(100, HERE);

    expect(clock.sinceKey()).toBe(100);
  });
});
