import type { AnimationName, SkinManifest } from '@mocha/core';

/** Tells when the breathing animation starts its out-breath, so a cloud can leave the beak. */
export interface BreathPuff {
  /**
   * Advances by `stepMs` while `current` is the animation on screen. Returns true on the step the
   * second half of a breathe cycle begins, which is when Mocha breathes out.
   */
  update(current: AnimationName, stepMs: number): boolean;
}

/**
 * The out-breath is the second half of each cycle of the skin's `breathe` animation, found from
 * its total duration rather than from a frame number, so any skin gets it. A skin without
 * `breathe`, or one that stopped breathing, has none.
 */
export function createBreathPuff(animations: SkinManifest['animations']): BreathPuff {
  const cycleMs = (animations.breathe?.frames ?? []).reduce(
    (total, frame) => total + frame.durationMs,
    0,
  );
  const halfMs = cycleMs / 2;
  let elapsedMs = 0;

  return {
    update(current, stepMs) {
      if (current !== 'breathe' || cycleMs === 0) {
        elapsedMs = 0; // a new breath starts from its beginning, like the animation
        return false;
      }
      const before = elapsedMs;
      elapsedMs += stepMs;
      // Counts the half-way points passed (one per cycle, at half, half + cycle, ...).
      const passed = (ms: number) => Math.floor((ms - halfMs) / cycleMs);
      return passed(elapsedMs) > passed(before);
    },
  };
}
