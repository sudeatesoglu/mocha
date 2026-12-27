import { describe, expect, it } from 'vitest';
import { BOB_PX, SWAY_PX, wingAt } from './flight-motion.ts';
import {
  ARC_LIFT_RATIO,
  choosePerch,
  flightDuration,
  flightFrame,
  flightPath,
  HOME_CHANCE,
  MAX_ARC_LIFT_PX,
  MAX_FLIGHT_DELAY_MS,
  MAX_FLIGHT_MS,
  MIN_FLIGHT_DELAY_MS,
  MIN_FLIGHT_MS,
  nextFlightDelay,
  PERCH_MARGIN,
  type PerchArea,
} from './perch.ts';

const SIZE = 100;
const area: PerchArea = { x: 0, y: 0, width: 1000, height: 800 };
const far = { x: -5000, y: -5000 };
const fixed = (value: number) => () => value;
const inside = (spot: { x: number; y: number }, within: PerchArea = area) =>
  spot.x >= within.x &&
  spot.y >= within.y &&
  spot.x + SIZE <= within.x + within.width &&
  spot.y + SIZE <= within.y + within.height;

describe('choosePerch', () => {
  it('picks a spot fully inside the area, whatever the random number', () => {
    for (const value of [0, 0.25, 0.5, 0.99999]) {
      const spot = choosePerch(area, SIZE, { x: 450, y: 350 }, far, undefined, fixed(value));
      expect(spot).toBeDefined();
      expect(inside(spot as { x: number; y: number })).toBe(true);
    }
  });

  it('picks the first spot (top-left corner) for 0 and the last for a number near 1', () => {
    const first = choosePerch(area, SIZE, { x: 450, y: 350 }, far, undefined, fixed(0));
    expect(first).toEqual({ x: PERCH_MARGIN, y: PERCH_MARGIN });
    const last = choosePerch(area, SIZE, { x: 450, y: 350 }, far, undefined, fixed(0.99999));
    expect(last?.x).toBeGreaterThan(area.width / 2);
  });

  it('works in an area that does not start at the origin', () => {
    const offset: PerchArea = { x: 1440, y: 25, width: 800, height: 600 };
    const spot = choosePerch(offset, SIZE, { x: 1500, y: 100 }, far, undefined, fixed(0.6));
    expect(spot).toBeDefined();
    expect(inside(spot as { x: number; y: number }, offset)).toBe(true);
  });

  it('skips spots too close to the current one', () => {
    const current = { x: PERCH_MARGIN, y: PERCH_MARGIN };
    for (const value of [0, 0.3, 0.7, 0.99999]) {
      const spot = choosePerch(area, SIZE, current, far, undefined, fixed(value));
      expect(
        Math.hypot((spot?.x ?? 0) - current.x, (spot?.y ?? 0) - current.y),
      ).toBeGreaterThanOrEqual(SIZE * 1.5);
    }
  });

  it('skips a spot under the cursor', () => {
    const current = { x: 450, y: 350 };
    const first = choosePerch(area, SIZE, current, far, undefined, fixed(0));
    const spot = choosePerch(
      area,
      SIZE,
      current,
      { x: PERCH_MARGIN + 10, y: PERCH_MARGIN + 10 },
      undefined,
      fixed(0),
    );
    expect(first).toEqual({ x: PERCH_MARGIN, y: PERCH_MARGIN });
    expect(spot).not.toEqual(first);
    expect(spot).toBeDefined();
  });

  it('returns undefined when the cursor is on the only candidate', () => {
    const tiny: PerchArea = { x: 0, y: 0, width: 100, height: 100 };
    const current = { x: 500, y: 500 };
    expect(choosePerch(tiny, SIZE, current, far, undefined, fixed(0))).toEqual({ x: 0, y: 0 });
    expect(choosePerch(tiny, SIZE, current, { x: 50, y: 50 }, undefined, fixed(0))).toBeUndefined();
  });

  it('keeps every spot inside a tiny area, collapsed to one spot', () => {
    const tiny: PerchArea = { x: 10, y: 20, width: 60, height: 60 };
    const spot = choosePerch(tiny, SIZE, { x: 900, y: 900 }, far, undefined, fixed(0.5));
    expect(spot).toEqual({ x: 10, y: 20 });
  });

  it('returns undefined when the only spot is where Mocha already is', () => {
    const tiny: PerchArea = { x: 0, y: 0, width: 100, height: 100 };
    expect(choosePerch(tiny, SIZE, { x: 0, y: 0 }, far, undefined, fixed(0))).toBeUndefined();
  });

  it('goes home when the roll is below the home chance', () => {
    const home = { x: 300, y: 200 };
    const current = { x: 700, y: 600 };
    expect(choosePerch(area, SIZE, current, far, home, fixed(HOME_CHANCE - 0.01))).toEqual(home);
  });

  it('does not go home when the roll is at or above the home chance', () => {
    const home = { x: 300, y: 200 };
    const spot = choosePerch(area, SIZE, { x: 700, y: 600 }, far, home, fixed(HOME_CHANCE));
    expect(spot).toBeDefined();
    expect(spot).not.toEqual(home);
  });

  it('ignores home outside the area, too close, or under the cursor', () => {
    const current = { x: 700, y: 600 };
    const roll = fixed(0);
    const first = { x: PERCH_MARGIN, y: PERCH_MARGIN };
    expect(choosePerch(area, SIZE, current, far, { x: 5000, y: 5000 }, roll)).toEqual(first);
    expect(choosePerch(area, SIZE, current, far, { x: 900, y: 750 }, roll)).toEqual(first);
    expect(choosePerch(area, SIZE, current, far, { x: 300, y: 200 }, roll)).toEqual({
      x: 300,
      y: 200,
    });
    expect(choosePerch(area, SIZE, current, { x: 310, y: 210 }, { x: 300, y: 200 }, roll)).toEqual(
      first,
    );
  });

  it('draws the home roll only when home qualifies', () => {
    const draws: number[] = [];
    const rng = () => {
      draws.push(0.9);
      return 0.9;
    };
    choosePerch(area, SIZE, { x: 700, y: 600 }, far, undefined, rng);
    expect(draws).toHaveLength(1);
    draws.length = 0;
    choosePerch(area, SIZE, { x: 700, y: 600 }, far, { x: 300, y: 200 }, rng);
    expect(draws).toHaveLength(2);
  });
});

describe('nextFlightDelay', () => {
  it('is uniform between 20 and 40 minutes', () => {
    expect(nextFlightDelay(fixed(0))).toBe(MIN_FLIGHT_DELAY_MS);
    expect(nextFlightDelay(fixed(0.5))).toBe(30 * 60_000);
    expect(nextFlightDelay(fixed(0.99999))).toBeLessThan(MAX_FLIGHT_DELAY_MS);
    expect(MIN_FLIGHT_DELAY_MS).toBe(20 * 60_000);
    expect(MAX_FLIGHT_DELAY_MS).toBe(40 * 60_000);
  });
});

describe('flightPath', () => {
  const from = { x: 100, y: 600 };
  const to = { x: 800, y: 600 };

  it('starts at the origin and ends at the target', () => {
    expect(flightPath(from, to, 0)).toEqual(from);
    expect(flightPath(from, to, 1)).toEqual(to);
  });

  it('clamps t outside 0..1', () => {
    expect(flightPath(from, to, -3)).toEqual(from);
    expect(flightPath(from, to, 7)).toEqual(to);
  });

  it('rises above the straight line in the middle', () => {
    const middle = flightPath(from, to, 0.5);
    expect(middle.x).toBeCloseTo(450);
    expect(middle.y).toBeLessThan(600);
  });

  it('moves forward only, and eases in and out', () => {
    let previous = from.x;
    for (let t = 0.05; t <= 1.0001; t += 0.05) {
      const { x } = flightPath(from, to, t);
      expect(x).toBeGreaterThan(previous);
      previous = x;
    }
    const early = flightPath(from, to, 0.1).x - from.x;
    const middle = flightPath(from, to, 0.55).x - flightPath(from, to, 0.45).x;
    expect(early).toBeLessThan(middle);
  });

  it('caps the lift on a long flight and lifts by the ratio on a short one', () => {
    const longTo = { x: 5000, y: 600 };
    expect(600 - flightPath(from, longTo, 0.5).y).toBeCloseTo(MAX_ARC_LIFT_PX / 2);
    const shortTo = { x: 200, y: 600 };
    expect(600 - flightPath(from, shortTo, 0.5).y).toBeCloseTo((100 * ARC_LIFT_RATIO) / 2);
  });

  it('stays put when the target is the origin', () => {
    expect(flightPath(from, from, 0.5)).toEqual(from);
  });
});

describe('flightDuration', () => {
  const from = { x: 0, y: 0 };

  it('is the minimum for no distance and the maximum for a very long one', () => {
    expect(flightDuration(from, from)).toBe(MIN_FLIGHT_MS);
    expect(flightDuration(from, { x: 100_000, y: 0 })).toBe(MAX_FLIGHT_MS);
  });

  it('never gets shorter as the distance grows, and stays in range', () => {
    let previous = 0;
    for (let d = 0; d <= 4000; d += 100) {
      const ms = flightDuration(from, { x: d, y: 0 });
      expect(ms).toBeGreaterThanOrEqual(previous);
      expect(ms).toBeGreaterThanOrEqual(MIN_FLIGHT_MS);
      expect(ms).toBeLessThanOrEqual(MAX_FLIGHT_MS);
      previous = ms;
    }
    expect(flightDuration(from, { x: 500, y: 0 })).toBeGreaterThan(MIN_FLIGHT_MS);
  });
});

describe('flightFrame', () => {
  const from = { x: 100, y: 600 };
  const to = { x: 800, y: 600 };

  it('starts at the origin, not landed', () => {
    expect(flightFrame(from, to, 0, area, SIZE)).toEqual({
      position: from,
      stroke: 'down',
      landed: false,
    });
  });

  it('lands on the target once the flight time has passed, also long after', () => {
    const duration = flightDuration(from, to);
    expect(flightFrame(from, to, duration, area, SIZE)).toEqual({
      position: to,
      stroke: 'glide',
      landed: true,
    });
    expect(flightFrame(from, to, duration * 5, area, SIZE)).toEqual({
      position: to,
      stroke: 'glide',
      landed: true,
    });
  });

  it('gives whole pixels', () => {
    const { position } = flightFrame({ x: 10.4, y: 20.6 }, { x: 333.3, y: 77.7 }, 700, area, SIZE);
    expect(Number.isInteger(position.x)).toBe(true);
    expect(Number.isInteger(position.y)).toBe(true);
  });

  it('keeps the top of the arc inside the area', () => {
    const top = { x: 100, y: 0 };
    const frame = flightFrame(
      top,
      { x: 800, y: 0 },
      flightDuration(top, { x: 800, y: 0 }) / 2,
      area,
      SIZE,
    );
    expect(frame.position.y).toBe(0);
    expect(inside(frame.position)).toBe(true);
  });

  it('is not landed halfway', () => {
    const half = flightDuration(from, to) / 2;
    expect(flightFrame(from, to, half, area, SIZE).landed).toBe(false);
  });

  it('stays inside the area at every moment, also along the edges', () => {
    const edges = [
      [from, to],
      [
        { x: 0, y: 0 },
        { x: 900, y: 700 },
      ],
      [
        { x: 900, y: 700 },
        { x: 0, y: 0 },
      ],
      [
        { x: 450, y: 0 },
        { x: 450, y: 700 },
      ],
    ] as const;
    for (const [start, end] of edges) {
      const duration = flightDuration(start, end);
      for (let t = 0; t <= duration; t += 8) {
        expect(inside(flightFrame(start, end, t, area, SIZE).position)).toBe(true);
      }
    }
  });

  it('bobs and sways around the plain path, never further than the limits', () => {
    const duration = flightDuration(from, to);
    let straying = 0;
    for (let t = 0; t <= duration; t += 8) {
      const plain = flightPath(from, to, t / duration);
      const { position } = flightFrame(from, to, t, area, SIZE);
      straying = Math.max(straying, Math.abs(position.y - plain.y));
      expect(Math.abs(position.x - plain.x)).toBeLessThanOrEqual(1); // the line is horizontal
      expect(Math.abs(position.y - plain.y)).toBeLessThanOrEqual(BOB_PX + SWAY_PX + 1);
    }
    expect(straying).toBeGreaterThan(3); // it does not fly as a straight glide
  });

  it('shows the wing the flight motion asks for', () => {
    const duration = flightDuration(from, to);
    expect(flightFrame(from, to, 50, area, SIZE).stroke).toBe(wingAt(50, duration).stroke);
    expect(flightFrame(from, to, duration - 10, area, SIZE).stroke).toBe('glide');
  });

  it('does not sway when there is nowhere to fly', () => {
    const spot = { x: 300, y: 300 };
    const frame = flightFrame(spot, spot, 400, area, SIZE);
    expect(frame.position.x).toBe(300);
  });
});
