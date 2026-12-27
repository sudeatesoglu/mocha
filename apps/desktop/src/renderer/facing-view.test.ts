import { describe, expect, it } from 'vitest';
import { canvasPoint, facingTransform } from './facing-view.ts';

describe('facingTransform', () => {
  it('leaves art that already looks the right way alone', () => {
    expect(facingTransform('left', 'left')).toBe('none');
    expect(facingTransform('right', 'right')).toBe('none');
  });

  it('mirrors art that looks the other way', () => {
    expect(facingTransform('right', 'left')).toBe('scaleX(-1)');
    expect(facingTransform('left', 'right')).toBe('scaleX(-1)');
  });
});

describe('canvasPoint', () => {
  it('keeps the point when nothing is mirrored', () => {
    const point = { x: 30, y: 40 };
    expect(canvasPoint(point, 144, false)).toBe(point);
  });

  it('flips x across the window when mirrored, and keeps y', () => {
    expect(canvasPoint({ x: 0, y: 7 }, 144, true)).toEqual({ x: 143, y: 7 });
    expect(canvasPoint({ x: 143, y: 7 }, 144, true)).toEqual({ x: 0, y: 7 });
    expect(canvasPoint({ x: 30, y: 40 }, 144, true)).toEqual({ x: 113, y: 40 });
  });
});
