import type { BrowsingPose } from '../browsing/browsing-pose.ts';
import type { AnimationName, SkinFrame, SkinManifest } from '../skin/skin-manifest.ts';
import { createAnimationPlayer } from './animation-player.ts';
import { createBlinkTimer } from './blink-timer.ts';
import type { DanceMotion } from './dance.ts';

export interface PetAnimatorOptions {
  /** Shortest and longest pause between blinks. */
  blinkMinMs?: number;
  blinkMaxMs?: number;
  /** Returns a number in [0, 1). Pass Math.random in the app. */
  random: () => number;
}

export interface PetAnimator {
  readonly current: AnimationName;
  readonly frame: SkinFrame;
  /** Plays an animation (see AnimationPlayer.play). Returns true if the frame changed. */
  play(name: AnimationName): boolean;
  /** Advances by `stepMs`. Returns true if the frame changed. */
  update(stepMs: number): boolean;
  /** Holds the skin's tired pose instead of idle. Returns true if the frame changed. */
  setTired(tired: boolean): boolean;
  /**
   * Holds the skin's focus pose during a focus session, ahead of the tired
   * pose: a tired Mocha that is focusing still reads. Returns true if the
   * frame changed.
   */
  setFocus(focusing: boolean): boolean;
  /**
   * Dances or bobs its head to music, or neither. Focus and tiredness come
   * first; a dance shows over the browser pose. Going from a dance to the
   * head-bob eases off. Returns true if the frame changed.
   */
  setDance(motion: DanceMotion | null): boolean;
  /**
   * Keeps the user company in the browser with the pose for what they do
   * there, or none. Focus, tiredness and dancing come first: a tired Mocha
   * shows it whatever the user is doing. Returns true if the frame changed.
   */
  setBrowsing(pose: BrowsingPose | null): boolean;
}

/**
 * Mocha's animation behavior: idle by default, blinking now and then while
 * idle, and one-shot animations (like a hop) on request. While tired, it
 * holds the tired pose instead of idle, which has its own slow blinks.
 */
export function createPetAnimator(
  animations: SkinManifest['animations'],
  { blinkMinMs = 2_500, blinkMaxMs = 6_000, random }: PetAnimatorOptions,
): PetAnimator {
  const player = createAnimationPlayer(animations);
  const blink = createBlinkTimer({ minMs: blinkMinMs, maxMs: blinkMaxMs, random });
  const canBlink = animations.blink !== undefined;
  let tired = false;
  let focusing = false;
  let browsing: BrowsingPose | null = null;
  let dance: DanceMotion | null = null;

  /** The pose held between other animations, from the ones the skin has. */
  function applyBase(): boolean {
    blink.reset();
    if (focusing && animations.focus) return player.setBase('focus');
    if (tired && animations.tired) return player.setBase('tired');
    if (dance && animations[dance]) return player.setBase(dance);
    if (browsing && animations[browsing]) return player.setBase(browsing);
    return player.setBase('idle');
  }

  return {
    get current() {
      return player.current;
    },
    get frame() {
      return player.frame;
    },

    play(name) {
      const changed = player.play(name);
      // The blink countdown only runs while idle; start a fresh wait after.
      if (player.current !== 'idle') blink.reset();
      return changed;
    },

    setTired(next) {
      tired = next;
      return applyBase();
    },

    setFocus(next) {
      focusing = next;
      return applyBase();
    },

    setDance(next) {
      const settling = next === 'headBob' && dance !== null && dance !== 'headBob';
      dance = next;
      const changed = applyBase();
      // Only out of a dance that was showing: a hop or a held pose goes on.
      if (settling && player.current === 'headBob' && animations.easeOff) {
        player.play('easeOff');
        return true;
      }
      return changed;
    },

    setBrowsing(next) {
      browsing = next;
      return applyBase();
    },

    update(stepMs) {
      if (player.current === 'idle' && canBlink && blink.update(stepMs)) {
        // Start the blink on its first frame; it advances from the next step.
        return player.play('blink');
      }
      return player.update(stepMs);
    },
  };
}
