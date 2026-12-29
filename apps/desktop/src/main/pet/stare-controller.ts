import {
  createNearRest,
  createStareGate,
  LANDING_STARE_DELAY_MS,
  landingStares,
  nearCursor,
  nextIdleStareDelay,
  STARE_COOLDOWN_MS,
  type StareKind,
  stareHoldMs,
} from '@mocha/core';
import type { StareChange } from '../../shared/stare-change.ts';

/** When an idle stare is due but refused (quiet, a key, the cooldown), look again after this long. */
export const STARE_RETRY_MS = 60_000;
/** With the development override, an idle stare waits this long past the end of the cooldown. */
const RETRY_AFTER_COOLDOWN_MS = 1_000;
/** How often the cursor is looked at, for the near trigger. */
export const CURSOR_POLL_MS = 100;

export interface StareControllerDeps {
  /** True while Mocha must stay as it is: paused, a break, a bubble, away, dragging... */
  quiet(): boolean;
  reducedMotion(): boolean;
  /** True while Mocha is in a flight. */
  flying(): boolean;
  /** Ms since the user's last key; Infinity if there was none. */
  msSinceKey(): number;
  now(): number;
  random(): number;
  /** Runs `callback` once after `ms`; the returned function cancels it. */
  after(ms: number, callback: () => void): () => void;
  /** Runs `callback` every `ms` until the returned function is called. */
  every(ms: number, callback: () => void): () => void;
  /** The cursor in window coordinates, from the window's top-left. */
  cursor(): { x: number; y: number };
  /** The overlay's size now; read at every poll, since it follows the skin. */
  windowSize(): { width: number; height: number };
  /** Whether the cursor is on Mocha itself (not just in its window). */
  onMocha(): boolean;
  /** Tells the overlay a stare begins or ends. */
  send(change: StareChange): void;
  /**
   * Development only: the wait before an idle stare, in ms, instead of 15 to 30 minutes.
   * It is also the wait before looking again after a refusal.
   */
  idleDelayMs?: number;
  /** Development only: the least time between two stares, in ms, instead of 5 minutes. */
  cooldownMs?: number;
}

export interface StareController {
  /** Starts the idle timer and the cursor watch. */
  start(): void;
  /** Cancels everything, without telling the overlay. */
  stop(): void;
  /** Mocha has landed from a flight: it may turn to look, a second later. */
  onLand(): void;
  /** A click or a key: a rest of the cursor near Mocha starts over. */
  disturb(): void;
  /** Ends the stare on show at once (hover, click, take-off, a pause, a bubble...). */
  end(): void;
  /** True while a stare is on show. */
  readonly showing: boolean;
}

/**
 * Makes Mocha turn to look at the user now and then: when idle for a while,
 * sometimes after landing, and when the cursor rests close by. All the rules
 * (how long, how often, how many) are the pure functions in core; this only
 * keeps time. It never starts a stare while flying or while one is showing,
 * and main ends the one on show after its hold.
 */
export function createStareController(deps: StareControllerDeps): StareController {
  const gate = createStareGate(
    deps.cooldownMs === undefined
      ? { now: deps.now }
      : { now: deps.now, cooldownMs: deps.cooldownMs },
  );
  const nearRest = createNearRest();
  let showing = false;
  /** When a stare last began; the dev idle timer waits for the cooldown after it. */
  let shownAt: number | undefined;
  let cancelIdle: (() => void) | undefined;
  let cancelHold: (() => void) | undefined;
  let cancelLanding: (() => void) | undefined;
  let cancelPoll: (() => void) | undefined;

  const change = (kind: StareChange['kind']): StareChange =>
    deps.reducedMotion() ? { kind, instant: true } : { kind };

  function end(): void {
    cancelHold?.();
    cancelHold = undefined;
    if (!showing) return;
    showing = false;
    deps.send(change('end'));
  }

  /** Starts a stare if the rules allow it now; says whether it did. */
  function tryStare(kind: StareKind): boolean {
    if (deps.flying() || showing) return false;
    const allowed = gate.allow(kind, {
      quiet: deps.quiet(),
      reducedMotion: deps.reducedMotion(),
      msSinceKey: deps.msSinceKey(),
    });
    if (!allowed) return false;
    showing = true;
    shownAt = deps.now();
    deps.send(change(kind));
    cancelHold = deps.after(stareHoldMs(deps.random), end);
    return true;
  }

  const idleDelay = (): number => deps.idleDelayMs ?? nextIdleStareDelay(deps.random);

  /**
   * When an idle stare was refused: look again later. With the development override that is the
   * idle delay, or, while the cooldown after the last stare still runs, a second past its end.
   */
  const retryDelay = (): number => {
    if (deps.idleDelayMs === undefined) return STARE_RETRY_MS;
    const cooldownLeft =
      shownAt === undefined ? 0 : shownAt + (deps.cooldownMs ?? STARE_COOLDOWN_MS) - deps.now();
    return cooldownLeft > 0 ? cooldownLeft + RETRY_AFTER_COOLDOWN_MS : deps.idleDelayMs;
  };

  function scheduleIdle(ms: number): void {
    cancelIdle?.();
    cancelIdle = deps.after(ms, () => {
      cancelIdle = undefined;
      scheduleIdle(tryStare('stare') ? idleDelay() : retryDelay());
    });
  }

  function watchCursor(): void {
    let last = deps.now();
    cancelPoll = deps.every(CURSOR_POLL_MS, () => {
      const at = deps.now();
      const cursor = deps.cursor();
      const near = nearCursor({
        cursor,
        windowSize: deps.windowSize(),
        onMocha: deps.onMocha(),
      });
      const rested = nearRest.update({ near, dtMs: at - last, cursor });
      last = at;
      if (rested) tryStare('startle');
    });
  }

  function stop(): void {
    for (const cancel of [cancelIdle, cancelHold, cancelLanding, cancelPoll]) cancel?.();
    cancelIdle = cancelHold = cancelLanding = cancelPoll = undefined;
    showing = false;
  }

  return {
    get showing() {
      return showing;
    },
    start() {
      stop();
      scheduleIdle(idleDelay());
      watchCursor();
    },
    stop,
    onLand() {
      if (!landingStares(deps.random)) return;
      cancelLanding?.();
      // Checked again when the second is up: Mocha may have been told to keep quiet meanwhile.
      cancelLanding = deps.after(LANDING_STARE_DELAY_MS, () => {
        cancelLanding = undefined;
        tryStare('stare');
      });
    },
    disturb() {
      nearRest.disturb();
    },
    end,
  };
}
