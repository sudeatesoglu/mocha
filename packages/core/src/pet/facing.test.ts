import { describe, expect, it } from 'vitest';
import { facingAfter, isMirrored, mirrorPoint, mirrorX } from './facing.ts';

describe('facingAfter', () => {
  it('follows the sign of the horizontal move', () => {
    expect(facingAfter('left', 120)).toBe('right');
    expect(facingAfter('right', -0.5)).toBe('left');
    expect(facingAfter('left', -300)).toBe('left');
    expect(facingAfter('right', 1)).toBe('right');
  });

  it('keeps the current facing when there is no horizontal move', () => {
    expect(facingAfter('left', 0)).toBe('left');
    expect(facingAfter('right', 0)).toBe('right');
  });
});

describe('isMirrored', () => {
  it('mirrors only when the way to look differs from the art', () => {
    expect(isMirrored('left', 'left')).toBe(false);
    expect(isMirrored('right', 'left')).toBe(true);
    expect(isMirrored('right', 'right')).toBe(false);
    expect(isMirrored('left', 'right')).toBe(true);
  });
});

describe('mirroring a 48 px frame', () => {
  const WIDTH = 48;

  it('puts the fly frame anchors on the other side', () => {
    // The fly frame of the default skin: eye is the pupil's 2x2 top-left.
    expect(mirrorPoint({ x: 5, y: 18 }, WIDTH)).toEqual({ x: 42, y: 18 }); // beak
    expect(mirrorPoint({ x: 23, y: 3 }, WIDTH)).toEqual({ x: 24, y: 3 }); // head
    expect(mirrorPoint({ x: 16, y: 23 }, WIDTH)).toEqual({ x: 31, y: 23 }); // neck
    expect(mirrorX(18, WIDTH, 2)).toBe(28); // eye (2 wide)
    expect(mirrorX(24, WIDTH, 2)).toBe(22); // feet: left of two middle pixels
  });

  it('maps the edges onto each other', () => {
    expect(mirrorX(0, WIDTH)).toBe(47);
    expect(mirrorX(47, WIDTH)).toBe(0);
  });

  it('gives the original back when mirrored twice', () => {
    expect(mirrorX(mirrorX(18, WIDTH, 2), WIDTH, 2)).toBe(18);
    expect(mirrorPoint(mirrorPoint({ x: 7, y: 9 }, WIDTH), WIDTH)).toEqual({ x: 7, y: 9 });
  });

  it('works for any frame size, not only 48', () => {
    expect(mirrorX(10, 64)).toBe(53);
    expect(mirrorPoint({ x: 0, y: 4 }, 32)).toEqual({ x: 31, y: 4 });
  });
});
