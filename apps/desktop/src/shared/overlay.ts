/** Mocha's sprite is drawn at this resolution (pixels per side). */
export const SPRITE_SIZE = 48;

/** Integer upscaling keeps pixel art crisp: one sprite pixel = SCALE² screen pixels. */
export const OVERLAY_SCALE = 3;

/** Side length of the overlay window in screen pixels. */
export const OVERLAY_SIZE = SPRITE_SIZE * OVERLAY_SCALE;

/** Gap between the overlay and the screen edges on first launch. */
export const OVERLAY_MARGIN = 24;

/**
 * The stages of a flight to a new perch, as main tells the overlay: take-off
 * (a hop), the flight itself, the landing (a hop), then the end, after which
 * Mocha is idle (or asleep) again.
 */
export const FLIGHT_PHASES = ['takeoff', 'fly', 'land', 'end'] as const;
export type FlightPhase = (typeof FLIGHT_PHASES)[number];

/**
 * What main tells the overlay about a flight: the stage, and the horizontal
 * move of the whole flight in pixels (negative is toward the left of the
 * screen). The overlay turns Mocha to face the move, and stays turned after
 * landing until the next flight.
 */
export interface FlightChange {
  phase: FlightPhase;
  dx: number;
}
