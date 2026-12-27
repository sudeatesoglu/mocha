import { describe, expect, it } from 'vitest';
import {
  BOB_PX,
  BURST_BEATS,
  GLIDE_MS,
  LANDING_GLIDE_MS,
  type Stroke,
  SWAY_PX,
  strokeFramePosition,
  WING_BEAT_MS,
  wingAt,
} from './flight-motion.ts';

const DURATIONS = [1_500, 2_400, 3_100, 5_000];
const STEP = 5;

/** Length in beats of every burst (beats between two glides) of a flight. */
function bursts(duration: number): number[] {
  const runs: number[] = [];
  let beats = 0;
  let before: Stroke = 'glide';
  for (let t = 0; t <= duration; t += STEP) {
    const { stroke } = wingAt(t, duration);
    // A beat starts every time the wing turns to a downstroke.
    if (stroke === 'down' && before !== 'down') beats++;
    if (stroke === 'glide' && beats > 0) {
      runs.push(beats);
      beats = 0;
    }
    before = stroke;
  }
  return runs;
}

describe('wingAt', () => {
  it('starts and ends exactly on the path: no lift, no sway', () => {
    for (const duration of DURATIONS) {
      expect(wingAt(0, duration)).toMatchObject({ lift: 0, sway: 0 });
      const end = wingAt(duration, duration);
      expect(end.lift).toBe(0);
      expect(end.sway).toBe(0);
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
    for (let t = 0; t <= 5_000; t += 1) {
      const { lift, sway } = wingAt(t, 5_000);
      maxLift = Math.max(maxLift, lift);
      maxSway = Math.max(maxSway, Math.abs(sway));
    }
    expect(maxLift).toBeGreaterThan(BOB_PX * 0.9);
    expect(maxSway).toBeGreaterThan(SWAY_PX * 0.9);
  });

  it('flies the first burst with four beats, then a glide, then three', () => {
    // Beats of the first burst: down then up, four times, from take-off.
    for (let beat = 0; beat < BURST_BEATS[0]; beat++) {
      const start = beat * WING_BEAT_MS;
      expect(wingAt(start + 1, 5_000).stroke).toBe('down');
      expect(wingAt(start + WING_BEAT_MS * 0.75, 5_000).stroke).toBe('up');
    }
    const glideStart = BURST_BEATS[0] * WING_BEAT_MS;
    expect(wingAt(glideStart + 1, 5_000).stroke).toBe('glide');
    expect(wingAt(glideStart + GLIDE_MS - 1, 5_000).stroke).toBe('glide');
    const second = glideStart + GLIDE_MS;
    expect(wingAt(second + 1, 5_000).stroke).toBe('down');
    const secondEnd = second + BURST_BEATS[1] * WING_BEAT_MS;
    expect(wingAt(secondEnd - 1, 5_000).stroke).toBe('up');
    expect(wingAt(secondEnd + 1, 5_000).stroke).toBe('glide');
  });

  it('only ever flaps whole bursts of three or four beats', () => {
    for (const duration of DURATIONS) {
      const runs = bursts(duration);
      expect(runs.length).toBeGreaterThan(0);
      for (const beats of runs) expect([3, 4]).toContain(beats);
    }
  });

  it('glides into the landing for at least the landing glide', () => {
    for (const duration of DURATIONS) {
      for (let t = duration - LANDING_GLIDE_MS; t <= duration; t += STEP) {
        expect(wingAt(t, duration).stroke).toBe('glide');
      }
    }
  });

  it('keeps the wing and the body in phase: rising on a downstroke, sinking on an upstroke', () => {
    const duration = 5_000;
    const beatStart = WING_BEAT_MS * 4 + GLIDE_MS; // second burst, first beat
    const at = (phase: number) => wingAt(beatStart + phase * WING_BEAT_MS, duration);
    // Down: lift grows. Up: lift shrinks. The peak is where the stroke turns.
    expect(at(0.1).stroke).toBe('down');
    expect(at(0.2).lift).toBeGreaterThan(at(0.1).lift);
    expect(at(0.4).lift).toBeGreaterThan(at(0.2).lift);
    expect(at(0.6).stroke).toBe('up');
    expect(at(0.7).lift).toBeLessThan(at(0.6).lift);
    expect(at(0.9).lift).toBeLessThan(at(0.7).lift);
    expect(at(0.5).lift).toBeGreaterThanOrEqual(at(0.45).lift);
    expect(at(0.5).lift).toBeGreaterThanOrEqual(at(0.55).lift);
  });

  it('has no lift in a glide', () => {
    for (let t = 0; t <= 5_000; t += STEP) {
      const wing = wingAt(t, 5_000);
      if (wing.stroke === 'glide') expect(wing.lift).toBe(0);
    }
  });
});

describe('strokeFramePosition', () => {
  it('picks up, down and spread by position in the fly animation', () => {
    expect(strokeFramePosition('up', 4)).toBe(0);
    expect(strokeFramePosition('down', 4)).toBe(1);
    expect(strokeFramePosition('glide', 4)).toBe(3);
  });

  it('reuses the frames it has when fly is shorter', () => {
    expect(strokeFramePosition('up', 2)).toBe(0);
    expect(strokeFramePosition('down', 2)).toBe(1);
    expect(strokeFramePosition('glide', 2)).toBe(1);
    for (const stroke of ['up', 'down', 'glide'] as const) {
      expect(strokeFramePosition(stroke, 1)).toBe(0);
    }
  });
});
