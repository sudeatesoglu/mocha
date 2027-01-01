import { describe, expect, it } from 'vitest';
import {
  createDanceState,
  DANCE_MAX_MS,
  DANCE_MIN_MS,
  DANCE_SILENCE_MS,
  DANCES,
  type DanceMotion,
  hearPlayback,
  stepDance,
} from './dance.ts';

/** A player and a clock: times are in milliseconds from the start. */
function scene(first = 0, random = () => 0) {
  let state = createDanceState(first);
  let nextAt: number | undefined;
  const step = (now: number, blocked = false): DanceMotion | undefined => {
    const result = stepDance(state, { now, blocked, random });
    state = result.state;
    nextAt = result.nextAt;
    return result.motion;
  };
  return {
    step,
    play(now: number, track?: string) {
      state = hearPlayback(state, { playing: true, track }, now);
    },
    pause(now: number) {
      state = hearPlayback(state, { playing: false }, now);
    },
    get nextAt() {
      return nextAt;
    },
    /** Plays `track` from `at` and returns what Mocha does once it has settled. */
    settled(at: number, track: string) {
      state = hearPlayback(state, { playing: true, track }, at);
      return step(at + 3_000);
    },
  };
}

describe('dance rules', () => {
  it('keeps still and has nothing to wait for while nothing is announced', () => {
    const player = scene();

    expect(player.step(0)).toBeUndefined();
    expect(player.nextAt).toBeUndefined();
    player.pause(10);
    expect(player.step(20)).toBeUndefined();
  });

  it('dances once the music has played for 3 s', () => {
    const player = scene();
    player.play(0, 'a');

    expect(player.step(2_999)).toBeUndefined();
    expect(player.nextAt).toBe(3_000);
    expect(player.step(3_000)).toBe('danceNod');
  });

  it('starts with the dance it is given, whatever the number', () => {
    expect(scene(1).settled(0, 'a')).toBe('danceSway');
    expect(scene(5).settled(0, 'a')).toBe('danceHop');
  });

  it('dances 60 to 120 s, then bobs its head', () => {
    const shortest = scene();
    shortest.settled(0, 'a');
    expect(shortest.nextAt).toBe(3_000 + DANCE_MIN_MS);
    expect(shortest.step(3_000 + DANCE_MIN_MS - 1)).toBe('danceNod');
    expect(shortest.step(3_000 + DANCE_MIN_MS)).toBe('headBob');

    const longest = scene(0, () => 0.999_999_9);
    longest.settled(0, 'a');
    expect(longest.step(3_000 + DANCE_MAX_MS - 1)).toBe('danceNod');
    expect(longest.step(3_000 + DANCE_MAX_MS)).toBe('headBob');
  });

  it('does not restart or stretch a dance when the same state is announced again', () => {
    const player = scene();
    player.settled(0, 'a');
    player.play(30_000, 'a');
    player.play(30_100);

    expect(player.step(3_000 + DANCE_MIN_MS)).toBe('headBob');
  });

  it('brings the next dance for each new track, and comes round again', () => {
    const player = scene();

    const seen = ['a', 'b', 'c', 'd'].map((track, i) => player.settled(i * 10_000, track));

    expect(seen).toEqual([...DANCES, 'danceNod']);
  });

  it('dances on after a new track for its own full time', () => {
    const player = scene();
    player.settled(0, 'a');
    player.settled(50_000, 'b');

    expect(player.step(53_000 + DANCE_MIN_MS - 1)).toBe('danceSway');
    expect(player.step(53_000 + DANCE_MIN_MS)).toBe('headBob');
  });

  it('changes nothing while tracks are skipped through quickly', () => {
    const player = scene();
    player.settled(0, 'a');
    for (let i = 1; i <= 10; i++) {
      player.play(10_000 + i * 1_000, `skip-${i}`);
      expect(player.step(10_000 + i * 1_000)).toBe('danceNod');
    }

    expect(player.step(22_999)).toBe('danceNod');
    expect(player.step(23_000)).toBe('danceSway');
  });

  it('keeps the dance when a skip goes back to the track it was for', () => {
    const player = scene();
    player.settled(0, 'a');
    player.play(10_000, 'b');
    player.play(11_000, 'a');

    expect(player.step(3_000 + DANCE_MIN_MS)).toBe('headBob');
  });

  it('ignores a pause that a skip flashes', () => {
    const player = scene();
    player.settled(0, 'a');
    player.play(10_000, 'b');
    player.pause(10_100);
    expect(player.step(10_200)).toBe('danceNod');
    expect(player.nextAt).toBe(12_100);
    player.play(10_300, 'b');

    expect(player.step(13_000)).toBe('danceSway');
  });

  it('stops once a pause has held for 2 s', () => {
    const player = scene();
    player.settled(0, 'a');
    player.pause(10_000);
    player.pause(10_500);

    expect(player.step(11_999)).toBe('danceNod');
    expect(player.step(12_000)).toBeUndefined();
    expect(player.nextAt).toBeUndefined();
  });

  it('calls a start off when the music pauses before it settled', () => {
    const player = scene();
    player.play(0, 'a');
    player.pause(1_000);

    expect(player.step(3_000)).toBeUndefined();
    player.play(3_500, 'a');
    expect(player.step(6_499)).toBeUndefined();
    expect(player.step(6_500)).toBe('danceNod');
  });

  it('dances the same dance again when the same track is played after a pause', () => {
    const player = scene();
    player.settled(0, 'a');
    player.pause(10_000);

    // No step in between: the held pause is seen when the player speaks again.
    expect(player.settled(60_000, 'a')).toBe('danceNod');
    expect(player.nextAt).toBe(63_000 + DANCE_MIN_MS);
  });

  it('takes a message without a track id to be about the same track', () => {
    const player = scene();
    player.play(0);
    expect(player.step(3_000)).toBe('danceNod');
    player.play(10_000);

    expect(player.step(3_000 + DANCE_MIN_MS)).toBe('headBob');
  });

  it('stops 15 minutes after the last word from a player that quit', () => {
    const player = scene();
    player.settled(0, 'a');
    player.play(100_000, 'a');
    const last = 100_000 + DANCE_SILENCE_MS;

    expect(player.step(last - 1)).toBe('headBob');
    expect(player.nextAt).toBe(last);
    expect(player.step(last)).toBeUndefined();
    expect(player.settled(last + 1_000, 'a')).toBe('danceNod');
  });

  it('skips a dance that comes due while Mocha must keep still', () => {
    const player = scene();
    player.play(0, 'a');

    expect(player.step(3_000, true)).toBeUndefined();
    expect(player.step(4_000)).toBe('headBob');
  });

  it('ends a dance that is interrupted and does not resume it', () => {
    const player = scene();
    player.settled(0, 'a');

    expect(player.step(10_000, true)).toBeUndefined();
    expect(player.step(11_000)).toBe('headBob');
    // The next track brings the next dance as usual.
    expect(player.settled(20_000, 'b')).toBe('danceSway');
  });
});
