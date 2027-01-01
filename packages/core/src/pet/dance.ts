/**
 * When Mocha dances to music (ADR-0017): a dance for each start and each new
 * track, then a light head-bob while the music goes on. Pure rules: the app
 * says what the player announced, what time it is and whether Mocha must keep
 * still. The track id is only ever compared with the one before.
 */

export const DANCES = ['danceNod', 'danceSway', 'danceHop'] as const;
export type Dance = (typeof DANCES)[number];
export type DanceMotion = Dance | 'headBob';

/** A start or a new track must hold this long, so quick skipping stays calm. */
export const DANCE_SETTLE_MS = 3_000;
/** A pause shorter than this is not a pause: a skip can flash one. */
export const DANCE_PAUSE_MS = 2_000;
export const DANCE_MIN_MS = 60_000;
export const DANCE_MAX_MS = 120_000;
/** Without a word from the player this long, it is taken to have quit. */
export const DANCE_SILENCE_MS = 15 * 60_000;

/** One announcement of the player. */
export interface Playback {
  playing: boolean;
  track?: string | undefined;
}

export interface DanceState {
  /** Whether the player last said it was playing. */
  readonly announced: boolean;
  /** Whether music counts as going on, once a start has settled. */
  readonly music: boolean;
  readonly track: string | undefined;
  /** When the player last said it was playing, and when it said it had paused. */
  readonly heardAt: number;
  readonly pausedAt: number | undefined;
  /** When the next dance is due. */
  readonly dueAt: number | undefined;
  /** When the dance under way ends. */
  readonly until: number | undefined;
  /** Which of the dances is the current one, and the track it was for. */
  readonly variant: number;
  readonly danced: { readonly track: string | undefined } | undefined;
}

export interface DanceStep {
  state: DanceState;
  /** What Mocha does now; undefined is keeping still. */
  motion: DanceMotion | undefined;
  /** When to look again if nothing is announced before. */
  nextAt: number | undefined;
}

/** Nothing known about the player. `first` picks the dance of the first track. */
export function createDanceState(first: number): DanceState {
  return {
    announced: false,
    music: false,
    track: undefined,
    heardAt: 0,
    pausedAt: undefined,
    dueAt: undefined,
    until: undefined,
    variant: first % DANCES.length,
    danced: undefined,
  };
}

/** Applies what time alone changes: a pause that held, or a player gone quiet. */
function settle(state: DanceState, now: number): DanceState {
  const paused = state.pausedAt !== undefined && now - state.pausedAt >= DANCE_PAUSE_MS;
  const silent = state.announced && now - state.heardAt >= DANCE_SILENCE_MS;
  if (!paused && !silent) return state;
  return {
    ...state,
    announced: false,
    music: false,
    pausedAt: undefined,
    dueAt: undefined,
    until: undefined,
  };
}

/** Takes in one announcement. */
export function hearPlayback(state: DanceState, playback: Playback, now: number): DanceState {
  const known = settle(state, now);
  if (!playback.playing) {
    if (!known.announced) return known;
    // Before the music counts, a pause calls the start off.
    return {
      ...known,
      announced: false,
      pausedAt: now,
      dueAt: known.music ? known.dueAt : undefined,
    };
  }
  const track = playback.track ?? known.track;
  const starting = !known.announced && !known.music;
  let dueAt = known.dueAt;
  if (starting || track !== known.track) {
    // Back on the track Mocha is already moving to: nothing new to dance for.
    const same = known.music && known.danced !== undefined && known.danced.track === track;
    dueAt = same ? undefined : now + DANCE_SETTLE_MS;
  }
  return { ...known, announced: true, track, heardAt: now, pausedAt: undefined, dueAt };
}

/**
 * What Mocha does now. While `blocked` it keeps still: a dance that comes due
 * is skipped and one under way ends, so later there is only the head-bob.
 */
export function stepDance(
  state: DanceState,
  moment: { now: number; blocked: boolean; random: () => number },
): DanceStep {
  const { now, blocked, random } = moment;
  let next = settle(state, now);
  if (next.announced && next.dueAt !== undefined && now >= next.dueAt) {
    next = { ...next, music: true, dueAt: undefined };
    if (!blocked) {
      const changed = next.danced !== undefined && next.danced.track !== next.track;
      const length = DANCE_MIN_MS + Math.floor(random() * (DANCE_MAX_MS - DANCE_MIN_MS + 1));
      next = {
        ...next,
        variant: changed ? (next.variant + 1) % DANCES.length : next.variant,
        danced: { track: next.track },
        until: now + length,
      };
    }
  }
  if (next.until !== undefined && (blocked || now >= next.until)) {
    next = { ...next, until: undefined };
  }
  let motion: DanceMotion | undefined;
  if (next.music && !blocked) {
    motion = next.until === undefined ? 'headBob' : DANCES[next.variant];
  }
  const times = [
    next.announced ? next.dueAt : undefined,
    next.announced ? next.heardAt + DANCE_SILENCE_MS : undefined,
    next.pausedAt === undefined ? undefined : next.pausedAt + DANCE_PAUSE_MS,
    next.until,
  ].filter((at) => at !== undefined);
  return { state: next, motion, nextAt: times.length > 0 ? Math.min(...times) : undefined };
}
