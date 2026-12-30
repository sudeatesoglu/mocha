export interface KeyClockDeps {
  now(): number;
}

export interface KeyClock {
  /** Feed it each system idle sample, with where the cursor is. */
  sample(idleMs: number, cursor: { x: number; y: number }): void;
  /** Ms since the user's last key, as far as it can tell; Infinity if there was none. */
  sinceKey(): number;
}

/**
 * The system only says how long the computer has been untouched, not by
 * what. A key is taken to be input that came while the cursor stood still:
 * the idle time dropped and the cursor did not move. A click without a move
 * counts as a key too, which errs on the quiet side. Only the time of the
 * input is kept, never what it was.
 */
export function createKeyClock({ now }: KeyClockDeps): KeyClock {
  let lastIdleMs = Number.POSITIVE_INFINITY;
  let lastCursor: { x: number; y: number } | undefined;
  let keyAt: number | undefined;

  return {
    sample(idleMs, cursor) {
      // The first sample only sets the baseline: it says nothing of what came before it.
      if (lastCursor !== undefined) {
        const moved = cursor.x !== lastCursor.x || cursor.y !== lastCursor.y;
        if (idleMs < lastIdleMs && !moved) keyAt = now() - idleMs;
      }
      lastIdleMs = idleMs;
      lastCursor = cursor;
    },
    sinceKey() {
      return keyAt === undefined ? Number.POSITIVE_INFINITY : now() - keyAt;
    },
  };
}
