import { describe, expect, it } from 'vitest';
import { OVERLAY_MARGIN, overlaySize } from '../../shared/overlay.ts';
import {
  clampToArea,
  initialOverlayPosition,
  placeOnDisplays,
  resizedPosition,
} from './overlay-placement.ts';

const SIZE = overlaySize(48); // 144, Baby
const BIG = overlaySize(64); // 192, a 64 px skin
const OVERLAY_SIZE = SIZE;
const LAPTOP = { x: 0, y: 25, width: 1440, height: 875 };
// An external monitor to the left of the laptop, slightly higher.
const MONITOR = { x: -1920, y: -200, width: 1920, height: 1080 };

describe('clampToArea', () => {
  it('keeps a position that is already fully inside', () => {
    expect(clampToArea({ x: 100, y: 100 }, SIZE, LAPTOP)).toEqual({ x: 100, y: 100 });
  });

  it('pulls a window that sticks out of an edge back inside', () => {
    expect(clampToArea({ x: 1400, y: 850 }, SIZE, LAPTOP)).toEqual({ x: 1296, y: 756 });
    expect(clampToArea({ x: -50, y: 0 }, SIZE, LAPTOP)).toEqual({ x: 0, y: 25 });
  });

  it('aligns to the top-left when the area is smaller than the window', () => {
    expect(clampToArea({ x: 50, y: 50 }, SIZE, { x: 10, y: 10, width: 100, height: 100 })).toEqual({
      x: 10,
      y: 10,
    });
  });
});

describe('placeOnDisplays', () => {
  it('keeps the window on the display under its center', () => {
    expect(placeOnDisplays({ x: -1000, y: 300 }, SIZE, [LAPTOP, MONITOR])).toEqual({
      x: -1000,
      y: 300,
    });
  });

  it('clamps a window dropped across an edge onto the display under its center', () => {
    // Center at x = -10: on the monitor, but the window overlaps the laptop.
    expect(placeOnDisplays({ x: -82, y: 300 }, SIZE, [LAPTOP, MONITOR])).toEqual({
      x: -SIZE,
      y: 300,
    });
  });

  it('brings back a window whose display was unplugged', () => {
    // Saved on the monitor, which is gone now: move to the nearest display.
    expect(placeOnDisplays({ x: -1000, y: 300 }, SIZE, [LAPTOP])).toEqual({ x: 0, y: 300 });
  });

  it('picks the nearest display when the window is off every display', () => {
    const far = placeOnDisplays({ x: -5000, y: 5000 }, SIZE, [LAPTOP, MONITOR]);

    expect(far).toEqual({ x: -1920, y: 880 - SIZE });
  });

  it('does not depend on the order in which displays are listed', () => {
    for (const position of [
      { x: -1000, y: 300 },
      { x: 500, y: 300 },
      { x: -5000, y: 5000 },
    ]) {
      expect(placeOnDisplays(position, SIZE, [MONITOR, LAPTOP])).toEqual(
        placeOnDisplays(position, SIZE, [LAPTOP, MONITOR]),
      );
    }
  });

  it('leaves the position alone when no display is known', () => {
    expect(placeOnDisplays({ x: 7, y: 9 }, SIZE, [])).toEqual({ x: 7, y: 9 });
  });
});

describe('initialOverlayPosition', () => {
  it('starts in the bottom-right corner of the primary display the first time', () => {
    expect(initialOverlayPosition(undefined, LAPTOP, [LAPTOP], SIZE)).toEqual({
      x: LAPTOP.x + LAPTOP.width - OVERLAY_SIZE - OVERLAY_MARGIN,
      y: LAPTOP.y + LAPTOP.height - OVERLAY_SIZE - OVERLAY_MARGIN,
    });
  });

  it('restores the saved position', () => {
    expect(initialOverlayPosition({ x: 200, y: 300 }, LAPTOP, [LAPTOP], SIZE)).toEqual({
      x: 200,
      y: 300,
    });
  });

  it('keeps a restored position on screen', () => {
    expect(initialOverlayPosition({ x: 5000, y: 300 }, LAPTOP, [LAPTOP], SIZE)).toEqual({
      x: LAPTOP.width - OVERLAY_SIZE,
      y: 300,
    });
  });

  it('sizes the start corner and the clamp from the size it is given', () => {
    expect(initialOverlayPosition(undefined, LAPTOP, [LAPTOP], BIG)).toEqual({
      x: LAPTOP.x + LAPTOP.width - BIG - OVERLAY_MARGIN,
      y: LAPTOP.y + LAPTOP.height - BIG - OVERLAY_MARGIN,
    });
    expect(initialOverlayPosition({ x: 5000, y: 300 }, LAPTOP, [LAPTOP], BIG)).toEqual({
      x: LAPTOP.width - BIG,
      y: 300,
    });
  });
});

describe('placement at 192 px', () => {
  it('clamps to the display edges with the bigger side', () => {
    expect(clampToArea({ x: 1400, y: 850 }, BIG, LAPTOP)).toEqual({ x: 1248, y: 708 });
    expect(placeOnDisplays({ x: -150, y: 300 }, BIG, [LAPTOP, MONITOR])).toEqual({
      x: -BIG,
      y: 300,
    });
  });
});

describe('resizedPosition', () => {
  const CENTRE = { x: 600, y: 400 };
  const bottomCentre = (position: { x: number; y: number }, size: number) => ({
    x: position.x + size / 2,
    y: position.y + size,
  });

  it('keeps the bottom centre fixed when it grows in open space', () => {
    const next = resizedPosition(CENTRE, SIZE, BIG, [LAPTOP]);

    expect(next).toEqual({ x: 576, y: 352 });
    expect(bottomCentre(next, BIG)).toEqual(bottomCentre(CENTRE, SIZE));
  });

  it('keeps the bottom centre fixed when it shrinks', () => {
    const next = resizedPosition({ x: 576, y: 352 }, BIG, SIZE, [LAPTOP]);

    expect(next).toEqual(CENTRE);
  });

  it('is a no-op for the same size', () => {
    expect(resizedPosition(CENTRE, SIZE, SIZE, [LAPTOP])).toEqual(CENTRE);
  });

  it('rounds a half pixel to a whole one', () => {
    expect(resizedPosition({ x: 100, y: 400 }, 144, 145, [LAPTOP])).toEqual({ x: 100, y: 399 });
    expect(resizedPosition({ x: 100, y: 400 }, 144, 147, [LAPTOP])).toEqual({ x: 99, y: 397 });
  });

  it('pushes the window in from the left edge', () => {
    // Bottom centre near the left edge: growing would stick out to the left.
    const next = resizedPosition({ x: 0, y: 400 }, SIZE, BIG, [LAPTOP]);

    expect(next).toEqual({ x: 0, y: 352 });
  });

  it('pushes the window in from the right edge', () => {
    const next = resizedPosition({ x: LAPTOP.width - SIZE, y: 400 }, SIZE, BIG, [LAPTOP]);

    expect(next).toEqual({ x: LAPTOP.width - BIG, y: 352 });
  });

  it('pushes the window down from the top edge', () => {
    // The top is the work area's top (25): growing upwards would leave it.
    const next = resizedPosition({ x: 600, y: LAPTOP.y }, SIZE, BIG, [LAPTOP]);

    expect(next).toEqual({ x: 576, y: LAPTOP.y });
  });

  it('pulls the window up from the bottom edge', () => {
    // Shrinking keeps the bottom, so it stays; growing from the very bottom stays inside.
    const bottom = LAPTOP.y + LAPTOP.height - SIZE;

    expect(resizedPosition({ x: 600, y: bottom }, SIZE, BIG, [LAPTOP])).toEqual({
      x: 576,
      y: LAPTOP.y + LAPTOP.height - BIG,
    });
    expect(resizedPosition({ x: 600, y: bottom + 10 }, SIZE, BIG, [LAPTOP]).y).toBe(
      LAPTOP.y + LAPTOP.height - BIG,
    );
  });

  it('stays on the display under the new centre when there are two', () => {
    const next = resizedPosition({ x: -SIZE, y: 300 }, SIZE, BIG, [LAPTOP, MONITOR]);

    expect(next.x + BIG).toBeLessThanOrEqual(MONITOR.x + MONITOR.width);
    expect(next.x).toBeGreaterThanOrEqual(MONITOR.x);
  });

  it('brings the window back when its display is gone', () => {
    expect(resizedPosition({ x: -1000, y: 300 }, SIZE, BIG, [LAPTOP]).x).toBe(0);
  });
});
