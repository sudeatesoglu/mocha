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

/**
 * Where a pixel at `x` lands when a frame `width` pixels wide is mirrored.
 * `span` is how many pixels wide the thing is: a point is 1 wide, the pupil
 * (anchored by its top-left pixel) is 2 wide, so its anchor moves by
 * `width - x - 2`. Mirroring twice gives the original back.
 */
export function mirrorX(x: number, width: number, span = 1): number {
  return width - x - span;
}

/** A point (a 1x1 pixel anchor) in the mirrored frame. */
export function mirrorPoint(
  point: { x: number; y: number },
  width: number,
): { x: number; y: number } {
  return { x: mirrorX(point.x, width), y: point.y };
}
