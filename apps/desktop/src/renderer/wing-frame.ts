import { type SkinFrame, type SkinManifest, type Stroke, strokeFramePosition } from '@mocha/core';

/**
 * The frame of the skin's `fly` animation that shows `stroke`, chosen by its
 * position in that animation (see strokeFramePosition), never by its place in
 * the sheet, so new art changes only the manifest. A skin without `fly` has
 * none: Mocha shows idle in the air, as before.
 */
export function wingFrame(
  animations: SkinManifest['animations'],
  stroke: Stroke,
): SkinFrame | undefined {
  const frames = animations.fly?.frames;
  return frames?.[strokeFramePosition(stroke, frames.length)];
}
