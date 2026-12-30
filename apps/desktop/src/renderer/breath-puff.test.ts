import type { SkinManifest } from '@mocha/core';
import { describe, expect, it } from 'vitest';
import { createBreathPuff } from './breath-puff.ts';

const frame = (index: number, durationMs: number) => ({ index, durationMs });
/** In 1.5 s, hold 4.5 s, out 1.5 s, rest 4.5 s: 12 s, the out-breath starts at 6 s. */
const animations = {
  idle: { loop: true, frames: [frame(0, 1000)] },
  breathe: {
    loop: true,
    frames: [frame(0, 1500), frame(10, 4500), frame(11, 1500), frame(0, 4500)],
  },
} as SkinManifest['animations'];

/** Steps of 50 ms while breathing; returns the times (ms) when the out-breath began. */
function puffTimes(breath: ReturnType<typeof createBreathPuff>, totalMs: number): number[] {
  const times: number[] = [];
  for (let t = 50; t <= totalMs; t += 50) if (breath.update('breathe', 50)) times.push(t);
  return times;
}

describe('createBreathPuff', () => {
  it('starts the out-breath half way through each cycle, not at its start', () => {
    expect(puffTimes(createBreathPuff(animations), 25_000)).toEqual([6000, 18000]);
  });

  it('starts over when the animation is interrupted', () => {
    const breath = createBreathPuff(animations);
    puffTimes(breath, 5000);
    breath.update('hop', 50);

    expect(puffTimes(breath, 6000)).toEqual([6000]);
  });

  it('does nothing outside breathe, or for a skin without it', () => {
    const none = createBreathPuff({ idle: animations.idle } as SkinManifest['animations']);

    expect(createBreathPuff(animations).update('idle', 7000)).toBe(false);
    expect(none.update('breathe', 7000)).toBe(false);
  });
});
