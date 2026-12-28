/** How long the pointer must rest on Mocha before it caws, in ms. */
export const DWELL_MS = 300;

/** The least time between two caws, in ms: a caw is a treat, not a tic. */
export const COOLDOWN_MS = 20_000;

/** What decides whether Mocha may caw now. */
export interface CawState {
  /** The user has sounds on. */
  soundsOn: boolean;
  /** Mocha keeps quiet: a focus session, a break, a ritual, quiet hours, hush. */
  quiet: boolean;
  /** Mocha is in flight. */
  flying: boolean;
  /** Mocha is paused. */
  paused: boolean;
  /** A comment bubble is up. */
  bubble: boolean;
}

export interface CawGate {
  /** Whether Mocha may caw now; an allowed request starts the cooldown. */
  request(state: CawState): boolean;
}

/**
 * Decides when Mocha may caw. A request is refused while sounds are off,
 * while Mocha keeps quiet, flies, is paused or shows a bubble, and within
 * the cooldown of the last caw. Only a caw that was allowed starts the
 * cooldown, so a refused request never delays the next one.
 */
export function createCawGate({ now }: { now: () => number }): CawGate {
  let lastCawAt: number | undefined;

  return {
    request(state) {
      if (!state.soundsOn || state.quiet || state.flying || state.paused || state.bubble) {
        return false;
      }
      const at = now();
      if (lastCawAt !== undefined && at - lastCawAt < COOLDOWN_MS) return false;
      lastCawAt = at;
      return true;
    },
  };
}
