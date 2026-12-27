import type { SkinManifest } from '@mocha/core';
import { describe, expect, it } from 'vitest';
import { wingFrame } from './wing-frame.ts';

const frame = (index: number) => ({ index, durationMs: 100 });
const animations = (fly?: number[]) =>
  ({
    idle: { loop: true, frames: [frame(0)] },
    ...(fly ? { fly: { loop: true, frames: fly.map(frame) as [ReturnType<typeof frame>] } } : {}),
  }) as SkinManifest['animations'];

describe('wingFrame', () => {
  it('picks by position in fly: 0 is up, 1 is level (and the glide), 2 is down', () => {
    // Sheet indexes are deliberately odd: only the position counts.
    const skin = animations([90, 7, 33, 12]);
    expect(wingFrame(skin, 'up')?.index).toBe(90);
    expect(wingFrame(skin, 'level')?.index).toBe(7);
    expect(wingFrame(skin, 'glide')?.index).toBe(7);
    expect(wingFrame(skin, 'down')?.index).toBe(33);
  });

  it('reuses the frames a short fly has', () => {
    const three = animations([4, 5, 6]);
    expect(wingFrame(three, 'down')?.index).toBe(6);
    expect(wingFrame(three, 'glide')?.index).toBe(5);
    const two = animations([5, 6]);
    expect(wingFrame(two, 'up')?.index).toBe(5);
    expect(wingFrame(two, 'down')?.index).toBe(6);
    expect(wingFrame(two, 'glide')?.index).toBe(6);
    const one = animations([5]);
    for (const stroke of ['up', 'level', 'down', 'glide'] as const) {
      expect(wingFrame(one, stroke)?.index).toBe(5);
    }
  });

  it('has no frame when the skin has no fly animation', () => {
    expect(wingFrame(animations(), 'down')).toBeUndefined();
  });
});
