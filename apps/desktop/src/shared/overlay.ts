import type { Stroke } from '@mocha/core';

/**
 * The bundled skin's sprite resolution (pixels per side). A skin's manifest
 * (`frameSize`) is the source of truth; this is the size of the one that is
 * bundled today, and a test keeps the two equal.
 */
export const SPRITE_SIZE = 48;

/** Integer upscaling keeps pixel art crisp: one sprite pixel = SCALE² screen pixels. */
export const OVERLAY_SCALE = 3;

/** Side length of the overlay window in screen pixels for a skin of `spriteSize`. */
export function overlaySize(spriteSize: number): number {
  return spriteSize * OVERLAY_SCALE;
}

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
  /** What the wings do, while flying. Sent when it changes; absent outside the flight. */
  stroke?: Stroke;
}

/**
 * The strokes the preload accepts. Listed here, not imported from core: the
 * preload bundle takes core's types only, since a value import would pull
 * the whole core library into it. A test keeps this equal to core's STROKES.
 */
export const FLIGHT_STROKES = ['down', 'up', 'level', 'glide'] as const satisfies readonly Stroke[];

/**
 * Reads what arrived from main as a FlightChange, keeping only known values:
 * a phase from the list, a finite number for the move, a known stroke.
 * Anything else is dropped (undefined), so the page never acts on odd data.
 */
export function parseFlightChange(value: unknown): FlightChange | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { phase, dx, stroke } = value as Record<string, unknown>;
  if (!FLIGHT_PHASES.includes(phase as FlightPhase)) return undefined;
  if (typeof dx !== 'number' || !Number.isFinite(dx)) return undefined;
  if (stroke === undefined) return { phase: phase as FlightPhase, dx };
  if (!FLIGHT_STROKES.includes(stroke as Stroke)) return undefined;
  return { phase: phase as FlightPhase, dx, stroke: stroke as Stroke };
}
