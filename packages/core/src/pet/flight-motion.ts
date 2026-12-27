/**
 * The motion of a flight, as opposed to its path: wingbeats in bursts with
 * glides between, a body that bobs with the wing, and a soft sway across the
 * line of flight. All pure functions of the time since take-off, so one
 * clock can drive both the window and the wing frame and they never drift.
 */

/** One wingbeat, mid-flight: up, level, down, level. About the shimmer of a hummingbird's wing. */
export const WING_BEAT_MS = 220;
/** The first beat after take-off is this slow, and the beats of the first burst ease to WING_BEAT_MS. */
export const TAKEOFF_BEAT_MS = 330;
/** The flare before touchdown: one slow beat, wing up then level. */
export const FLARE_BEAT_MS = 330;
/** A burst is this many beats, then a glide. The first burst is the harder one. */
export const BURST_BEATS: readonly [number, number] = [4, 3];
/** The glide between two bursts, wings spread. */
export const GLIDE_MS = 500;
/** The last stretch of a flight is a glide into the landing, flare included, at least this long. */
export const LANDING_GLIDE_MS = 600;
/** Highest the body rises on a beat. */
export const BOB_PX = 6;
/** Furthest the body strays from the line of flight, to either side. */
export const SWAY_PX = 8;
/** One side-to-side swing: about a four-beat burst plus its glide. */
export const SWAY_PERIOD_MS = 1_400;
/** The bob and the sway fade in after take-off and out before touchdown over this long. */
export const RAMP_MS = 500;

/**
 * What the wings do. A beat is up, level, down, level; the flare is up, then
 * level; a glide holds the wings spread, which looks like level.
 */
export const STROKES = ['down', 'up', 'level', 'glide'] as const;
export type Stroke = (typeof STROKES)[number];

/** The four steps of a beat, in order. */
const BEAT_STEPS: readonly Stroke[] = ['up', 'level', 'down', 'level'];
/** The two steps of the flare, in order. */
const FLARE_STEPS: readonly Stroke[] = ['up', 'level'];

export interface FlightWing {
  stroke: Stroke;
  /** How far the body is lifted above the path, in px. 0 in a glide and at both ends. */
  lift: number;
  /** How far the body is off the path, across the line of flight, in px. 0 at both ends. */
  sway: number;
}

interface Segment {
  start: number;
  end: number;
  kind: 'beat' | 'flare';
}

/** The beat lengths of a burst: the first burst eases from slow to normal, later ones are even. */
function beatLengths(burst: number, beats: number): number[] {
  return Array.from({ length: beats }, (_, beat) =>
    burst === 0
      ? TAKEOFF_BEAT_MS + ((WING_BEAT_MS - TAKEOFF_BEAT_MS) * beat) / (beats - 1)
      : WING_BEAT_MS,
  );
}

/**
 * The beats of a flight that lasts `durationMs`, and the flare at its end.
 * Only whole bursts are scheduled, and only while they end before the landing
 * glide begins; the rest of the flight is one long glide.
 */
function segments(durationMs: number): Segment[] {
  const stop = durationMs - LANDING_GLIDE_MS;
  const result: Segment[] = [];
  let time = 0;
  for (let burst = 0; ; burst++) {
    const lengths = beatLengths(burst, BURST_BEATS[burst % BURST_BEATS.length] as number);
    if (time + lengths.reduce((sum, length) => sum + length, 0) > stop) break;
    for (const length of lengths) {
      result.push({ start: time, end: time + length, kind: 'beat' });
      time += length;
    }
    time += GLIDE_MS;
  }
  if (durationMs >= FLARE_BEAT_MS) {
    result.push({ start: durationMs - FLARE_BEAT_MS, end: durationMs, kind: 'flare' });
  }
  return result;
}

const smoothstep = (x: number): number => {
  const t = Math.max(0, Math.min(x, 1));
  return t * t * (3 - 2 * t);
};

/**
 * 0 at both ends of the flight, 1 in the middle, eased over RAMP_MS at each
 * end (less in a flight shorter than two ramps). Exactly 0 outside the flight.
 */
function envelopeAt(elapsedMs: number, durationMs: number): number {
  if (elapsedMs <= 0 || elapsedMs >= durationMs) return 0;
  const ramp = Math.min(RAMP_MS, durationMs / 2);
  return smoothstep(elapsedMs / ramp) * smoothstep((durationMs - elapsedMs) / ramp);
}

/**
 * The wings, the lift and the sway `elapsedMs` after take-off in a flight of
 * `durationMs`. During a beat the body rises and sinks once, highest in the
 * middle of the beat; in a glide and in the flare it rests. The lift and the
 * sway are scaled by an eased envelope, so they are exactly 0 at both ends and
 * never above their limits.
 */
export function wingAt(elapsedMs: number, durationMs: number): FlightWing {
  const envelope = envelopeAt(elapsedMs, durationMs);
  // Exactly 0 (not -0) at both ends, where the envelope is 0.
  const sway =
    envelope === 0 ? 0 : SWAY_PX * envelope * Math.sin((2 * Math.PI * elapsedMs) / SWAY_PERIOD_MS);
  const segment = segments(durationMs).find(
    (candidate) => elapsedMs >= candidate.start && elapsedMs < candidate.end,
  );
  if (!segment) return { stroke: 'glide', lift: 0, sway };
  const phase = (elapsedMs - segment.start) / (segment.end - segment.start);
  if (segment.kind === 'flare') {
    return { stroke: FLARE_STEPS[Math.floor(phase * FLARE_STEPS.length)] as Stroke, lift: 0, sway };
  }
  return {
    stroke: BEAT_STEPS[Math.floor(phase * BEAT_STEPS.length)] as Stroke,
    lift: BOB_PX * envelope * Math.sin(Math.PI * phase),
    sway,
  };
}

/**
 * Which frame of a skin's `fly` animation shows a stroke, by its position in
 * that animation (never by its place in the sheet): 0 is the wing up, 1 the
 * wing level (also the glide), 2 the wing down. A `fly` with fewer frames
 * reuses what it has: with two, the downstroke shows the level frame; with
 * one, that frame shows for every stroke. A fourth frame is not used.
 */
export function strokeFramePosition(stroke: Stroke, frameCount: number): number {
  const wanted = stroke === 'up' ? 0 : stroke === 'down' ? 2 : 1;
  return Math.min(wanted, frameCount - 1);
}
