import type { SkinFrame, SkinManifest } from '@mocha/core';
import { describe, expect, it } from 'vitest';
import { canStare, createStareHold, isReaction } from './stare-hold.ts';

const frame = (index: number): SkinFrame => ({ index, durationMs: 100 }) as SkinFrame;
const clip = (...indexes: number[]) => ({ loop: false, frames: indexes.map(frame) });
const IDLE = { loop: true, frames: [frame(0)] };

const both = { idle: IDLE, stare: clip(1, 2), startle: clip(3, 4) } as SkinManifest['animations'];
const onlyStare = { idle: IDLE, stare: clip(1, 2) } as SkinManifest['animations'];
const none = { idle: IDLE } as SkinManifest['animations'];

describe('canStare', () => {
  it('is true if the skin has either animation', () => {
    expect(canStare(both)).toBe(true);
    expect(canStare(onlyStare)).toBe(true);
    expect(canStare({ idle: IDLE, startle: clip(3) } as SkinManifest['animations'])).toBe(true);
  });

  it('is false for a skin with neither, like Baby', () => {
    expect(canStare(none)).toBe(false);
  });
});

describe('createStareHold', () => {
  it('plays the animation for the kind and holds nothing while it plays', () => {
    const hold = createStareHold(both);

    expect(hold.start('startle', false)).toBe('startle');

    expect(hold.active).toBe(true);
    expect(hold.frame).toBeUndefined();
    hold.settle('startle');
    expect(hold.frame).toBeUndefined(); // still playing
  });

  it('holds the last frame once the one-shot has returned to the base pose', () => {
    const hold = createStareHold(both);
    hold.start('stare', false);

    hold.settle('idle');

    expect(hold.frame).toEqual(frame(2));
  });

  it('keeps holding until it ends, however long that is', () => {
    const hold = createStareHold(both);
    hold.start('stare', false);
    hold.settle('idle');
    hold.settle('idle');
    hold.settle('sleep');

    expect(hold.frame).toEqual(frame(2));
    expect(hold.active).toBe(true);
  });

  it('lets go at the end', () => {
    const hold = createStareHold(both);
    hold.start('stare', false);
    hold.settle('idle');

    hold.end();

    expect(hold.frame).toBeUndefined();
    expect(hold.active).toBe(false);
  });

  it('shows the last frame at once when the change is instant', () => {
    const hold = createStareHold(both);

    expect(hold.start('stare', true)).toBeUndefined();

    expect(hold.frame).toEqual(frame(2));
    expect(hold.active).toBe(true);
  });

  it('shows the one animation a skin has for either kind', () => {
    expect(createStareHold(onlyStare).start('startle', false)).toBe('stare');
    const hold = createStareHold({ idle: IDLE, startle: clip(3, 4) } as SkinManifest['animations']);
    expect(hold.start('stare', false)).toBe('startle');
  });

  it('refuses when the skin has neither, and holds nothing', () => {
    const hold = createStareHold(none);

    expect(hold.start('stare', false)).toBe(false);

    expect(hold.active).toBe(false);
    hold.settle('idle');
    expect(hold.frame).toBeUndefined();
  });

  it('does nothing in settle when no stare is on', () => {
    const hold = createStareHold(both);

    hold.settle('idle');

    expect(hold.frame).toBeUndefined();
  });

  it('starts a second stare clean', () => {
    const hold = createStareHold(both);
    hold.start('stare', false);
    hold.settle('idle');

    hold.start('startle', false);

    expect(hold.frame).toBeUndefined();
  });
});

describe('isReaction', () => {
  it.each(['hop', 'dizzy', 'slip', 'gape'] as const)(
    'is true for %s: a stare end must not cut it short',
    (name) => {
      expect(isReaction(name)).toBe(true);
    },
  );

  it.each(['idle', 'sleep', 'stare', 'startle', 'tired'] as const)('is false for %s', (name) => {
    expect(isReaction(name)).toBe(false);
  });
});
