import type { SkinManifest } from '@mocha/core';
import { describe, expect, it } from 'vitest';
import { createPendingGape, type SoundMoment, soundReaction } from './sound-reaction.ts';

const clip = { loop: false, frames: [{ index: 0, durationMs: 500 }] } as never;
const withGape = { idle: clip, gape: clip } as SkinManifest['animations'];
const withoutGape = { idle: clip } as SkinManifest['animations'];

const calm: SoundMoment = {
  animations: withGape,
  current: 'idle',
  flying: false,
  ritualPose: false,
  asleep: false,
  staring: false,
};

describe('soundReaction', () => {
  it('opens the beak at once for a caw when the skin has the gape', () => {
    expect(soundReaction('caw', calm)).toBe('now');
  });

  it('lets the petting hop finish before the gape', () => {
    expect(soundReaction('caw', { ...calm, current: 'hop' })).toBe('after-hop');
  });

  it('does nothing for a skin without a gape', () => {
    expect(soundReaction('caw', { ...calm, animations: withoutGape })).toBeUndefined();
  });

  it.each(['pet', 'reminder', 'ritualDone', 'found', 'comment'] as const)(
    'does nothing for the %s sound',
    (kind) => {
      expect(soundReaction(kind, calm)).toBeUndefined();
    },
  );

  it.each(['dizzy', 'slip'] as const)('does not cut a %s short', (current) => {
    expect(soundReaction('caw', { ...calm, current })).toBeUndefined();
  });

  it.each([
    ['flying', { flying: true }],
    ['a ritual pose', { ritualPose: true }],
    ['a nap or a pause', { asleep: true }],
    ['a stare', { staring: true }],
  ] as const)('does nothing during %s', (_name, change) => {
    expect(soundReaction('caw', { ...calm, ...change })).toBeUndefined();
  });
});

describe('createPendingGape', () => {
  const hopping: SoundMoment = { ...calm, current: 'hop' };

  it('waits while the hop plays, then opens the beak when it is over', () => {
    const pending = createPendingGape();
    pending.wait();
    expect(pending.waiting).toBe(true);
    expect(pending.settle(hopping)).toBeUndefined();
    expect(pending.waiting).toBe(true);
    expect(pending.settle(calm)).toBe('gape');
    expect(pending.waiting).toBe(false);
    expect(pending.settle(calm)).toBeUndefined(); // once only
  });

  it('does nothing when nothing waits', () => {
    expect(createPendingGape().settle(calm)).toBeUndefined();
  });

  it('is dropped by a new action (a pet, a press, a flight)', () => {
    const pending = createPendingGape();
    pending.wait();
    pending.drop();
    expect(pending.waiting).toBe(false);
    expect(pending.settle(calm)).toBeUndefined();
  });

  it.each([
    ['a flight', { flying: true }],
    ['a ritual pose', { ritualPose: true }],
    ['a nap or a pause', { asleep: true }],
    ['a stare', { staring: true }],
    ['a dizzy spell', { current: 'dizzy' }],
    ['a slip', { current: 'slip' }],
  ] as const)('gives up when the hop ends in %s', (_name, change) => {
    const pending = createPendingGape();
    pending.wait();
    expect(pending.settle({ ...calm, ...change })).toBeUndefined();
    expect(pending.waiting).toBe(false);
  });
});
