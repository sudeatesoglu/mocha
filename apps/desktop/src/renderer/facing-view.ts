import { type Facing, isMirrored } from '@mocha/core';

/** The CSS transform that shows art facing `native` as looking `facing`. */
export function facingTransform(facing: Facing, native: Facing): string {
  return isMirrored(facing, native) ? 'scaleX(-1)' : 'none';
}

/**
 * Turns a point in the window (what the mouse and the cursor report) into a
 * point on the canvas. While Mocha is shown mirrored, the canvas still holds
 * the art the way it was drawn, so a point on screen is the mirror image of
 * the point on the canvas. `size` is the window's width in pixels; points are
 * whole pixels, so the left edge (0) lands on the last one (size - 1).
 */
export function canvasPoint(
  point: { x: number; y: number },
  size: number,
  mirrored: boolean,
): { x: number; y: number } {
  return mirrored ? { x: size - 1 - point.x, y: point.y } : point;
}
