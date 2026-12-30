import {
  choosePerch,
  flightFrame,
  nextFlightDelay,
  type PerchArea,
  type PerchPoint,
  type Stroke,
} from '@mocha/core';
import type { FlightChange } from '../../shared/overlay.ts';

/** The user counts as away after this long without input (or at sleep or lock). */
export const PERCH_AWAY_IDLE_MS = 2 * 60_000;
/** When a flight is due but Mocha must keep quiet, look again after this long. */
export const PERCH_RETRY_MS = 60_000;
/** The hop before the flight, and the hop after landing, in ms. */
export const TAKEOFF_MS = 350;
export const LANDING_MS = 350;
/** About 60 frames per second, like the drag. */
export const FLIGHT_FRAME_MS = 16;

/** Whether the user has been away long enough that nobody would see a flight. */
export function userAway(idleMs: number): boolean {
  return idleMs >= PERCH_AWAY_IDLE_MS;
}

export interface PerchControllerDeps {
  enabled(): boolean;
  /** True while Mocha must stay where it is: paused, a break, a bubble, away, reduced motion... */
  quiet(): boolean;
  now(): number;
  random(): number;
  /** Runs `callback` once after `ms`; the returned function cancels it. */
  after(ms: number, callback: () => void): () => void;
  /** Runs `callback` every `ms` until the returned function is called. */
  every(ms: number, callback: () => void): () => void;
  /** The window's side now; it changes when the look does, between flights. */
  size(): number;
  /** The work area of the display Mocha is on. */
  workArea(): PerchArea;
  getPosition(): PerchPoint;
  setPosition(position: PerchPoint): void;
  cursor(): PerchPoint;
  /** Where the user last put Mocha, if they did. */
  home(): PerchPoint | undefined;
  /** Makes the window ignore the mouse, so nothing can grab Mocha in the air. */
  ignoreMouse(): void;
  /** Tells the overlay which stage of the flight this is, and which way it goes. */
  send(flight: FlightChange): void;
  /** Where Mocha ended up (landed or stopped): keep it on screen and remember it. */
  settle(position: PerchPoint): void;
  /** The flight is over (landed, or cut short and landed where it was); the overlay got its end. */
  onLand?(): void;
  /** Development only: a fixed wait between flights instead of 20 to 40 minutes. */
  delayMs?: number;
}

export interface PerchController {
  /** Schedules the next flight if flights are on; cancels it if they are off. */
  refresh(): void;
  /** Lands at once if Mocha is flying (pause, a break, a display change). */
  interrupt(): void;
  /** Cancels everything, without moving the window. */
  stop(): void;
  readonly flying: boolean;
}

/**
 * Applies the user's choice at once, with no restart: off lands a flight
 * under way and stops the waiting (the controller no longer schedules once
 * `enabled()` says no); on starts the wait.
 */
export function applyPerchChoice(controller: PerchController, enabled: boolean): void {
  if (!enabled) controller.interrupt();
  controller.refresh();
}

/**
 * Makes Mocha change its perch now and then. All the rules (where, how far,
 * how long) are the pure functions in core; this only keeps time and moves
 * the window. A flight takes off only while nothing says Mocha must be quiet,
 * and a flight that is under way lands where it is, at once, when it must stop.
 */
export function createPerchController(deps: PerchControllerDeps): PerchController {
  let cancelTimer: (() => void) | undefined;
  let cancelFrames: (() => void) | undefined;
  let flying = false;
  /** Horizontal move of the flight under way, sent with every stage. */
  let dx = 0;

  const send = (phase: FlightChange['phase'], stroke?: Stroke) =>
    deps.send(stroke ? { phase, dx, stroke } : { phase, dx });

  const clearTimer = () => {
    cancelTimer?.();
    cancelTimer = undefined;
  };

  function schedule(): void {
    clearTimer();
    if (!deps.enabled()) return;
    cancelTimer = deps.after(deps.delayMs ?? nextFlightDelay(deps.random), attempt);
  }

  function attempt(): void {
    cancelTimer = undefined;
    if (!deps.enabled()) return;
    if (deps.quiet()) {
      cancelTimer = deps.after(Math.min(deps.delayMs ?? PERCH_RETRY_MS, PERCH_RETRY_MS), attempt);
      return;
    }
    const from = deps.getPosition();
    const to = choosePerch(
      deps.workArea(),
      deps.size(),
      from,
      deps.cursor(),
      deps.home(),
      deps.random,
    );
    if (!to) {
      schedule();
      return;
    }
    takeOff(from, to);
  }

  function takeOff(from: PerchPoint, to: PerchPoint): void {
    flying = true;
    // The whole flight faces the way it goes, from the first hop to the last.
    dx = to.x - from.x;
    deps.ignoreMouse();
    send('takeoff');
    cancelTimer = deps.after(TAKEOFF_MS, () => fly(from, to));
  }

  function fly(from: PerchPoint, to: PerchPoint): void {
    cancelTimer = undefined;
    send('fly');
    const start = deps.now();
    let stroke: Stroke | undefined;
    cancelFrames = deps.every(FLIGHT_FRAME_MS, () => {
      const frame = flightFrame(from, to, deps.now() - start, deps.workArea(), deps.size());
      deps.setPosition(frame.position);
      if (frame.landed) {
        land(frame.position);
      } else if (frame.stroke !== stroke) {
        // One clock moves the window and picks the wing, so the bob follows the wing.
        stroke = frame.stroke;
        send('fly', stroke);
      }
    });
  }

  function land(position: PerchPoint): void {
    cancelFrames?.();
    cancelFrames = undefined;
    send('land');
    cancelTimer = deps.after(LANDING_MS, () => finish(position));
  }

  function finish(position: PerchPoint): void {
    cancelTimer = undefined;
    flying = false;
    send('end');
    deps.settle(position);
    schedule();
    deps.onLand?.();
  }

  return {
    get flying() {
      return flying;
    },
    refresh() {
      if (!flying) schedule();
    },
    interrupt() {
      if (!flying) return;
      clearTimer();
      cancelFrames?.();
      cancelFrames = undefined;
      finish(deps.getPosition());
    },
    stop() {
      clearTimer();
      cancelFrames?.();
      cancelFrames = undefined;
      flying = false;
    },
  };
}

/**
 * A dragger that ignores `start` while Mocha is flying. The window already
 * ignores the mouse then, but a press that began just before take-off could
 * still arrive, and two things must never move the window at once.
 */
export function dragWhenGrounded<T extends { start(): void }>(
  dragger: T,
  isFlying: () => boolean,
): T {
  return {
    ...dragger,
    start() {
      if (!isFlying()) dragger.start();
    },
  };
}
