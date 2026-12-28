import type { AnimationName, SkinManifest } from '@mocha/core';
import type { SoundKind } from '../shared/sounds.ts';

/** What Mocha is doing when a sound arrives. */
export interface SoundMoment {
  /** The animations of the loaded skin. */
  animations: SkinManifest['animations'];
  /** The animation playing now. */
  current: AnimationName;
  /** In a flight to a new perch. */
  flying: boolean;
  /** A ritual pose is showing. */
  ritualPose: boolean;
  /** Paused or napping: Mocha does not react. */
  asleep: boolean;
  /** A stare or startle is on (the hold is active). */
  staring: boolean;
}

/** Reactions that are not cut short by a caw: a dizzy spell and a slip are bigger than a beak opening. */
const KEEPS_PLAYING: readonly AnimationName[] = ['dizzy', 'slip'];

/**
 * The animation a sound brings with it, if any. A caw opens the beak (`gape`)
 * when the skin has the art for it. The caw comes a moment after the pointer
 * rested on Mocha, usually just as the petting hop ends, so a hop gives way to
 * the gape; a dizzy spell or a slip, a flight, a ritual pose, a stare and a
 * napping Mocha do not. Anything else makes no animation.
 */
export function soundReaction(kind: SoundKind, moment: SoundMoment): 'gape' | undefined {
  if (kind !== 'caw' || moment.animations.gape === undefined) return undefined;
  if (moment.flying || moment.ritualPose || moment.asleep || moment.staring) return undefined;
  return KEEPS_PLAYING.includes(moment.current) ? undefined : 'gape';
}
