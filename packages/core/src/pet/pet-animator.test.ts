import { describe, expect, it } from 'vitest';
import type { SkinManifest } from '../skin/skin-manifest.ts';
import { createPetAnimator } from './pet-animator.ts';

const frame = (index: number, durationMs: number) => ({ index, durationMs });

const ANIMATIONS: SkinManifest['animations'] = {
  idle: { loop: true, frames: [frame(0, 800), frame(1, 800)] },
  blink: { loop: false, frames: [frame(2, 100)] },
  hop: { loop: false, frames: [frame(4, 300)] },
};

const options = { blinkMinMs: 1000, blinkMaxMs: 1000, random: () => 0 };

describe('createPetAnimator', () => {
  it('blinks while idle once the blink timer fires, then returns to idle', () => {
    const animator = createPetAnimator(ANIMATIONS, options);

    animator.update(900);
    expect(animator.frame.index).toBe(1);

    expect(animator.update(100)).toBe(true); // 1000 ms: blink
    expect(animator.frame.index).toBe(2);

    animator.update(100);
    expect(animator.frame.index).toBe(0); // blink done, idle again
  });

  it('does not blink in the middle of another animation, and waits again afterwards', () => {
    const animator = createPetAnimator(ANIMATIONS, options);
    animator.update(800);
    animator.play('hop');

    animator.update(250); // 1050 ms total: the timer must not interrupt the hop
    expect(animator.frame.index).toBe(4);

    animator.update(50); // hop ends
    animator.update(900); // a fresh full wait has not passed yet
    expect(animator.frame.index).not.toBe(2);
    animator.update(100);
    expect(animator.frame.index).toBe(2);
  });

  it('keeps the blink countdown when idle is requested while already idle', () => {
    const animator = createPetAnimator(ANIMATIONS, options);
    animator.update(900);

    animator.play('idle');
    animator.update(100);

    expect(animator.frame.index).toBe(2); // the wait was not restarted
  });

  it('skips blinking for skins without a blink animation', () => {
    const animator = createPetAnimator({ idle: ANIMATIONS.idle }, options);

    animator.update(1000);

    expect(animator.frame.index).toBe(1); // still idle; no fallback flicker
  });

  it('reports a changed frame when play switches animations', () => {
    const animator = createPetAnimator(ANIMATIONS, options);

    expect(animator.play('hop')).toBe(true);
    expect(animator.current).toBe('hop');
    expect(animator.frame.index).toBe(4);
  });

  it('holds the tired pose instead of idle, without blinking', () => {
    const animator = createPetAnimator(
      { ...ANIMATIONS, tired: { loop: true, frames: [frame(12, 1400), frame(13, 1400)] } },
      options,
    );

    expect(animator.setTired(true)).toBe(true);
    animator.update(1_000); // the blink timer would fire now while idle

    expect(animator.current).toBe('tired');
    expect(animator.setTired(false)).toBe(true);
    expect(animator.current).toBe('idle');
  });

  describe('focus pose', () => {
    const WITH_POSES: SkinManifest['animations'] = {
      ...ANIMATIONS,
      tired: { loop: true, frames: [frame(12, 1400)] },
      focus: { loop: true, frames: [frame(26, 2200)] },
    };

    it('reads during a focus session, ahead of looking tired', () => {
      const animator = createPetAnimator(WITH_POSES, options);
      animator.setTired(true);

      expect(animator.setFocus(true)).toBe(true);
      expect(animator.current).toBe('focus');
      animator.setFocus(false);
      expect(animator.current).toBe('tired');
    });

    it('falls back to the tired or idle pose for skins without one', () => {
      const animator = createPetAnimator(
        { ...ANIMATIONS, tired: { loop: true, frames: [frame(12, 1400)] } },
        options,
      );
      animator.setTired(true);

      animator.setFocus(true);

      expect(animator.current).toBe('tired');
    });
  });

  describe('browsing pose', () => {
    const WITH_POSES: SkinManifest['animations'] = {
      ...ANIMATIONS,
      tired: { loop: true, frames: [frame(12, 1400)] },
      focus: { loop: true, frames: [frame(26, 2200)] },
      watch: { loop: true, frames: [frame(50, 3000)] },
    };

    it('keeps the user company with the pose for what they do, and back to idle', () => {
      const animator = createPetAnimator(WITH_POSES, options);

      expect(animator.setBrowsing('watch')).toBe(true);
      expect(animator.current).toBe('watch');
      animator.setBrowsing(null);
      expect(animator.current).toBe('idle');
    });

    it('gives way to a focus session and to tiredness', () => {
      const animator = createPetAnimator(WITH_POSES, options);
      animator.setBrowsing('watch');

      animator.setTired(true);
      expect(animator.current).toBe('tired');
      animator.setFocus(true);
      expect(animator.current).toBe('focus');
      animator.setFocus(false);
      animator.setTired(false);
      expect(animator.current).toBe('watch');
    });

    it('stays idle for a pose the skin does not have, and shows tiredness only if it can', () => {
      const animator = createPetAnimator({ ...ANIMATIONS, watch: WITH_POSES.watch }, options);

      expect(animator.setBrowsing('bob')).toBe(false);
      expect(animator.current).toBe('idle');
      animator.setBrowsing('watch');
      animator.setTired(true);
      expect(animator.current).toBe('watch');
    });
  });
});

describe('dancing', () => {
  const one = (index: number, loop = true) => ({
    loop,
    frames: [frame(index, 300)] as [ReturnType<typeof frame>],
  });
  const DANCING: SkinManifest['animations'] = {
    ...ANIMATIONS,
    tired: one(5),
    focus: one(6),
    bob: one(7),
    danceNod: one(10),
    danceSway: one(11),
    headBob: one(12),
    easeOff: one(13, false),
  };

  it('dances over the browser pose, and goes back to it', () => {
    const animator = createPetAnimator(DANCING, options);
    animator.setBrowsing('bob');

    expect(animator.setDance('danceNod')).toBe(true);
    expect(animator.current).toBe('danceNod');
    animator.setDance(null);
    expect(animator.current).toBe('bob');
  });

  it('lets focus and tiredness come before a dance', () => {
    const animator = createPetAnimator(DANCING, options);
    animator.setTired(true);
    animator.setDance('danceNod');
    expect(animator.current).toBe('tired');
    animator.setFocus(true);
    expect(animator.current).toBe('focus');
    expect(animator.setDance('headBob')).toBe(false);
    expect(animator.current).toBe('focus');
  });

  it('eases off from a dance into the head-bob, then keeps bobbing', () => {
    const animator = createPetAnimator(DANCING, options);
    animator.setDance('danceSway');

    expect(animator.setDance('headBob')).toBe(true);
    expect(animator.current).toBe('easeOff');
    animator.update(300);
    expect(animator.current).toBe('headBob');
  });

  it('bobs at once when no dance came before', () => {
    const animator = createPetAnimator(DANCING, options);

    animator.setDance('headBob');
    animator.setDance('headBob');

    expect(animator.current).toBe('headBob');
  });

  it('does not cut a hop short to ease off', () => {
    const animator = createPetAnimator(DANCING, options);
    animator.setDance('danceNod');
    animator.play('hop');

    animator.setDance('headBob');

    expect(animator.current).toBe('hop');
    animator.update(300);
    expect(animator.current).toBe('headBob');
  });

  it('bobs without easing off in a skin that has no art for it', () => {
    const { easeOff: _, ...animations } = DANCING;
    const animator = createPetAnimator(animations, options);
    animator.setDance('danceNod');

    animator.setDance('headBob');

    expect(animator.current).toBe('headBob');
  });

  it('stays idle in a skin without dances', () => {
    const animator = createPetAnimator(ANIMATIONS, options);

    animator.setDance('danceHop');

    expect(animator.current).toBe('idle');
  });
});
