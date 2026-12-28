import type { SkinManifest } from '@mocha/core';
import { describe, expect, it } from 'vitest';
import { type SoundMoment, soundReaction } from './sound-reaction.ts';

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
  it('opens the beak for a caw when the skin has the gape', () => {
    expect(soundReaction('caw', calm)).toBe('gape');
  });

  it('lets the gape take over from the petting hop', () => {
    expect(soundReaction('caw', { ...calm, current: 'hop' })).toBe('gape');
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
