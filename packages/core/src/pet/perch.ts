import { type Stroke, wingAt } from './flight-motion.ts';

/** A point on the screen, in pixels. For a window it is the top-left corner. */
export interface PerchPoint {
  x: number;
  y: number;
}

/** A rectangle on the screen, for example the work area of a display. */
export interface PerchArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Returns a number in [0, 1). Injected so tests can be deterministic. */
export type PerchRandom = () => number;

/** Gap kept between a perch and the edge of the work area. */
export const PERCH_MARGIN = 16;
/** Spots along the bottom edge and the two side edges, as fractions of the edge. */
export const PERCH_EDGE_STOPS: readonly number[] = [0.25, 0.5, 0.75];
/** A new perch must be at least this many window sizes away from the current one. */
export const PERCH_MIN_MOVE_SIZES = 1.5;
/** Chance that a flight goes home, when home is a usable spot. */
export const HOME_CHANCE = 1 / 4;

export const MIN_FLIGHT_DELAY_MS = 20 * 60_000;
export const MAX_FLIGHT_DELAY_MS = 40 * 60_000;

// Slow on purpose: a flight is a glide with a few wing beats, not a dash. Even the
// shortest one is long enough for the first burst of beats and the landing glide.
export const MIN_FLIGHT_MS = 1_800;
export const MAX_FLIGHT_MS = 5_000;
/** Time added per pixel of distance, on top of the minimum. */
export const FLIGHT_MS_PER_PX = 2;
/** How high the arc is lifted, as a fraction of the distance flown. */
export const ARC_LIFT_RATIO = 0.3;
/** The arc never lifts more than this, so a long flight stays on screen. */
export const MAX_ARC_LIFT_PX = 160;

/** Moves a square window of `size` so it lies fully inside `area`. */
function clampToArea(position: PerchPoint, size: number, area: PerchArea): PerchPoint {
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
  return {
    x: clamp(position.x, area.x, area.x + area.width - size),
    y: clamp(position.y, area.y, area.y + area.height - size),
  };
}

const samePoint = (a: PerchPoint, b: PerchPoint) => a.x === b.x && a.y === b.y;
const distance = (a: PerchPoint, b: PerchPoint) => Math.hypot(a.x - b.x, a.y - b.y);

/** The corners, then spots along the bottom and the side edges. Duplicates dropped. */
function candidateSpots(area: PerchArea, size: number): PerchPoint[] {
  const left = area.x + PERCH_MARGIN;
  const top = area.y + PERCH_MARGIN;
  const right = area.x + area.width - size - PERCH_MARGIN;
  const bottom = area.y + area.height - size - PERCH_MARGIN;
  const spots: PerchPoint[] = [
    { x: left, y: top },
    { x: right, y: top },
    { x: left, y: bottom },
    { x: right, y: bottom },
  ];
  for (const stop of PERCH_EDGE_STOPS) {
    spots.push({ x: left + (right - left) * stop, y: bottom });
    spots.push({ x: left, y: top + (bottom - top) * stop });
    spots.push({ x: right, y: top + (bottom - top) * stop });
  }
  const fitted: PerchPoint[] = [];
  for (const spot of spots) {
    const inside = clampToArea(spot, size, area);
    if (!fitted.some((other) => samePoint(other, inside))) fitted.push(inside);
  }
  return fitted;
}

/**
 * Picks where Mocha lands next, or undefined if no spot qualifies.
 *
 * The spots are the corners and points along the bottom and side edges of
 * `area`, always fully inside it. A spot too close to `current`, or with the
 * cursor on it, is skipped. When `home` (where the user last put Mocha) is
 * inside the area and qualifies, a flight goes there one time in four.
 */
export function choosePerch(
  area: PerchArea,
  size: number,
  current: PerchPoint,
  cursor: PerchPoint,
  home: PerchPoint | undefined,
  rng: PerchRandom,
): PerchPoint | undefined {
  const minMove = size * PERCH_MIN_MOVE_SIZES;
  const qualifies = (spot: PerchPoint) =>
    distance(spot, current) >= minMove &&
    !(
      cursor.x >= spot.x &&
      cursor.x < spot.x + size &&
      cursor.y >= spot.y &&
      cursor.y < spot.y + size
    );

  if (home && samePoint(clampToArea(home, size, area), home) && qualifies(home)) {
    if (rng() < HOME_CHANCE) return home;
  }
  const spots = candidateSpots(area, size).filter(qualifies);
  const pick = spots[Math.min(Math.floor(rng() * spots.length), spots.length - 1)];
  return pick;
}

/** How long Mocha stays on a perch before the next flight, in ms (uniform). */
export function nextFlightDelay(rng: PerchRandom): number {
  return MIN_FLIGHT_DELAY_MS + rng() * (MAX_FLIGHT_DELAY_MS - MIN_FLIGHT_DELAY_MS);
}

/** Slow start, fast middle, slow end. `t` is in [0, 1]. */
function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

/**
 * Where Mocha is at time `t` (0 = take-off, 1 = landing) on a gentle arc from
 * `from` to `to`: a quadratic Bezier whose control point sits above the middle
 * of the straight line, eased so the flight starts and ends softly. `t` outside
 * [0, 1] is clamped. The arc can rise above `area`; the caller keeps the window
 * on screen.
 */
export function flightPath(from: PerchPoint, to: PerchPoint, t: number): PerchPoint {
  const eased = easeInOut(Math.max(0, Math.min(t, 1)));
  const lift = Math.min(distance(from, to) * ARC_LIFT_RATIO, MAX_ARC_LIFT_PX);
  const control = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 - lift };
  const rest = 1 - eased;
  return {
    x: rest * rest * from.x + 2 * rest * eased * control.x + eased * eased * to.x,
    y: rest * rest * from.y + 2 * rest * eased * control.y + eased * eased * to.y,
  };
}

/** How long a flight takes in ms: longer for longer distances, within a range. */
export function flightDuration(from: PerchPoint, to: PerchPoint): number {
  return Math.max(
    MIN_FLIGHT_MS,
    Math.min(MIN_FLIGHT_MS + distance(from, to) * FLIGHT_MS_PER_PX, MAX_FLIGHT_MS),
  );
}

/** One frame of a flight: where the window goes, what the wings do, and whether it has landed. */
export interface FlightFrame {
  position: PerchPoint;
  stroke: Stroke;
  landed: boolean;
}

/**
 * The frame `elapsedMs` after take-off: a point on the flight path, with the
 * bob and the sway of the wingbeats added, rounded to whole pixels (a window
 * cannot sit between pixels) and clamped to `area`, so
 * even the top of the arc never carries the window off the screen.
 */
export function flightFrame(
  from: PerchPoint,
  to: PerchPoint,
  elapsedMs: number,
  area: PerchArea,
  size: number,
): FlightFrame {
  const duration = flightDuration(from, to);
  const point = flightPath(from, to, elapsedMs / duration);
  const { stroke, lift, sway } = wingAt(elapsedMs, duration);
  // The sway is across the line of flight; the lift is straight up.
  const length = distance(from, to);
  const across =
    length === 0 ? { x: 0, y: 0 } : { x: -(to.y - from.y) / length, y: (to.x - from.x) / length };
  const position = clampToArea(
    {
      x: Math.round(point.x + across.x * sway),
      y: Math.round(point.y + across.y * sway - lift),
    },
    size,
    area,
  );
  return { position, stroke, landed: elapsedMs >= duration };
}
