/**
 * The motion of a flight, as opposed to its path: wingbeats in bursts with
 * glides between, a body that bobs with the wing, and a soft sway across the
 * line of flight. All pure functions of the time since take-off, so one
 * clock can drive both the window and the wing frame and they never drift.
 */

/** One wingbeat: a downstroke, then an upstroke. */
export const WING_BEAT_MS = 220;
/** A burst is this many beats, alternating, then a glide. The first burst is the harder one. */
export const BURST_BEATS: readonly [number, number] = [4, 3];
/** The glide between two bursts, wings spread. */
export const GLIDE_MS = 500;
/** The last stretch of a flight is a glide into the landing, at least this long. */
export const LANDING_GLIDE_MS = 600;
/** Highest the body rises on a downstroke. */
export const BOB_PX = 6;
/** Furthest the body strays from the line of flight, to either side. */
export const SWAY_PX = 8;
/** One side-to-side swing: about a four-beat burst plus its glide. */
export const SWAY_PERIOD_MS = 1_400;

/** What the wings do: down and up are the two halves of a beat; glide holds them spread. */
export const STROKES = ['down', 'up', 'glide'] as const;
export type Stroke = (typeof STROKES)[number];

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
  kind: 'beat' | 'glide';
}

/**
 * The beats and glides of a flight that lasts `durationMs`. Only whole
 * bursts are scheduled, and only while they end before the landing glide
 * begins; the rest of the flight is one long glide.
 */
function segments(durationMs: number): Segment[] {
  const stop = durationMs - LANDING_GLIDE_MS;
  const result: Segment[] = [];
  let time = 0;
  for (let burst = 0; ; burst++) {
    const beats = BURST_BEATS[burst % BURST_BEATS.length] as number;
    if (time + beats * WING_BEAT_MS > stop) break;
    for (let beat = 0; beat < beats; beat++) {
      result.push({ start: time, end: time + WING_BEAT_MS, kind: 'beat' });
      time += WING_BEAT_MS;
    }
    result.push({ start: time, end: time + GLIDE_MS, kind: 'glide' });
    time += GLIDE_MS;
  }
  return result;
}

/**
 * The wings, the lift and the sway `elapsedMs` after take-off in a flight of
 * `durationMs`. During a downstroke the body rises, and it is highest as the
 * wing turns from down to up; it sinks on the upstroke and rests in a glide.
 * Lift and sway are scaled by sin(pi * t), so they are 0 at both ends and
 * never above their limits.
 */
export function wingAt(elapsedMs: number, durationMs: number): FlightWing {
  const t = Math.max(0, Math.min(elapsedMs / durationMs, 1));
  const envelope = t <= 0 || t >= 1 ? 0 : Math.sin(Math.PI * t);
  // Exactly 0 (not -0) at both ends, where the envelope is 0.
  const sway =
    envelope === 0 ? 0 : SWAY_PX * envelope * Math.sin((2 * Math.PI * elapsedMs) / SWAY_PERIOD_MS);
  const beat = segments(durationMs).find(
    (segment) => segment.kind === 'beat' && elapsedMs >= segment.start && elapsedMs < segment.end,
  );
  if (!beat) return { stroke: 'glide', lift: 0, sway };
  const phase = (elapsedMs - beat.start) / WING_BEAT_MS;
  return {
    stroke: phase < 0.5 ? 'down' : 'up',
    lift: BOB_PX * envelope * Math.sin(Math.PI * phase),
    sway,
  };
}

/**
 * Which frame of a skin's `fly` animation shows a stroke, by its position in
 * that animation (never by its place in the sheet): 0 is the wing up, 1 the
 * wing down, the last one the wings spread. A `fly` with fewer frames reuses
 * what it has: a single frame shows for every stroke.
 */
export function strokeFramePosition(stroke: Stroke, frameCount: number): number {
  const last = frameCount - 1;
  if (stroke === 'glide') return last;
  return Math.min(stroke === 'up' ? 0 : 1, last);
}
