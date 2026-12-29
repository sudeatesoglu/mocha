import { describe, expect, it } from 'vitest';
import {
  createNearRest,
  createStareGate,
  LANDING_STARE_CHANCE,
  LANDING_STARE_DELAY_MS,
  landingStares,
  NEAR_MOVE_PX,
  NEAR_RADIUS_PX,
  NEAR_REST_MS,
  NO_STARE_AFTER_KEY_MS,
  nearCursor,
  nextIdleStareDelay,
  REDUCED_IDLE_GAP_MS,
  STARE_COOLDOWN_MS,
  STARE_HOLD_MAX_MS,
  STARE_HOLD_MIN_MS,
  STARE_HOURLY_CAP,
  STARE_IDLE_MAX_MS,
  STARE_IDLE_MIN_MS,
  type StareContext,
  stareHoldMs,
} from './stare.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

describe('constants', () => {
  it('are the agreed numbers', () => {
    expect(STARE_IDLE_MIN_MS).toBe(15 * MINUTE);
    expect(STARE_IDLE_MAX_MS).toBe(30 * MINUTE);
    expect(LANDING_STARE_CHANCE).toBeCloseTo(1 / 3);
    expect(LANDING_STARE_DELAY_MS).toBe(1_000);
    expect(NEAR_RADIUS_PX).toBe(120);
    expect(NEAR_REST_MS).toBe(2_000);
    expect(STARE_COOLDOWN_MS).toBe(5 * MINUTE);
    expect(STARE_HOURLY_CAP).toBe(4);
    expect(STARE_HOLD_MIN_MS).toBe(1_500);
    expect(STARE_HOLD_MAX_MS).toBe(3_000);
    expect(REDUCED_IDLE_GAP_MS).toBe(HOUR);
    expect(NO_STARE_AFTER_KEY_MS).toBe(10_000);
  });
});

describe('nextIdleStareDelay', () => {
  it('is the shortest wait for a random of 0', () => {
    expect(nextIdleStareDelay(() => 0)).toBe(STARE_IDLE_MIN_MS);
  });

  it('stays below the longest wait for a random of 0.999', () => {
    const delay = nextIdleStareDelay(() => 0.999);

    expect(delay).toBeGreaterThan(STARE_IDLE_MAX_MS - MINUTE);
    expect(delay).toBeLessThan(STARE_IDLE_MAX_MS);
  });
});

describe('landingStares', () => {
  it('stares for a random of 0 and not for 0.999', () => {
    expect(landingStares(() => 0)).toBe(true);
    expect(landingStares(() => 0.999)).toBe(false);
  });

  it('stares just below the chance and not at it', () => {
    expect(landingStares(() => LANDING_STARE_CHANCE - 0.001)).toBe(true);
    expect(landingStares(() => LANDING_STARE_CHANCE)).toBe(false);
  });
});

describe('stareHoldMs', () => {
  it('holds the shortest time for a random of 0', () => {
    expect(stareHoldMs(() => 0)).toBe(STARE_HOLD_MIN_MS);
  });

  it('holds just under the longest time for a random of 0.999', () => {
    const hold = stareHoldMs(() => 0.999);

    expect(hold).toBeGreaterThan(STARE_HOLD_MAX_MS - 10);
    expect(hold).toBeLessThan(STARE_HOLD_MAX_MS);
  });
});

describe('nearCursor', () => {
  const windowSize = { width: 192, height: 192 };
  const near = (cursor: { x: number; y: number }, onMocha = false) =>
    nearCursor({ cursor, windowSize, onMocha });

  it.each([
    [119, true],
    [120, true],
    [121, false],
  ])('to the right of the window by %i px: %s', (distance, expected) => {
    expect(near({ x: 192 + distance, y: 96 })).toBe(expected);
  });

  it.each([
    [119, true],
    [120, true],
    [121, false],
  ])('to the left, above and below by %i px: %s', (distance, expected) => {
    expect(near({ x: -distance, y: 96 })).toBe(expected);
    expect(near({ x: 96, y: -distance })).toBe(expected);
    expect(near({ x: 96, y: 192 + distance })).toBe(expected);
  });

  it('measures a corner by its straight distance, not per axis', () => {
    // 85, 85 is 120.2 px from the corner; 84, 84 is 118.8 px.
    expect(near({ x: 192 + 84, y: 192 + 84 })).toBe(true);
    expect(near({ x: 192 + 85, y: 192 + 85 })).toBe(false);
  });

  it('counts a point inside the window that is not on Mocha as near', () => {
    expect(near({ x: 10, y: 10 })).toBe(true);
  });

  it('is never near while the cursor is on Mocha', () => {
    expect(near({ x: 96, y: 96 }, true)).toBe(false);
  });
});

describe('createNearRest', () => {
  const STILL = { x: 50, y: 50 };

  it('fires again after a move of more than 4 px and a new rest', () => {
    const rest = createNearRest();
    expect(rest.update({ cursor: STILL, near: true, dtMs: NEAR_REST_MS })).toBe(true);

    const moved = { x: STILL.x + NEAR_MOVE_PX + 1, y: STILL.y };
    expect(rest.update({ cursor: moved, near: true, dtMs: 100 })).toBe(false);
    expect(rest.update({ cursor: moved, near: true, dtMs: NEAR_REST_MS - 1 })).toBe(false);
    expect(rest.update({ cursor: moved, near: true, dtMs: 1 })).toBe(true);
  });

  it('does not fire again for a jitter of 4 px or less', () => {
    const rest = createNearRest();
    expect(rest.update({ cursor: STILL, near: true, dtMs: NEAR_REST_MS })).toBe(true);

    const jitter = { x: STILL.x + NEAR_MOVE_PX, y: STILL.y };
    expect(rest.update({ cursor: jitter, near: true, dtMs: NEAR_REST_MS * 5 })).toBe(false);
    expect(rest.update({ cursor: STILL, near: true, dtMs: NEAR_REST_MS * 5 })).toBe(false);
  });

  it('measures the move from where the rest began, so a slow drift is a move', () => {
    const rest = createNearRest();
    rest.update({ cursor: STILL, near: true, dtMs: 1_000 });

    expect(rest.update({ cursor: { x: STILL.x + 3, y: STILL.y }, near: true, dtMs: 600 })).toBe(
      false,
    );
    // 6 px from the start, though only 3 px from the last poll: the rest starts over.
    expect(rest.update({ cursor: { x: STILL.x + 6, y: STILL.y }, near: true, dtMs: 600 })).toBe(
      false,
    );
    expect(
      rest.update({ cursor: { x: STILL.x + 6, y: STILL.y }, near: true, dtMs: NEAR_REST_MS - 1 }),
    ).toBe(false);
  });

  it('fires at exactly the rest time and not a millisecond before', () => {
    const rest = createNearRest();

    expect(rest.update({ cursor: STILL, near: true, dtMs: NEAR_REST_MS - 1 })).toBe(false);
    expect(rest.update({ cursor: STILL, near: true, dtMs: 1 })).toBe(true);
  });

  it('fires from one long step too', () => {
    expect(createNearRest().update({ cursor: STILL, near: true, dtMs: NEAR_REST_MS })).toBe(true);
  });

  it('fires once while the cursor keeps resting', () => {
    const rest = createNearRest();
    rest.update({ cursor: STILL, near: true, dtMs: NEAR_REST_MS });

    expect(rest.update({ cursor: STILL, near: true, dtMs: NEAR_REST_MS })).toBe(false);
  });

  it('starts over when the cursor leaves, and fires again after a new rest', () => {
    const rest = createNearRest();
    rest.update({ cursor: STILL, near: true, dtMs: NEAR_REST_MS - 1 });
    rest.update({ cursor: STILL, near: false, dtMs: 100 });

    expect(rest.update({ cursor: STILL, near: true, dtMs: NEAR_REST_MS - 1 })).toBe(false);
    expect(rest.update({ cursor: STILL, near: true, dtMs: 1 })).toBe(true);

    rest.update({ cursor: STILL, near: false, dtMs: 100 });
    expect(rest.update({ cursor: STILL, near: true, dtMs: NEAR_REST_MS })).toBe(true);
  });

  it('starts over on a click or a key before it fires', () => {
    const rest = createNearRest();
    rest.update({ cursor: STILL, near: true, dtMs: NEAR_REST_MS - 1 });

    rest.disturb();

    expect(rest.update({ cursor: STILL, near: true, dtMs: 1 })).toBe(false);
    expect(rest.update({ cursor: STILL, near: true, dtMs: NEAR_REST_MS - 1 })).toBe(true);
  });

  it('re-arms on a click or a key after it fired, without the cursor leaving', () => {
    const rest = createNearRest();
    rest.update({ cursor: STILL, near: true, dtMs: NEAR_REST_MS });

    rest.disturb();

    expect(rest.update({ cursor: STILL, near: true, dtMs: NEAR_REST_MS })).toBe(true);
  });
});

describe('createStareGate', () => {
  const FREE: StareContext = { quiet: false, reducedMotion: false, msSinceKey: Infinity };

  function gateAt(start = 10 * HOUR) {
    let time = start;
    const gate = createStareGate({ now: () => time });
    return {
      gate,
      advance(ms: number) {
        time += ms;
      },
    };
  }

  it.each(['stare', 'startle'] as const)('allows a first %s', (kind) => {
    expect(gateAt().gate.allow(kind, FREE)).toBe(true);
  });

  it('refuses while Mocha keeps quiet', () => {
    expect(gateAt().gate.allow('stare', { ...FREE, quiet: true })).toBe(false);
  });

  it('refuses within 10 s of a key and allows at exactly 10 s', () => {
    const { gate } = gateAt();

    expect(gate.allow('stare', { ...FREE, msSinceKey: NO_STARE_AFTER_KEY_MS - 1 })).toBe(false);
    expect(gate.allow('stare', { ...FREE, msSinceKey: NO_STARE_AFTER_KEY_MS })).toBe(true);
  });

  it('refuses inside the cooldown and allows at exactly the cooldown', () => {
    const { gate, advance } = gateAt();
    gate.allow('stare', FREE);

    advance(STARE_COOLDOWN_MS - 1);
    expect(gate.allow('startle', FREE)).toBe(false);

    advance(1);
    expect(gate.allow('startle', FREE)).toBe(true);
  });

  it('takes a shorter cooldown when given one, and keeps the hourly cap', () => {
    let time = 10 * HOUR;
    const gate = createStareGate({ now: () => time, cooldownMs: 1_000 });
    expect(gate.allow('stare', FREE)).toBe(true);
    time += 999;
    expect(gate.allow('startle', FREE)).toBe(false);
    time += 1;
    expect(gate.allow('startle', FREE)).toBe(true);
    for (let count = 2; count < STARE_HOURLY_CAP; count += 1) {
      time += 1_000;
      expect(gate.allow('stare', FREE)).toBe(true);
    }
    time += 1_000;
    expect(gate.allow('stare', FREE)).toBe(false);
  });

  it('does not start a cooldown for a refused request', () => {
    const { gate, advance } = gateAt();
    expect(gate.allow('stare', { ...FREE, quiet: true })).toBe(false);
    expect(gate.allow('stare', { ...FREE, msSinceKey: 0 })).toBe(false);

    advance(1);

    expect(gate.allow('stare', FREE)).toBe(true);
  });

  it('does not extend the cooldown for a request refused inside it', () => {
    const { gate, advance } = gateAt();
    gate.allow('stare', FREE);
    advance(STARE_COOLDOWN_MS - 1);
    gate.allow('stare', FREE);

    advance(1);

    expect(gate.allow('stare', FREE)).toBe(true);
  });

  describe('the hourly cap', () => {
    /** Allows the cap's worth of stares, one cooldown apart. */
    function fillHour() {
      const setup = gateAt();
      for (let count = 0; count < STARE_HOURLY_CAP; count++) {
        expect(setup.gate.allow('stare', FREE)).toBe(true);
        setup.advance(STARE_COOLDOWN_MS);
      }
      return setup;
    }

    it('refuses the stare past the cap, inside the hour of the first', () => {
      const { gate } = fillHour(); // now: 20 min after the first

      expect(gate.allow('stare', FREE)).toBe(false);
    });

    it('allows one again when the oldest leaves the sliding hour, exactly at an hour', () => {
      const { gate, advance } = fillHour(); // 20 min after the first
      advance(HOUR - STARE_HOURLY_CAP * STARE_COOLDOWN_MS - 1);
      expect(gate.allow('stare', FREE)).toBe(false);

      advance(1);
      expect(gate.allow('stare', FREE)).toBe(true);
    });

    it('does not count a refused request toward the cap', () => {
      const { gate, advance } = fillHour();
      gate.allow('stare', FREE);
      advance(HOUR);

      expect(gate.allow('stare', FREE)).toBe(true);
    });
  });

  describe('with Reduce motion on', () => {
    const REDUCED: StareContext = { ...FREE, reducedMotion: true };

    it('never allows a startle', () => {
      expect(gateAt().gate.allow('startle', REDUCED)).toBe(false);
    });

    it('does not start a cooldown for a refused startle', () => {
      const { gate } = gateAt();
      gate.allow('startle', REDUCED);

      expect(gate.allow('stare', REDUCED)).toBe(true);
    });

    it('allows a first idle stare', () => {
      expect(gateAt().gate.allow('stare', REDUCED)).toBe(true);
    });

    it('allows the next idle stare only after the reduced gap, exactly', () => {
      const { gate, advance } = gateAt();
      gate.allow('stare', REDUCED);

      advance(REDUCED_IDLE_GAP_MS - 1);
      expect(gate.allow('stare', REDUCED)).toBe(false);

      advance(1);
      expect(gate.allow('stare', REDUCED)).toBe(true);
    });
  });
});
