import { describe, expect, it } from 'vitest';
import {
  BOB_PX,
  BURST_BEATS,
  FLARE_BEAT_MS,
  GLIDE_MS,
  LANDING_GLIDE_MS,
  RAMP_MS,
  STROKES,
  type Stroke,
  SWAY_PX,
  strokeFramePosition,
  TAKEOFF_BEAT_MS,
  WING_BEAT_MS,
  wingAt,
} from './flight-motion.ts';

const DURATIONS = [1_800, 2_400, 3_100, 5_000];
const LONG = 5_000;
const STEP = 5;

/** The strokes of a flight, in order, each with the time it begins (sampled every ms). */
function timeline(duration: number): { stroke: Stroke; start: number }[] {
  const runs: { stroke: Stroke; start: number }[] = [];
  for (let t = 0; t < duration; t++) {
    const { stroke } = wingAt(t, duration);
    if (runs.at(-1)?.stroke !== stroke) runs.push({ stroke, start: t });
  }
  return runs;
}

/** Lengths of the beats (one up to the next up) before the first glide, from the 'up' starts. */
function firstBurstBeatLengths(): number[] {
  const ups = timeline(LONG).filter((run) => run.stroke === 'up');
  const starts = ups.map((run) => run.start);
  return starts.slice(0, BURST_BEATS[0]).map((start, i, all) => (all[i + 1] ?? NaN) - start);
}

describe('wingAt', () => {
  it('starts and ends exactly on the path: no lift, no sway', () => {
    for (const duration of DURATIONS) {
      expect(wingAt(0, duration)).toMatchObject({ lift: 0, sway: 0 });
      const end = wingAt(duration, duration);
      expect(end.lift).toBe(0);
      expect(end.sway).toBe(0);
      expect(Object.is(end.sway, -0)).toBe(false);
      expect(wingAt(duration * 3, duration)).toMatchObject({ lift: 0, sway: 0 });
      expect(wingAt(-50, duration)).toMatchObject({ lift: 0, sway: 0 });
    }
  });

  it('keeps the lift between 0 and the bob limit, and the sway within the sway limit', () => {
    for (const duration of DURATIONS) {
      for (let t = 0; t <= duration; t += STEP) {
        const { lift, sway } = wingAt(t, duration);
        expect(lift).toBeGreaterThanOrEqual(0);
        expect(lift).toBeLessThanOrEqual(BOB_PX);
        expect(Math.abs(sway)).toBeLessThanOrEqual(SWAY_PX);
      }
    }
  });

  it('really reaches both limits somewhere in a long flight', () => {
    let maxLift = 0;
    let maxSway = 0;
    for (let t = 0; t <= LONG; t += 1) {
      const { lift, sway } = wingAt(t, LONG);
      maxLift = Math.max(maxLift, lift);
      maxSway = Math.max(maxSway, Math.abs(sway));
    }
    expect(maxLift).toBeGreaterThan(BOB_PX * 0.9);
    expect(maxSway).toBeGreaterThan(SWAY_PX * 0.9);
  });

  it('beats in four steps: up, level, down, level', () => {
    const strokes = timeline(LONG)
      .map((run) => run.stroke)
      .slice(0, 8);
    expect(strokes).toEqual(['up', 'level', 'down', 'level', 'up', 'level', 'down', 'level']);
  });

  it('flies four beats, a glide, then three, then glides into the landing', () => {
    const runs = timeline(LONG);
    const count = (from: number, to: number) =>
      runs.filter((run) => run.stroke === 'up' && run.start >= from && run.start < to).length;
    // The first glide begins when the fourth beat has ended.
    const beats = firstBurstBeatLengths();
    const firstEnd = beats.slice(0, -1).reduce((sum, length) => sum + length, 0);
    const lastBeat = WING_BEAT_MS;
    const glideStart = firstEnd + lastBeat;
    expect(count(0, glideStart)).toBe(BURST_BEATS[0]);
    expect(wingAt(glideStart + 1, LONG).stroke).toBe('glide');
    expect(wingAt(glideStart + GLIDE_MS - 1, LONG).stroke).toBe('glide');
    const second = glideStart + GLIDE_MS;
    expect(wingAt(second + 1, LONG).stroke).toBe('up');
    const secondEnd = second + BURST_BEATS[1] * WING_BEAT_MS;
    expect(count(second, secondEnd)).toBe(BURST_BEATS[1]);
    expect(wingAt(secondEnd + 1, LONG).stroke).toBe('glide');
  });

  it('eases the beats of the first burst from the slow take-off beat to the normal one', () => {
    const lengths = firstBurstBeatLengths().slice(0, -1);
    expect(lengths[0]).toBeGreaterThanOrEqual(TAKEOFF_BEAT_MS - 2);
    expect(lengths[0]).toBeLessThanOrEqual(TAKEOFF_BEAT_MS + 2);
    for (let i = 1; i < lengths.length; i++) {
      expect(lengths[i] as number).toBeLessThan((lengths[i - 1] as number) - 5);
    }
    expect(lengths.at(-1) as number).toBeGreaterThan(WING_BEAT_MS);
    // The beats of the second burst are the normal length.
    const ups = timeline(LONG)
      .filter((run) => run.stroke === 'up')
      .map((run) => run.start);
    const second = ups.slice(BURST_BEATS[0], BURST_BEATS[0] + BURST_BEATS[1]);
    const length = (second[1] as number) - (second[0] as number);
    expect(length).toBeGreaterThanOrEqual(WING_BEAT_MS - 2);
    expect(length).toBeLessThanOrEqual(WING_BEAT_MS + 2);
  });

  it('ends the flight with a glide, then one slow flare: wing up, then level', () => {
    for (const duration of DURATIONS) {
      const runs = timeline(duration);
      expect(runs.at(-2)).toMatchObject({ stroke: 'up' });
      expect(runs.at(-1)).toMatchObject({ stroke: 'level' });
      const up = runs.at(-2)?.start as number;
      expect(duration - up).toBeGreaterThanOrEqual(FLARE_BEAT_MS - 2);
      expect(duration - up).toBeLessThanOrEqual(FLARE_BEAT_MS + 2);
      expect((runs.at(-1)?.start as number) - up).toBeGreaterThanOrEqual(FLARE_BEAT_MS / 2 - 2);
      // A glide comes before it, for what is left of the landing glide.
      expect(runs.at(-3)).toMatchObject({ stroke: 'glide' });
      expect(duration - (runs.at(-3)?.start as number)).toBeGreaterThanOrEqual(LANDING_GLIDE_MS);
      // The wing does not lift the body in the flare.
      expect(wingAt(up + 10, duration).lift).toBe(0);
    }
  });

  it('only flaps whole bursts of three or four beats before the flare', () => {
    for (const duration of DURATIONS) {
      const runs = timeline(duration);
      const body = runs.slice(0, -2); // without the flare
      let beats = 0;
      const bursts: number[] = [];
      for (const run of body) {
        if (run.stroke === 'up') beats++;
        if (run.stroke === 'glide' && beats > 0) {
          bursts.push(beats);
          beats = 0;
        }
      }
      expect(bursts.length).toBeGreaterThan(0);
      for (const count of bursts) expect([3, 4]).toContain(count);
    }
  });

  it('is only a glide, then the flare, in a flight too short for a burst', () => {
    expect(timeline(800).map((run) => run.stroke)).toEqual(['glide', 'up', 'level']);
    // Shorter than the flare itself: no flare, and the body stays on the path.
    expect(wingAt(100, 200)).toMatchObject({ stroke: 'glide', lift: 0 });
  });

  it('eases the bob and the sway in over the ramp, and out again, and is full between', () => {
    const duration = LONG;
    // The envelope is smooth: no jump larger than a pixel between two milliseconds.
    for (let t = 1; t <= duration; t++) {
      const a = wingAt(t - 1, duration);
      const b = wingAt(t, duration);
      expect(Math.abs(b.sway - a.sway)).toBeLessThan(1);
    }
    // Early on the sway is a small part of the limit; by the end of the ramp it is not.
    const swayPeak = (from: number, to: number) => {
      let peak = 0;
      for (let t = from; t <= to; t++) peak = Math.max(peak, Math.abs(wingAt(t, duration).sway));
      return peak;
    };
    expect(swayPeak(0, RAMP_MS / 5)).toBeLessThan(SWAY_PX * 0.25);
    expect(swayPeak(duration - RAMP_MS / 5, duration)).toBeLessThan(SWAY_PX * 0.25);
    expect(swayPeak(RAMP_MS, duration - RAMP_MS)).toBeGreaterThan(SWAY_PX * 0.9);
    // Right at the ends it is exactly 0.
    expect(wingAt(0, duration).sway).toBe(0);
    expect(wingAt(duration, duration).sway).toBe(0);
    // In a flight shorter than two ramps the ramps shrink, so it still reaches 0 at the end.
    expect(wingAt(300, 300).sway).toBe(0);
    expect(wingAt(150, 300).sway).not.toBe(0);
  });

  it('has no lift in a glide', () => {
    for (let t = 0; t <= LONG; t += STEP) {
      const wing = wingAt(t, LONG);
      if (wing.stroke === 'glide') expect(wing.lift).toBe(0);
    }
  });

  it('lifts the body once per beat, highest in the middle of the beat', () => {
    const duration = LONG;
    const second = timeline(duration).filter((run) => run.stroke === 'up')[BURST_BEATS[0]];
    const start = (second as { start: number }).start;
    const at = (phase: number) => wingAt(start + phase * WING_BEAT_MS, duration).lift;
    expect(at(0.25)).toBeGreaterThan(at(0.05));
    expect(at(0.5)).toBeGreaterThan(at(0.25));
    expect(at(0.75)).toBeLessThan(at(0.5));
    expect(at(0.95)).toBeLessThan(at(0.75));
  });
});

describe('STROKES', () => {
  it('lists the four strokes', () => {
    expect([...STROKES]).toEqual(['down', 'up', 'level', 'glide']);
  });
});

describe('strokeFramePosition', () => {
  it('picks up, level (and glide) and down by position in the fly animation', () => {
    for (const count of [3, 4]) {
      expect(strokeFramePosition('up', count)).toBe(0);
      expect(strokeFramePosition('level', count)).toBe(1);
      expect(strokeFramePosition('glide', count)).toBe(1);
      expect(strokeFramePosition('down', count)).toBe(2);
    }
  });

  it('shows the level frame for the downstroke when fly has two frames', () => {
    expect(strokeFramePosition('up', 2)).toBe(0);
    expect(strokeFramePosition('level', 2)).toBe(1);
    expect(strokeFramePosition('glide', 2)).toBe(1);
    expect(strokeFramePosition('down', 2)).toBe(1);
  });

  it('shows the one frame for every stroke when fly has one frame', () => {
    for (const stroke of STROKES) expect(strokeFramePosition(stroke, 1)).toBe(0);
  });
});
