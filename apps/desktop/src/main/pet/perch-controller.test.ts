import {
  flightDuration,
  MAX_FLIGHT_DELAY_MS,
  MAX_FLIGHT_MS,
  MIN_FLIGHT_DELAY_MS,
} from '@mocha/core';
import { describe, expect, it, vi } from 'vitest';
import {
  applyPerchChoice,
  createPerchController,
  dragWhenGrounded,
  FLIGHT_FRAME_MS,
  LANDING_MS,
  PERCH_AWAY_IDLE_MS,
  PERCH_RETRY_MS,
  type PerchControllerDeps,
  TAKEOFF_MS,
  userAway,
} from './perch-controller.ts';

const SIZE = 100;

/** A fake clock that runs timers and intervals in order, so a test can "wait". */
function setup(overrides: Partial<PerchControllerDeps> = {}) {
  let now = 0;
  let nextId = 1;
  const timers = new Map<number, { at: number; every?: number; callback: () => void }>();
  const log: string[] = [];
  const sent: string[] = [];
  const flights: { phase: string; dx: number; stroke?: string }[] = [];
  const positions: { x: number; y: number }[] = [];
  const settled: { x: number; y: number }[] = [];
  let position = { x: 450, y: 350 };
  const state = { enabled: true, quiet: false, size: SIZE };

  const deps: PerchControllerDeps = {
    enabled: () => state.enabled,
    quiet: () => state.quiet,
    now: () => now,
    random: () => 0,
    after: (ms, callback) => {
      const id = nextId++;
      timers.set(id, { at: now + ms, callback });
      return () => timers.delete(id);
    },
    every: (ms, callback) => {
      const id = nextId++;
      timers.set(id, { at: now + ms, every: ms, callback });
      return () => timers.delete(id);
    },
    size: () => state.size,
    workArea: () => ({ x: 0, y: 0, width: 1000, height: 800 }),
    getPosition: () => position,
    setPosition: (next) => {
      position = next;
      positions.push(next);
    },
    cursor: () => ({ x: -9999, y: -9999 }),
    home: () => undefined,
    ignoreMouse: () => sent.push('mouse-ignored'),
    send: (flight) => {
      // `sent` lists the stages; the wing strokes in between are in `flights`.
      if (!flight.stroke) sent.push(flight.phase);
      flights.push(flight);
    },
    settle: (next) => settled.push(next),
    ...overrides,
  };

  /** Moves the clock forward, firing what is due on the way. */
  function advance(ms: number): void {
    const end = now + ms;
    for (;;) {
      const due = [...timers.entries()]
        .filter(([, timer]) => timer.at <= end)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      const [id, timer] = due;
      now = timer.at;
      if (timer.every) timer.at += timer.every;
      else timers.delete(id);
      timer.callback();
    }
    now = end;
  }
  return {
    deps,
    advance,
    sent,
    flights,
    positions,
    settled,
    state,
    log,
    timers,
    at: () => position,
  };
}

const FIRST_DELAY = MIN_FLIGHT_DELAY_MS; // random() = 0

describe('userAway', () => {
  it('is true from two minutes without input', () => {
    expect(PERCH_AWAY_IDLE_MS).toBe(2 * 60_000);
    expect(userAway(PERCH_AWAY_IDLE_MS - 1)).toBe(false);
    expect(userAway(PERCH_AWAY_IDLE_MS)).toBe(true);
    expect(userAway(Number.POSITIVE_INFINITY)).toBe(true);
  });
});

describe('createPerchController', () => {
  it('schedules nothing while flights are off', () => {
    const t = setup();
    t.state.enabled = false;
    const controller = createPerchController(t.deps);
    controller.refresh();
    t.advance(FIRST_DELAY * 2);
    expect(t.sent).toEqual([]);
  });

  it('waits the stay, then takes off, flies, lands, ends and settles', () => {
    const t = setup();
    const controller = createPerchController(t.deps);
    controller.refresh();
    t.advance(FIRST_DELAY - 1);
    expect(t.sent).toEqual([]);

    t.advance(1);
    expect(t.sent).toEqual(['mouse-ignored', 'takeoff']);
    expect(controller.flying).toBe(true);

    t.advance(TAKEOFF_MS);
    expect(t.sent).toEqual(['mouse-ignored', 'takeoff', 'fly']);

    for (let step = 0; step < MAX_FLIGHT_MS / FLIGHT_FRAME_MS && !t.sent.includes('land'); step++) {
      t.advance(FLIGHT_FRAME_MS);
    }
    expect(t.sent).toEqual(['mouse-ignored', 'takeoff', 'fly', 'land']);
    const landed = t.positions.at(-1);
    expect(landed).toEqual({ x: 16, y: 16 }); // random() = 0 picks the first perch

    t.advance(LANDING_MS);
    expect(t.sent).toEqual(['mouse-ignored', 'takeoff', 'fly', 'land', 'end']);
    expect(t.settled).toEqual([landed]);
    expect(controller.flying).toBe(false);
  });

  it('tells main once the flight is over, after the end, and not a moment before', () => {
    const t = setup();
    const landed = vi.fn(() => t.sent.at(-1));
    const controller = createPerchController({ ...t.deps, onLand: landed });
    controller.refresh();
    t.advance(FIRST_DELAY + TAKEOFF_MS);
    for (let step = 0; step < MAX_FLIGHT_MS / FLIGHT_FRAME_MS && !t.sent.includes('land'); step++) {
      t.advance(FLIGHT_FRAME_MS);
    }
    expect(landed).not.toHaveBeenCalled(); // landing is not over yet

    t.advance(LANDING_MS);

    expect(landed).toHaveBeenCalledOnce();
    expect(landed).toHaveReturnedWith('end'); // the overlay had its end first
    expect(t.settled).toHaveLength(1); // and the window was settled
  });

  it('also tells main when a flight is cut short and lands where it is', () => {
    const t = setup();
    const landed = vi.fn();
    const controller = createPerchController({ ...t.deps, onLand: landed });
    controller.refresh();
    t.advance(FIRST_DELAY + TAKEOFF_MS + 500);

    controller.interrupt();

    expect(landed).toHaveBeenCalledOnce();
  });

  it('tells every stage of a flight to the left that it goes left', () => {
    const t = setup(); // from x 450 to the first perch at x 16
    const controller = createPerchController(t.deps);
    controller.refresh();
    t.advance(FIRST_DELAY + TAKEOFF_MS + MAX_FLIGHT_MS + FLIGHT_FRAME_MS + LANDING_MS);

    const stages = t.flights.filter((flight) => !flight.stroke);
    expect(stages.map((flight) => flight.phase)).toEqual(['takeoff', 'fly', 'land', 'end']);
    // The wing strokes of the flight carry the same move.
    expect(t.flights.every((flight) => flight.dx === -434)).toBe(true);
  });

  it('tells every stage of a flight to the right that it goes right', () => {
    // From the left edge, with a perch picked far to the right of it.
    const t = setup({ getPosition: () => ({ x: 16, y: 600 }), random: () => 0.9 });
    const controller = createPerchController(t.deps);
    controller.refresh();
    t.advance(MAX_FLIGHT_DELAY_MS + TAKEOFF_MS + MAX_FLIGHT_MS + FLIGHT_FRAME_MS + LANDING_MS);

    const { dx } = t.flights[0] ?? { dx: 0 };
    expect(dx).toBeGreaterThan(0);
    expect(t.flights.length).toBeGreaterThanOrEqual(4);
    expect(new Set(t.flights.map((flight) => flight.dx))).toEqual(new Set([dx]));
  });

  it('sends the wing stroke only when it changes, from the same clock as the path', () => {
    const t = setup();
    const controller = createPerchController(t.deps);
    controller.refresh();
    t.advance(FIRST_DELAY + TAKEOFF_MS + MAX_FLIGHT_MS + FLIGHT_FRAME_MS + LANDING_MS);

    const strokes = t.flights.filter((flight) => flight.stroke);
    expect(strokes.length).toBeGreaterThan(4);
    expect(strokes[0]?.stroke).toBe('up'); // flapping starts at take-off, wing up first
    expect(strokes.every((flight) => flight.phase === 'fly')).toBe(true);
    // Never the same stroke twice in a row.
    strokes.forEach((flight, index) => {
      if (index > 0) expect(flight.stroke).not.toBe(strokes[index - 1]?.stroke);
    });
    // Strokes come between the stages 'fly' and 'land', never after.
    const order = t.flights.map((flight) => (flight.stroke ? 'stroke' : flight.phase));
    expect(order.indexOf('land')).toBeGreaterThan(order.lastIndexOf('stroke'));
    expect(order.indexOf('fly')).toBeLessThan(order.indexOf('stroke'));
    expect(strokes.at(-1)?.stroke).toBe('level'); // the flare ends level, into the landing
  });

  it('is no longer flying when it sends the end, so the overlay may be asked to take the mouse', () => {
    // Main drops the page's mouse requests while flying; the page asks right after 'end'.
    let flyingAtEnd: boolean | undefined;
    let controller: ReturnType<typeof createPerchController> | undefined;
    const t = setup({
      send: (flight) => {
        if (flight.phase === 'end') flyingAtEnd = controller?.flying;
      },
    });
    controller = createPerchController(t.deps);
    controller.refresh();
    t.advance(FIRST_DELAY + TAKEOFF_MS + MAX_FLIGHT_MS + FLIGHT_FRAME_MS + LANDING_MS);
    expect(flyingAtEnd).toBe(false);
  });

  it('plans the next flight after landing', () => {
    const t = setup();
    const controller = createPerchController(t.deps);
    controller.refresh();
    t.advance(FIRST_DELAY + TAKEOFF_MS + MAX_FLIGHT_MS + FLIGHT_FRAME_MS + LANDING_MS);
    expect(t.sent.filter((phase) => phase === 'takeoff')).toHaveLength(1);
    t.advance(FIRST_DELAY + 1);
    expect(t.sent.filter((phase) => phase === 'takeoff')).toHaveLength(2);
  });

  it('moves only to whole pixels inside the work area', () => {
    const t = setup();
    createPerchController(t.deps).refresh();
    t.advance(FIRST_DELAY + TAKEOFF_MS + MAX_FLIGHT_MS + FLIGHT_FRAME_MS);
    expect(t.positions.length).toBeGreaterThan(5);
    for (const { x, y } of t.positions) {
      expect(Number.isInteger(x) && Number.isInteger(y)).toBe(true);
      expect(x >= 0 && y >= 0 && x + SIZE <= 1000 && y + SIZE <= 800).toBe(true);
    }
  });

  it('reads the size again for each flight, so a new look is respected', () => {
    const t = setup();
    t.state.size = 300;
    createPerchController(t.deps).refresh();
    t.advance(FIRST_DELAY + TAKEOFF_MS + MAX_FLIGHT_MS + FLIGHT_FRAME_MS);
    expect(t.positions.length).toBeGreaterThan(5);
    for (const { x, y } of t.positions) {
      expect(x >= 0 && y >= 0 && x + 300 <= 1000 && y + 300 <= 800).toBe(true);
    }
  });

  it('keeps quiet: looks again after a minute, and flies once it may', () => {
    const t = setup();
    t.state.quiet = true;
    createPerchController(t.deps).refresh();
    t.advance(FIRST_DELAY);
    expect(t.sent).toEqual([]);
    t.advance(PERCH_RETRY_MS * 3);
    expect(t.sent).toEqual([]);
    t.state.quiet = false;
    t.advance(PERCH_RETRY_MS);
    expect(t.sent).toEqual(['mouse-ignored', 'takeoff']);
  });

  it('does not fly if flights were turned off while it waited', () => {
    const t = setup();
    createPerchController(t.deps).refresh();
    t.state.enabled = false;
    t.advance(FIRST_DELAY);
    expect(t.sent).toEqual([]);
    t.advance(PERCH_RETRY_MS * 2);
    expect(t.sent).toEqual([]);
  });

  it('plans again when no perch qualifies', () => {
    const t = setup({
      workArea: () => ({ x: 0, y: 0, width: 100, height: 100 }),
      getPosition: () => ({ x: 0, y: 0 }),
    });
    createPerchController(t.deps).refresh();
    t.advance(FIRST_DELAY * 3);
    expect(t.sent).toEqual([]);
    expect(t.timers.size).toBe(1);
  });

  it('goes home when home is a good perch and the roll says so', () => {
    const t = setup({ random: () => 0.1, delayMs: 1_000, home: () => ({ x: 300, y: 200 }) });
    createPerchController(t.deps).refresh();
    // Exactly one flight: it lands, and the next one is a second away.
    t.advance(
      1_000 + TAKEOFF_MS + flightDuration({ x: 450, y: 350 }, { x: 300, y: 200 }) + FLIGHT_FRAME_MS,
    );
    expect(t.positions.at(-1)).toEqual({ x: 300, y: 200 });
  });

  it('lands at once where it is when interrupted in the air', () => {
    const t = setup();
    const controller = createPerchController(t.deps);
    controller.refresh();
    t.advance(FIRST_DELAY + TAKEOFF_MS + 500);
    expect(controller.flying).toBe(true);
    const here = t.at();
    controller.interrupt();
    expect(controller.flying).toBe(false);
    expect(t.sent.at(-1)).toBe('end');
    expect(t.settled).toEqual([here]);
    const count = t.positions.length;
    t.advance(MAX_FLIGHT_MS);
    expect(t.positions.length).toBe(count); // no more frames
  });

  it('lands at once when interrupted during take-off or landing', () => {
    for (const wait of [100, TAKEOFF_MS + MAX_FLIGHT_MS + FLIGHT_FRAME_MS + 100]) {
      const t = setup();
      const controller = createPerchController(t.deps);
      controller.refresh();
      t.advance(FIRST_DELAY + wait);
      controller.interrupt();
      expect(t.sent.at(-1)).toBe('end');
      expect(t.settled).toHaveLength(1);
      t.advance(LANDING_MS * 3);
      expect(t.sent.filter((phase) => phase === 'end')).toHaveLength(1);
    }
  });

  it('ignores an interrupt on the ground', () => {
    const t = setup();
    const controller = createPerchController(t.deps);
    controller.refresh();
    controller.interrupt();
    expect(t.sent).toEqual([]);
    expect(t.settled).toEqual([]);
  });

  it('does not plan a second flight while one is under way', () => {
    const t = setup();
    const controller = createPerchController(t.deps);
    controller.refresh();
    t.advance(FIRST_DELAY + 100);
    controller.refresh();
    expect(t.timers.size).toBe(1); // only the take-off timer
  });

  it('stop cancels the waiting and a flight without moving the window', () => {
    const t = setup();
    const controller = createPerchController(t.deps);
    controller.refresh();
    t.advance(FIRST_DELAY + TAKEOFF_MS + 300);
    controller.stop();
    expect(controller.flying).toBe(false);
    expect(t.timers.size).toBe(0);
    const count = t.positions.length;
    t.advance(MAX_FLIGHT_MS * 2);
    expect(t.positions.length).toBe(count);
  });

  it('uses a fixed delay when one is given (development)', () => {
    const t = setup({ delayMs: 5_000 });
    createPerchController(t.deps).refresh();
    t.advance(4_999);
    expect(t.sent).toEqual([]);
    t.advance(1);
    expect(t.sent).toEqual(['mouse-ignored', 'takeoff']);
  });

  it('retries sooner than a minute when the development delay is shorter', () => {
    const t = setup({ delayMs: 5_000 });
    t.state.quiet = true;
    createPerchController(t.deps).refresh();
    t.advance(5_000);
    t.state.quiet = false;
    t.advance(5_000);
    expect(t.sent).toEqual(['mouse-ignored', 'takeoff']);
  });
});

describe('applyPerchChoice', () => {
  it('starts the wait when turned on, with no restart', () => {
    const t = setup();
    t.state.enabled = false;
    const perch = createPerchController(t.deps);
    perch.refresh();
    t.advance(FIRST_DELAY * 2);
    expect(t.sent).toEqual([]);

    t.state.enabled = true;
    applyPerchChoice(perch, true);
    t.advance(FIRST_DELAY);

    expect(t.sent[0]).toBe('mouse-ignored');
  });

  it('stops the waiting when turned off', () => {
    const t = setup();
    const perch = createPerchController(t.deps);
    perch.refresh();
    t.advance(FIRST_DELAY - 1);

    t.state.enabled = false;
    applyPerchChoice(perch, false);
    t.advance(FIRST_DELAY * 3);

    expect(t.sent).toEqual([]);
    expect(t.timers.size).toBe(0);
  });

  it('lands a flight in the air where it is and plans no more when turned off', () => {
    const t = setup();
    const perch = createPerchController(t.deps);
    perch.refresh();
    t.advance(FIRST_DELAY + TAKEOFF_MS + 100);
    expect(perch.flying).toBe(true);

    t.state.enabled = false;
    applyPerchChoice(perch, false);

    expect(perch.flying).toBe(false);
    expect(t.sent.at(-1)).toBe('end');
    expect(t.settled).toHaveLength(1);
    t.advance(FIRST_DELAY * 3);
    expect(t.timers.size).toBe(0);
    expect(t.sent.filter((phase) => phase === 'takeoff')).toHaveLength(1);
  });
});

describe('dragWhenGrounded', () => {
  it('starts a drag on the ground and ignores it in the air, and still ends one', () => {
    const calls: string[] = [];
    const dragger = {
      start: () => calls.push('start'),
      end: () => calls.push('end'),
      dragging: false,
    };
    let flying = false;
    const gated = dragWhenGrounded(dragger, () => flying);

    gated.start();
    flying = true;
    gated.start();
    gated.end();

    expect(calls).toEqual(['start', 'end']);
  });
});
