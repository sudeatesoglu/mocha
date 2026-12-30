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

/** Whether something else has Mocha's attention, so a caw does not open its beak. */
function isBusy(moment: SoundMoment): boolean {
  return (
    moment.flying ||
    moment.ritualPose ||
    moment.asleep ||
    moment.staring ||
    KEEPS_PLAYING.includes(moment.current)
  );
}

/**
 * What a sound brings with it, if anything. A caw opens the beak (`gape`) when
 * the skin has the art for it: at once, or after the hover hop when that is
 * still playing (the caw comes 300 ms after the pointer rests, and the hop of
 * a skin may be about as long, so it finishes first). A dizzy spell or a slip,
 * a flight, a ritual pose, a stare and a napping Mocha get no gape.
 */
export function soundReaction(
  kind: SoundKind,
  moment: SoundMoment,
): 'now' | 'after-hop' | undefined {
  if (kind !== 'caw' || moment.animations.gape === undefined || isBusy(moment)) return undefined;
  return moment.current === 'hop' ? 'after-hop' : 'now';
}

/** A gape waiting for the hop to end. */
export interface PendingGape {
  readonly waiting: boolean;
  /** Starts waiting. */
  wait(): void;
  /** A new action (a pet, a press, a flight) makes it stale. */
  drop(): void;
  /**
   * Call after each animation step. Returns 'gape' once the hop is over and
   * nothing else has taken over; the wait ends then, and also when Mocha got
   * busy meanwhile.
   */
  settle(moment: SoundMoment): 'gape' | undefined;
}

export function createPendingGape(): PendingGape {
  let waiting = false;
  return {
    get waiting() {
      return waiting;
    },
    wait() {
      waiting = true;
    },
    drop() {
      waiting = false;
    },
    settle(moment) {
      if (!waiting || moment.current === 'hop') return undefined;
      waiting = false;
      return isBusy(moment) ? undefined : 'gape';
    },
  };
}
