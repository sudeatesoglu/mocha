/**
 * Which way Mocha looks. A skin's art faces one way (its `facing` in the
 * manifest); a flight toward the other side shows the art mirrored, so Mocha
 * always flies forward.
 */
export type Facing = 'left' | 'right';

/**
 * Facing after a horizontal move of `dx` pixels: the sign of the move. A
 * move with no horizontal part (straight up or down) keeps the current
 * facing, and so does landing: Mocha stays turned until the next flight.
 */
export function facingAfter(current: Facing, dx: number): Facing {
  if (dx < 0) return 'left';
  if (dx > 0) return 'right';
  return current;
}

/** Whether the art, which faces `native`, must be drawn mirrored to look `facing`. */
export function isMirrored(facing: Facing, native: Facing): boolean {
  return facing !== native;
}
