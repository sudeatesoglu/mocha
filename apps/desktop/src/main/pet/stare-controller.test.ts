import {
  LANDING_STARE_DELAY_MS,
  NEAR_MOVE_PX,
  NEAR_REST_MS,
  NO_STARE_AFTER_KEY_MS,
  nextIdleStareDelay,
  STARE_COOLDOWN_MS,
  STARE_HOLD_MAX_MS,
  STARE_HOLD_MIN_MS,
  STARE_HOURLY_CAP,
  STARE_IDLE_MAX_MS,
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

const MINUTE = 60_000;

/** A fake clock that runs timers and intervals in order, so a test can "wait". */
function setup(overrides: Partial<StareControllerDeps> = {}) {
  let now = 1_000_000;
  let nextId = 1;
  const timers = new Map<number, { at: number; every?: number; callback: () => void }>();
  const sent: StareChange[] = [];
  const state = {
    quiet: false,
    reducedMotion: false,
    flying: false,
    msSinceKey: Number.POSITIVE_INFINITY,
    random: 0,
    cursor: { x: 900, y: 900 },
    onMocha: false,
    windowSize: { width: 200, height: 200 },
  };

  const deps: StareControllerDeps = {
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
    windowSize: () => state.windowSize,
    onMocha: () => state.onMocha,
    send: (change) => sent.push(change),
    ...overrides,
  };

  /** Moves the clock forward, running every timer that falls due, in order. */
  function advance(ms: number): void {
    const until = now + ms;
    for (;;) {
      let nextTimer: { id: number; at: number } | undefined;
      for (const [id, timer] of timers) {
        if (timer.at <= until && (!nextTimer || timer.at < nextTimer.at)) {
          nextTimer = { id, at: timer.at };
        }
      }
      if (!nextTimer) break;
      const timer = timers.get(nextTimer.id);
      if (!timer) break;
      now = timer.at;
      if (timer.every === undefined) timers.delete(nextTimer.id);
      else timer.at += timer.every;
      timer.callback();
    }
    now = until;
  }

  return { controller: createStareController(deps), state, sent, advance, timers };
}

const kinds = (sent: StareChange[]) => sent.map(({ kind }) => kind);

describe('the idle stare', () => {
  it('turns to look after the shortest idle wait when the random number is 0', () => {
    const { controller, sent, advance } = setup();
    controller.start();

    advance(STARE_IDLE_MIN_MS - 1);
    expect(sent).toEqual([]);
    advance(1);

    expect(sent).toEqual([{ kind: 'stare' }]);
    expect(controller.showing).toBe(true);
  });

  it('waits longer when the random number is high', () => {
    const { controller, state, sent, advance } = setup();
    state.random = 0.999;
    controller.start();

    advance(STARE_IDLE_MIN_MS + 1);
    expect(sent).toEqual([]);
    advance(STARE_IDLE_MAX_MS);
    expect(kinds(sent)[0]).toBe('stare');
  });

  it('ends the stare after the hold, which is 1.5 to 3 s', () => {
    const { controller, sent, advance } = setup();
    controller.start();
    advance(STARE_IDLE_MIN_MS);

    advance(STARE_HOLD_MIN_MS - 1);
    expect(kinds(sent)).toEqual(['stare']);
    advance(1);

    expect(kinds(sent)).toEqual(['stare', 'end']);
    expect(controller.showing).toBe(false);
  });

  it('holds up to 3 s at most', () => {
    const { controller, state, sent, advance } = setup();
    state.random = 0.999;
    controller.start();
    advance(nextIdleStareDelay(() => 0.999));
    expect(kinds(sent)).toEqual(['stare']);

    advance(STARE_HOLD_MAX_MS - 10);
    expect(kinds(sent)).toEqual(['stare']);
    advance(10);

    expect(kinds(sent)).toEqual(['stare', 'end']);
  });

  it('tries again a minute later while Mocha must keep quiet', () => {
    const { controller, state, sent, advance } = setup();
    state.quiet = true;
    controller.start();
    advance(STARE_IDLE_MIN_MS);
    expect(sent).toEqual([]);

    state.quiet = false;
    advance(STARE_RETRY_MS - 1);
    expect(sent).toEqual([]);
    advance(1);

    expect(kinds(sent)).toEqual(['stare']);
  });

  it('does not stare within 10 s of a key press, and tries again later', () => {
    const { controller, state, sent, advance } = setup();
    state.msSinceKey = NO_STARE_AFTER_KEY_MS - 1;
    controller.start();
    advance(STARE_IDLE_MIN_MS);
    expect(sent).toEqual([]);

    state.msSinceKey = NO_STARE_AFTER_KEY_MS;
    advance(STARE_RETRY_MS);
    expect(kinds(sent)).toEqual(['stare']);
  });

  it('does not stare while flying', () => {
    const { controller, state, sent, advance } = setup();
    state.flying = true;
    controller.start();
    advance(STARE_IDLE_MIN_MS + STARE_RETRY_MS);
    expect(sent).toEqual([]);

    state.flying = false;
    advance(STARE_RETRY_MS);
    expect(kinds(sent)).toEqual(['stare']);
  });

  it('does not start a second stare while one is showing', () => {
    const { controller, state, sent, advance } = setup();
    state.random = 0.999;
    controller.start();
    advance(STARE_IDLE_MAX_MS);
    expect(kinds(sent)).toEqual(['stare']);

    // A landing stare is asked for while the first one is still on show.
    controller.onLand();
    advance(LANDING_STARE_DELAY_MS);

    expect(kinds(sent)).toEqual(['stare']);
  });

  it('keeps the cooldown and the cap of the core gate: 4 an hour at most', () => {
    const { controller, sent, advance } = setup();
    controller.start();

    // Stares come about every 15 min here (random 0), so an hour holds 4 of them.
    advance(STARE_IDLE_MIN_MS * 4 + 5_000);

    expect(kinds(sent).filter((kind) => kind === 'stare')).toHaveLength(STARE_HOURLY_CAP);
  });

  it('refuses a stare inside the cooldown', () => {
    const { controller, sent, advance } = setup();
    controller.start();
    advance(STARE_IDLE_MIN_MS);
    controller.end();
    expect(kinds(sent)).toEqual(['stare', 'end']);

    controller.onLand();
    // random 0 always lands a stare, but the cooldown is 5 min.
    advance(LANDING_STARE_DELAY_MS);

    expect(kinds(sent)).toEqual(['stare', 'end']);
  });
});

describe('the stare after landing', () => {
  it('turns to look one second after landing, when the chance says so', () => {
    const { controller, sent, advance } = setup();

    controller.onLand();
    advance(LANDING_STARE_DELAY_MS - 1);
    expect(sent).toEqual([]);
    advance(1);

    expect(sent).toEqual([{ kind: 'stare' }]);
  });

  it('does nothing when the chance says no', () => {
    const { controller, state, sent, advance, timers } = setup();
    state.random = 0.5;

    controller.onLand();
    advance(LANDING_STARE_DELAY_MS * 2);

    expect(sent).toEqual([]);
    expect(timers.size).toBe(0);
  });

  it('checks again when the second is up: quiet by then means no stare', () => {
    const { controller, state, sent, advance } = setup();

    controller.onLand();
    state.quiet = true;
    advance(LANDING_STARE_DELAY_MS);

    expect(sent).toEqual([]);
  });

  it('does not stare if Mocha is flying again when the second is up', () => {
    const { controller, state, sent, advance } = setup();

    controller.onLand();
    state.flying = true;
    advance(LANDING_STARE_DELAY_MS);

    expect(sent).toEqual([]);
  });

  it('replaces a landing look that is still waiting', () => {
    const { controller, sent, advance } = setup();

    controller.onLand();
    advance(500);
    controller.onLand();
    advance(LANDING_STARE_DELAY_MS - 1);
    expect(sent).toEqual([]);
    advance(1);

    expect(kinds(sent)).toEqual(['stare']);
  });
});

describe('the startle', () => {
  const near = { x: 260, y: 100 }; // 60 px right of the window

  it('startles when the cursor has rested near for 2 s', () => {
    const { controller, state, sent, advance } = setup();
    state.cursor = near;
    controller.start();

    advance(NEAR_REST_MS - CURSOR_POLL_MS);
    expect(sent).toEqual([]);
    advance(CURSOR_POLL_MS);

    expect(sent).toEqual([{ kind: 'startle' }]);
  });

  it('startles only once per rest', () => {
    const { controller, state, sent, advance } = setup();
    state.cursor = near;
    controller.start();

    advance(NEAR_REST_MS + 60_000);
    controller.end();
    advance(STARE_COOLDOWN_MS * 2);

    expect(kinds(sent).filter((kind) => kind === 'startle')).toHaveLength(1);
  });

  it('does not startle a cursor that is far away or on Mocha', () => {
    const { controller, state, sent, advance } = setup();
    controller.start();

    state.cursor = { x: 600, y: 100 };
    advance(NEAR_REST_MS * 2);
    state.cursor = near;
    state.onMocha = true;
    advance(NEAR_REST_MS * 2);

    expect(sent).toEqual([]);
  });

  it('reads the window size at every poll, since it follows the skin', () => {
    const { controller, state, sent, advance } = setup();
    // 250 px right of a 200 px window is 50 px away: near.
    state.cursor = { x: 250, y: 100 };
    state.windowSize = { width: 100, height: 200 }; // 150 px away: not near
    controller.start();
    advance(NEAR_REST_MS * 2);
    expect(sent).toEqual([]);

    state.windowSize = { width: 200, height: 200 };
    advance(NEAR_REST_MS);

    expect(kinds(sent)).toEqual(['startle']);
  });

  it('starts the rest over when the cursor leaves', () => {
    const { controller, state, sent, advance } = setup();
    controller.start();
    state.cursor = near;
    advance(NEAR_REST_MS - CURSOR_POLL_MS);
    state.cursor = { x: 600, y: 100 };
    advance(CURSOR_POLL_MS);
    state.cursor = near;
    // The first poll in the new place only marks where the rest begins.
    advance(NEAR_REST_MS);
    expect(sent).toEqual([]);
    advance(CURSOR_POLL_MS);

    expect(kinds(sent)).toEqual(['startle']);
  });

  it('starts the rest over at a click or a key', () => {
    const { controller, state, sent, advance } = setup();
    state.cursor = near;
    controller.start();

    advance(NEAR_REST_MS - CURSOR_POLL_MS);
    controller.disturb();
    advance(NEAR_REST_MS - CURSOR_POLL_MS);
    expect(sent).toEqual([]);
    advance(CURSOR_POLL_MS);

    expect(kinds(sent)).toEqual(['startle']);
  });

  it('does not startle with Reduce motion on', () => {
    const { controller, state, sent, advance } = setup();
    state.reducedMotion = true;
    state.cursor = near;
    controller.start();

    advance(NEAR_REST_MS * 3);

    expect(sent).toEqual([]);
  });

  it('does not startle while quiet, flying or within 10 s of a key', () => {
    const { controller, state, sent, advance } = setup();
    state.cursor = near;
    state.quiet = true;
    controller.start();
    advance(NEAR_REST_MS);
    expect(sent).toEqual([]);

    state.quiet = false;
    state.flying = true;
    state.cursor = { x: 600, y: 100 };
    advance(CURSOR_POLL_MS);
    state.cursor = near;
    advance(NEAR_REST_MS);
    expect(sent).toEqual([]);

    state.flying = false;
    state.msSinceKey = 1_000;
    state.cursor = { x: 600, y: 100 };
    advance(CURSOR_POLL_MS);
    state.cursor = near;
    advance(NEAR_REST_MS);
    expect(sent).toEqual([]);
  });
});

describe('reduced motion', () => {
  it('swaps at once: instant on the stare and on its end', () => {
    const { controller, state, sent, advance } = setup();
    state.reducedMotion = true;
    controller.start();

    advance(STARE_IDLE_MIN_MS);
    advance(STARE_HOLD_MAX_MS);

    expect(sent).toEqual([
      { kind: 'stare', instant: true },
      { kind: 'end', instant: true },
    ]);
  });

  it('allows an idle stare at most once an hour', () => {
    const { controller, state, sent, advance } = setup();
    state.reducedMotion = true;
    controller.start();

    advance(STARE_IDLE_MIN_MS + STARE_HOLD_MAX_MS);
    expect(kinds(sent)).toEqual(['stare', 'end']);
    advance(STARE_IDLE_MIN_MS * 3);
    expect(kinds(sent)).toEqual(['stare', 'end']);

    advance(60 * MINUTE);
    expect(kinds(sent).filter((kind) => kind === 'stare')).toHaveLength(2);
  });
});

describe('ending a stare', () => {
  it('ends the one on show at once, and the hold timer does not end it a second time', () => {
    const { controller, sent, advance } = setup();
    controller.start();
    advance(STARE_IDLE_MIN_MS);

    controller.end();
    advance(STARE_HOLD_MAX_MS * 2);

    expect(kinds(sent)).toEqual(['stare', 'end']);
    expect(controller.showing).toBe(false);
  });

  it('does nothing when no stare is showing', () => {
    const { controller, sent } = setup();

    controller.end();

    expect(sent).toEqual([]);
  });
});

describe('start and stop', () => {
  it('stop cancels every timer without telling the overlay', () => {
    const { controller, sent, advance, timers } = setup();
    controller.start();
    advance(STARE_IDLE_MIN_MS);
    controller.onLand();

    controller.stop();

    expect(timers.size).toBe(0);
    expect(controller.showing).toBe(false);
    advance(STARE_IDLE_MAX_MS * 2);
    expect(kinds(sent)).toEqual(['stare']);
  });

  it('start again replaces the earlier timers instead of doubling them', () => {
    const { controller, timers } = setup();
    controller.start();
    controller.start();

    // One idle timer and one cursor poll.
    expect(timers.size).toBe(2);
  });
});

describe('the development overrides', () => {
  const NEAR = { x: -50, y: 100 };

  it('stares after the given delay instead of 15 to 30 minutes', () => {
    const { controller, state, sent, advance } = setup({ idleDelayMs: 5_000 });
    state.random = 0.999;
    controller.start();

    advance(4_999);
    expect(sent).toEqual([]);
    advance(1);

    expect(kinds(sent)).toEqual(['stare']);
  });

  it('looks again after the given delay, not after a minute, when a stare was refused', () => {
    const { controller, state, sent, advance } = setup({ idleDelayMs: 5_000 });
    state.quiet = true;
    controller.start();
    advance(5_000);
    expect(sent).toEqual([]);

    state.quiet = false;
    advance(5_000);

    expect(kinds(sent)).toEqual(['stare']);
  });

  it('plans the next idle stare after the given delay too', () => {
    const { controller, sent, advance } = setup({ idleDelayMs: 10_000, cooldownMs: 4_000 });
    controller.start();
    advance(10_000);
    advance(STARE_HOLD_MIN_MS);
    expect(kinds(sent)).toEqual(['stare', 'end']);

    advance(10_000 - STARE_HOLD_MIN_MS);

    expect(kinds(sent)).toEqual(['stare', 'end', 'stare']);
  });

  it('looks again a second after the cooldown when a startle came just before the idle stare', () => {
    const { controller, state, sent, advance } = setup({ idleDelayMs: 90_000, cooldownMs: 90_000 });
    state.cursor = NEAR;
    controller.start();
    advance(NEAR_REST_MS); // a startle at 2 s, so the cooldown runs until 92 s
    expect(kinds(sent)).toEqual(['startle']);

    advance(90_000 - NEAR_REST_MS); // the idle timer is due at 90 s and is refused
    expect(kinds(sent)).toEqual(['startle', 'end']);
    advance(2_999); // 92.999 s: the cooldown ended at 92 s, and one more second is waited
    expect(kinds(sent)).toEqual(['startle', 'end']);
    advance(1);

    expect(kinds(sent)).toEqual(['startle', 'end', 'stare']);
  });

  it('still retries after the plain delay when no cooldown is running', () => {
    const { controller, state, sent, advance } = setup({ idleDelayMs: 5_000, cooldownMs: 1_000 });
    state.quiet = true;
    controller.start();
    advance(5_000);
    state.quiet = false;
    advance(4_999);
    expect(sent).toEqual([]);
    advance(1);

    expect(kinds(sent)).toEqual(['stare']);
  });

  it('allows a second trigger once the given cooldown is up, and not before', () => {
    const { controller, state, sent, advance } = setup({
      idleDelayMs: 10_000,
      cooldownMs: 4_000,
    });
    controller.start();
    advance(10_000); // the idle stare, at 10 s
    advance(STARE_HOLD_MIN_MS); // over at 11.5 s
    state.cursor = NEAR;
    advance(NEAR_REST_MS); // rested near at 13.5 s: only 3.5 s since the stare
    expect(kinds(sent)).toEqual(['stare', 'end']);

    controller.disturb();
    advance(NEAR_REST_MS); // rested again at 15.5 s: 5.5 s since the stare

    expect(kinds(sent)).toEqual(['stare', 'end', 'startle']);
  });

  it('keeps the five-minute cooldown when none is given', () => {
    const { controller, state, sent, advance } = setup({ idleDelayMs: 5_000 });
    controller.start();
    advance(5_000);
    advance(STARE_HOLD_MAX_MS);
    state.cursor = NEAR;
    advance(NEAR_REST_MS + 100);

    expect(kinds(sent)).toEqual(['stare', 'end']);
    expect(STARE_COOLDOWN_MS).toBe(5 * MINUTE);
  });
});

describe('the startle comes again', () => {
  const NEAR = { x: -50, y: 100 };

  it('after the cursor moves more than 4 px and rests 2 s, without leaving the zone', () => {
    const { controller, state, sent, advance } = setup({ cooldownMs: 1_000 });
    state.cursor = NEAR;
    controller.start();
    advance(NEAR_REST_MS);
    expect(kinds(sent)).toEqual(['startle']);
    advance(STARE_HOLD_MAX_MS);

    state.cursor = { x: NEAR.x + NEAR_MOVE_PX + 1, y: NEAR.y };
    advance(NEAR_REST_MS + CURSOR_POLL_MS);

    expect(kinds(sent)).toEqual(['startle', 'end', 'startle']);
  });

  it('not for a jitter of 4 px or less', () => {
    const { controller, state, sent, advance } = setup({ cooldownMs: 1_000 });
    state.cursor = NEAR;
    controller.start();
    advance(NEAR_REST_MS);
    advance(STARE_HOLD_MAX_MS);

    state.cursor = { x: NEAR.x + NEAR_MOVE_PX, y: NEAR.y };
    advance(NEAR_REST_MS * 5);

    expect(kinds(sent)).toEqual(['startle', 'end']);
  });
});
