import type { AnimationName, SkinFrame, SkinManifest, StareKind } from '@mocha/core';

/** Whether the skin has the art for a stare or a startle, so main may ask for one. */
export function canStare(animations: SkinManifest['animations']): boolean {
  return animations.stare !== undefined || animations.startle !== undefined;
}

const REACTIONS: readonly AnimationName[] = ['hop', 'dizzy', 'slip', 'gape'];

/** Whether the animation is one of Mocha's reactions to the pointer (a pet, a spell, a slip, a caw). */
export function isReaction(name: AnimationName): boolean {
  return REACTIONS.includes(name);
}

export interface StareHold {
  /** The frame to hold while a stare shows, or undefined when none does. */
  readonly frame: SkinFrame | undefined;
  /** True from the start of a stare until its end. */
  readonly active: boolean;
  /**
   * Begins a stare; returns the animation to play for it (none when the
   * change is instant: the last frame shows at once), or false if the skin
   * has no art for it. A skin with only one of the two shows that one.
   */
  start(kind: StareKind, instant: boolean): AnimationName | undefined | false;
  /** Call after the animator moved on: once the one-shot is over, its last frame is held. */
  settle(playing: AnimationName): void;
  /** Lets go of the frame. */
  end(): void;
}

/**
 * A stare is a one-shot that main ends a second or two later, but a one-shot
 * returns to the base pose by itself; this keeps Mocha looking at the user,
 * on the last frame of the animation, until main says it is over.
 */
export function createStareHold(animations: SkinManifest['animations']): StareHold {
  let kind: 'stare' | 'startle' | undefined;
  let held: SkinFrame | undefined;

  const lastFrame = (name: 'stare' | 'startle') => animations[name]?.frames.at(-1);

  return {
    get frame() {
      return held;
    },
    get active() {
      return kind !== undefined;
    },
    start(wanted, instant) {
      // A skin with only one of the two shows that one for either.
      const name = animations[wanted] ? wanted : wanted === 'stare' ? 'startle' : 'stare';
      if (!animations[name]) return false;
      kind = name;
      held = undefined;
      if (instant) {
        held = lastFrame(name);
        return undefined;
      }
      return name;
    },
    settle(playing) {
      if (kind === undefined || held !== undefined || playing === kind) return;
      held = lastFrame(kind);
    },
    end() {
      kind = undefined;
      held = undefined;
    },
  };
}
