const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

/** An idle Mocha turns to look at the user after a wait between these. */
export const STARE_IDLE_MIN_MS = 15 * MINUTE_MS;
export const STARE_IDLE_MAX_MS = 30 * MINUTE_MS;

/** The chance that Mocha looks at the user after landing from a flight. */
export const LANDING_STARE_CHANCE = 1 / 3;

/** How long after landing the look comes, in ms. */
export const LANDING_STARE_DELAY_MS = 1_000;

/** The cursor counts as near Mocha within this many px of its window. */
export const NEAR_RADIUS_PX = 120;

/** The cursor must rest near Mocha this long before it is startled, in ms. */
export const NEAR_REST_MS = 2_000;

/** A cursor that moves more than this many px starts a new rest; less is jitter. */
export const NEAR_MOVE_PX = 4;

/** The least time between two stares, in ms. */
export const STARE_COOLDOWN_MS = 5 * MINUTE_MS;

/** The most stares in any sliding hour. */
export const STARE_HOURLY_CAP = 4;

/** A stare lasts a random time between these, in ms. */
export const STARE_HOLD_MIN_MS = 1_500;
export const STARE_HOLD_MAX_MS = 3_000;

/** With Reduce motion on, an idle stare comes at most this often, in ms. */
export const REDUCED_IDLE_GAP_MS = HOUR_MS;

/** No stare while the user typed within this many ms: they are at work. */
export const NO_STARE_AFTER_KEY_MS = 10_000;

/** Returns a number in [0, 1). Injected so tests can be deterministic. */
type Random = () => number;

/** How long an idle Mocha waits before its next stare, in ms. */
export function nextIdleStareDelay(random: Random): number {
  return STARE_IDLE_MIN_MS + random() * (STARE_IDLE_MAX_MS - STARE_IDLE_MIN_MS);
}

/** Whether Mocha looks at the user after this landing. */
export function landingStares(random: Random): boolean {
  return random() < LANDING_STARE_CHANCE;
}

/** How long a stare lasts, in ms. */
export function stareHoldMs(random: Random): number {
  return STARE_HOLD_MIN_MS + random() * (STARE_HOLD_MAX_MS - STARE_HOLD_MIN_MS);
}

/**
 * Whether the cursor is near Mocha: not on it, but within NEAR_RADIUS_PX of
 * its window. The cursor is in window coordinates (from the window's
 * top-left); a point inside the window that is not on Mocha counts as near.
 */
export function nearCursor(input: {
  cursor: { x: number; y: number };
  windowSize: { width: number; height: number };
  onMocha: boolean;
}): boolean {
  if (input.onMocha) return false;
  const { cursor, windowSize } = input;
  const dx = Math.max(-cursor.x, 0, cursor.x - windowSize.width);
  const dy = Math.max(-cursor.y, 0, cursor.y - windowSize.height);
  return Math.hypot(dx, dy) <= NEAR_RADIUS_PX;
}

export interface NearRest {
  /**
   * Advances by `dtMs`; `cursor` is where the cursor is now. Returns true once, when the cursor
   * has rested near long enough.
   */
  update(input: { near: boolean; dtMs: number; cursor: { x: number; y: number } }): boolean;
  /** A click or a key: the rest starts over and may fire again. */
  disturb(): void;
}

/**
 * Notices a cursor that rests near Mocha for NEAR_REST_MS. It fires once per
 * rest; leaving, moving more than NEAR_MOVE_PX from where the rest began, a click or a key
 * starts a new rest.
 */
export function createNearRest(): NearRest {
  let restedMs = 0;
  let fired = false;
  /** Where the current rest began. */
  let anchor: { x: number; y: number } | undefined;

  return {
    update({ near, dtMs, cursor }) {
      if (
        !near ||
        (anchor && Math.hypot(cursor.x - anchor.x, cursor.y - anchor.y) > NEAR_MOVE_PX)
      ) {
        restedMs = 0;
        fired = false;
        anchor = cursor;
        return false;
      }
      anchor ??= cursor;
      if (fired) return false;
      restedMs += dtMs;
      if (restedMs < NEAR_REST_MS) return false;
      fired = true;
      return true;
    },
    disturb() {
      restedMs = 0;
      fired = false;
      anchor = undefined;
    },
  };
}

/** `stare`: Mocha turns to look (idle or after a landing); `startle`: the cursor came near. */
export type StareKind = 'stare' | 'startle';

export interface StareContext {
  /** Mocha keeps quiet (focus, break, ritual, quiet hours, hush, drag, ...). */
  quiet: boolean;
  reducedMotion: boolean;
  /** Ms since the user's last key; Infinity if there was none. */
  msSinceKey: number;
}

export interface StareGate {
  /** Whether Mocha may stare now; an allowed request is recorded. */
  allow(kind: StareKind, context: StareContext): boolean;
}

/**
 * Decides when Mocha may stare. It refuses while Mocha keeps quiet, within
 * NO_STARE_AFTER_KEY_MS of a key, within the cooldown (STARE_COOLDOWN_MS unless given), past the hourly cap,
 * and with Reduce motion on: any startle, and an idle stare within
 * REDUCED_IDLE_GAP_MS of the last. Only allowed stares are recorded, so a
 * refused request never starts a cooldown.
 */
export function createStareGate({
  now,
  cooldownMs = STARE_COOLDOWN_MS,
}: {
  now: () => number;
  /** The least time between two stares; only development shortens it. */
  cooldownMs?: number;
}): StareGate {
  let last: number | undefined;
  let hour: number[] = [];

  return {
    allow(kind, { quiet, reducedMotion, msSinceKey }) {
      if (quiet || msSinceKey < NO_STARE_AFTER_KEY_MS) return false;
      if (reducedMotion && kind === 'startle') return false;
      const at = now();
      hour = hour.filter((time) => at - time < HOUR_MS);
      if (last !== undefined) {
        if (at - last < cooldownMs) return false;
        if (reducedMotion && at - last < REDUCED_IDLE_GAP_MS) return false;
      }
      if (hour.length >= STARE_HOURLY_CAP) return false;
      hour.push(at);
      last = at;
      return true;
    },
  };
}
