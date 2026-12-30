import { STROKES } from '@mocha/core';
import { describe, expect, it } from 'vitest';
import {
  FLIGHT_STROKES,
  OVERLAY_SCALE,
  overlaySize,
  parseFlightChange,
  SPRITE_SIZE,
} from './overlay.ts';

describe('overlaySize', () => {
  it('is the sprite size times the scale: 144 for the 48 px look today', () => {
    expect(OVERLAY_SCALE).toBe(3);
    expect(overlaySize(48)).toBe(144);
    expect(overlaySize(SPRITE_SIZE)).toBe(144);
  });

  it('gives 192 for a 64 px sprite', () => {
    expect(overlaySize(64)).toBe(192);
  });
});

describe('parseFlightChange', () => {
  it('accepts a phase with the move, with or without a stroke', () => {
    expect(parseFlightChange({ phase: 'takeoff', dx: -120 })).toEqual({
      phase: 'takeoff',
      dx: -120,
    });
    expect(parseFlightChange({ phase: 'fly', dx: 40, stroke: 'glide' })).toEqual({
      phase: 'fly',
      dx: 40,
      stroke: 'glide',
    });
  });

  it('keeps only the known fields', () => {
    const parsed = parseFlightChange({ phase: 'land', dx: 0, stroke: 'up', extra: '<script>' });
    expect(parsed).toEqual({ phase: 'land', dx: 0, stroke: 'up' });
  });

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['a string', 'fly'],
    ['an unknown phase', { phase: 'teleport', dx: 1 }],
    ['a missing move', { phase: 'fly' }],
    ['a move that is not a number', { phase: 'fly', dx: '5' }],
    ['a move that is not finite', { phase: 'fly', dx: Number.POSITIVE_INFINITY }],
    ['an unknown stroke', { phase: 'fly', dx: 1, stroke: 'flap' }],
    ['a stroke that is not a string', { phase: 'fly', dx: 1, stroke: 3 }],
  ])('drops %s', (_case, value) => {
    expect(parseFlightChange(value)).toBeUndefined();
  });
});

describe('FLIGHT_STROKES', () => {
  it('is the same list as core, which the preload cannot import as a value', () => {
    expect([...FLIGHT_STROKES]).toEqual([...STROKES]);
  });
});
