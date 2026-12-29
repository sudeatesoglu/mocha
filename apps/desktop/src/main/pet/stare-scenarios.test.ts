import {
  LANDING_STARE_DELAY_MS,
  NEAR_MOVE_PX,
  NEAR_REST_MS,
  REDUCED_IDLE_GAP_MS,
  STARE_COOLDOWN_MS,
  STARE_HOLD_MIN_MS,
  STARE_IDLE_MIN_MS,
} from '@mocha/core';
import { describe, expect, it } from 'vitest';
import type { StareChange } from '../../shared/stare-change.ts';
import {
  CURSOR_POLL_MS,
  createStareController,
  STARE_RETRY_MS,
  type StareControllerDeps,
} from './stare-controller.ts';

// Whole sessions with Mocha's stare: the real controller, the real gate and the real near-rest,
// run against a fake clock and a fake cursor. Nothing of the stare rules is replaced. Each test
// is one short story; times are written as "at 12 s" from the moment the controller starts.

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/** The overlay is 200 px square; a cursor 60 px to its left is near Mocha but not on it. */
const WINDOW = 200;
const NEAR = { x: -60, y: 100 };
const FAR = { x: 900, y: 900 };

/** The world around the controller: a clock, a cursor, flags the test flips, and what was sent. */
function world(options: Pick<StareControllerDeps, 'idleDelayMs' | 'cooldownMs'> = {}) {
  let now = 10 * HOUR;
  const start = now;
  let nextId = 1;
  const timers = new Map<number, { at: number; every?: number; callback: () => void }>();
  const sent: { at: number; change: StareChange }[] = [];
  const state = {
    quiet: false,
    reducedMotion: false,
    flying: false,
    msSinceKey: Number.POSITIVE_INFINITY,
    random: 0,
    cursor: FAR as { x: number; y: number },
  };

  const controller = createStareController({
    quiet: () => state.quiet,
    reducedMotion: () => state.reducedMotion,
    flying: () => state.flying,
    msSinceKey: () => state.msSinceKey,
    now: () => now,
    random: () => state.random,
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
    cursor: () => state.cursor,
    windowSize: () => ({ width: WINDOW, height: WINDOW }),
    onMocha: () => false,
    send: (change) => sent.push({ at: now - start, change }),
    ...options,
  });

  /** Runs the clock forward to `ms` after the start, firing every timer on the way, in order. */
  function runTo(ms: number): void {
    const until = start + ms;
    for (;;) {
      let next: { id: number; at: number } | undefined;
      for (const [id, timer] of timers) {
        if (timer.at <= until && (!next || timer.at < next.at)) next = { id, at: timer.at };
      }
      const timer = next && timers.get(next.id);
      if (!next || !timer) break;
      now = timer.at;
      if (timer.every === undefined) timers.delete(next.id);
      else timer.at += timer.every;
      timer.callback();
    }
    now = until;
  }

  return {
    controller,
    state,
    runTo,
    /** The times, in ms after the start, at which Mocha began to look, by kind. */
    looks: (kind?: 'stare' | 'startle') =>
      sent
        .filter(({ change }) => change.kind !== 'end' && (!kind || change.kind === kind))
        .map(({ at }) => at),
    /** Everything sent, as `kind@ms`. */
    log: () => sent.map(({ at, change }) => `${change.kind}@${at}`),
    sent,
  };
}

/** The cursor comes near Mocha and stays put, so a startle follows after `NEAR_REST_MS`. */
const near = (state: { cursor: { x: number; y: number } }) => {
  state.cursor = NEAR;
};

describe('the idle stare', () => {
  it('comes after the idle wait, and again after another', () => {
    const { controller, runTo, looks } = world();
    controller.start();

    runTo(STARE_IDLE_MIN_MS - 1);
    expect(looks()).toEqual([]);
    runTo(2 * STARE_IDLE_MIN_MS);

    expect(looks('stare')).toEqual([STARE_IDLE_MIN_MS, 2 * STARE_IDLE_MIN_MS]);
  });

  it('comes a second after the cooldown when a startle came just before it (development)', () => {
    const { controller, state, runTo, looks } = world({
      idleDelayMs: 90 * SECOND,
      cooldownMs: 90 * SECOND,
    });
    controller.start();
    near(state);

    runTo(NEAR_REST_MS);
    expect(looks('startle')).toEqual([NEAR_REST_MS]);
    // The idle timer is due at 90 s, while the cooldown runs until 92 s: it is turned away and
    // looks again one second after the cooldown ends.
    runTo(92 * SECOND + 999);
    expect(looks('stare')).toEqual([]);
    runTo(93 * SECOND);

    expect(looks('stare')).toEqual([93 * SECOND]);
  });
});

describe('the startle', () => {
  it('fires after a 2 s rest near Mocha, not a moment before', () => {
    const { controller, state, runTo, looks } = world();
    controller.start();
    runTo(10 * SECOND);

    near(state);
    // The first look at the cursor in its new place only marks where the rest begins (10.1 s).
    runTo(12 * SECOND);
    expect(looks()).toEqual([]);
    runTo(12 * SECOND + CURSOR_POLL_MS);

    expect(looks('startle')).toEqual([12 * SECOND + CURSOR_POLL_MS]);
  });

  it('does not come again for a jitter of 4 px or less, however long the rest', () => {
    const { controller, state, runTo, looks } = world();
    controller.start();
    near(state);
    runTo(NEAR_REST_MS);
    expect(looks('startle')).toHaveLength(1);

    // Six minutes, past the cooldown, of a hand that will not keep still but never strays far.
    const wobble = [NEAR_MOVE_PX, -3, 0, 2, -NEAR_MOVE_PX];
    for (let second = 3; second <= 6 * 60; second += 1) {
      state.cursor = { x: NEAR.x + (wobble[second % wobble.length] ?? 0), y: NEAR.y };
      runTo(second * SECOND);
    }

    expect(looks('startle')).toHaveLength(1);
  });

  it('comes again after a move of more than 4 px and a new rest, once the cooldown has passed', () => {
    const { controller, state, runTo, looks } = world();
    controller.start();
    near(state);
    runTo(NEAR_REST_MS);

    runTo(STARE_COOLDOWN_MS);
    state.cursor = { x: NEAR.x + NEAR_MOVE_PX + 1, y: NEAR.y };
    runTo(STARE_COOLDOWN_MS + NEAR_REST_MS + CURSOR_POLL_MS);

    expect(looks('startle')).toEqual([
      NEAR_REST_MS,
      STARE_COOLDOWN_MS + NEAR_REST_MS + CURSOR_POLL_MS,
    ]);
  });

  it('is turned away when the new rest comes inside the cooldown, and is not queued', () => {
    const { controller, state, runTo, looks } = world();
    controller.start();
    near(state);
    runTo(NEAR_REST_MS);

    state.cursor = { x: NEAR.x + 20, y: NEAR.y };
    runTo(MINUTE);

    expect(looks('startle')).toEqual([NEAR_REST_MS]);
  });
});

describe('the hourly cap', () => {
  it('blocks the fifth look inside an hour, and lets it through when the first has aged out', () => {
    // A look a minute (development timing): four fit in the hour, the fifth waits for the first to leave.
    const { controller, runTo, looks } = world({ idleDelayMs: MINUTE, cooldownMs: MINUTE });
    controller.start();

    runTo(HOUR + MINUTE);

    const times = looks('stare');
    expect(times.slice(0, 4)).toEqual([MINUTE, 2 * MINUTE, 3 * MINUTE, 4 * MINUTE]);
    expect(times).toHaveLength(5);
    expect(times[4]).toBe(MINUTE + HOUR);
  });
});

describe('what keeps Mocha from looking', () => {
  it('a key just pressed turns an idle stare away; it looks again a minute later', () => {
    const { controller, state, runTo, looks } = world();
    controller.start();
    runTo(STARE_IDLE_MIN_MS - SECOND);

    state.msSinceKey = 5 * SECOND;
    runTo(STARE_IDLE_MIN_MS);
    expect(looks()).toEqual([]);
    state.msSinceKey = Number.POSITIVE_INFINITY;
    runTo(STARE_IDLE_MIN_MS + STARE_RETRY_MS);

    expect(looks('stare')).toEqual([STARE_IDLE_MIN_MS + STARE_RETRY_MS]);
  });

  it('keeping quiet turns a startle away for good: a new rest is needed', () => {
    const { controller, state, runTo, looks } = world();
    controller.start();
    state.quiet = true;
    near(state);
    runTo(10 * SECOND);
    expect(looks()).toEqual([]);

    state.quiet = false;
    runTo(30 * SECOND);
    expect(looks()).toEqual([]);
    state.cursor = { x: NEAR.x + 10, y: NEAR.y };
    runTo(34 * SECOND);

    expect(looks('startle')).toHaveLength(1);
  });

  it('Reduce motion refuses every startle, and lets an idle stare in as an instant change', () => {
    const { controller, state, runTo, sent, looks } = world();
    state.reducedMotion = true;
    controller.start();
    near(state);
    runTo(10 * SECOND);
    expect(looks('startle')).toEqual([]);

    runTo(STARE_IDLE_MIN_MS);

    expect(sent[0]?.change).toEqual({ kind: 'stare', instant: true });
  });

  it('Reduce motion spaces idle stares an hour apart', () => {
    const { controller, state, runTo, looks } = world();
    state.reducedMotion = true;
    controller.start();

    runTo(STARE_IDLE_MIN_MS + REDUCED_IDLE_GAP_MS + MINUTE);

    expect(looks('stare')).toEqual([STARE_IDLE_MIN_MS, STARE_IDLE_MIN_MS + REDUCED_IDLE_GAP_MS]);
  });

  it('a flight turns an idle stare away until it has landed', () => {
    const { controller, state, runTo, looks } = world();
    controller.start();
    state.flying = true;
    runTo(STARE_IDLE_MIN_MS + 3 * STARE_RETRY_MS);
    expect(looks()).toEqual([]);

    state.flying = false;
    runTo(STARE_IDLE_MIN_MS + 4 * STARE_RETRY_MS);

    expect(looks('stare')).toEqual([STARE_IDLE_MIN_MS + 4 * STARE_RETRY_MS]);
  });
});

describe('hovering', () => {
  it('ends a stare at once, and the hold that was running sends nothing more', () => {
    const { controller, runTo, log } = world();
    controller.start();
    runTo(STARE_IDLE_MIN_MS);
    expect(controller.showing).toBe(true);

    runTo(STARE_IDLE_MIN_MS + 500);
    controller.end();
    runTo(STARE_IDLE_MIN_MS + STARE_HOLD_MIN_MS + SECOND);

    expect(log()).toEqual([`stare@${STARE_IDLE_MIN_MS}`, `end@${STARE_IDLE_MIN_MS + 500}`]);
    expect(controller.showing).toBe(false);
  });
});

describe('landing', () => {
  it('looks a second after landing when the dice say so', () => {
    const { controller, state, runTo, looks } = world();
    controller.start();
    runTo(MINUTE);

    state.random = 0.2; // under one in three
    controller.onLand();
    runTo(MINUTE + LANDING_STARE_DELAY_MS - 1);
    expect(looks()).toEqual([]);
    runTo(MINUTE + LANDING_STARE_DELAY_MS);

    expect(looks('stare')).toEqual([MINUTE + LANDING_STARE_DELAY_MS]);
  });

  it('does not look when the dice say no', () => {
    const { controller, state, runTo, looks } = world();
    controller.start();
    runTo(MINUTE);

    state.random = 0.5;
    controller.onLand();
    runTo(2 * MINUTE);

    expect(looks()).toEqual([]);
  });

  it('is turned away when Mocha has been told to keep quiet in the meantime', () => {
    const { controller, state, runTo, looks } = world();
    controller.start();
    state.random = 0.2;
    controller.onLand();

    state.quiet = true;
    runTo(5 * SECOND);

    expect(looks()).toEqual([]);
  });

  it('spends the cooldown: a startle right after a landing look is turned away', () => {
    const { controller, state, runTo, looks } = world();
    controller.start();
    state.random = 0.2;
    controller.onLand();
    runTo(LANDING_STARE_DELAY_MS);
    near(state);

    runTo(LANDING_STARE_DELAY_MS + 10 * SECOND);

    expect(looks('stare')).toEqual([LANDING_STARE_DELAY_MS]);
    expect(looks('startle')).toEqual([]);
  });
});
