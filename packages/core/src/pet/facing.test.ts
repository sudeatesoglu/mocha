import { describe, expect, it } from 'vitest';
import { facingAfter, isMirrored } from './facing.ts';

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
