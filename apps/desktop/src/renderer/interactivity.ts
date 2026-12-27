import type { FlightPhase } from '../shared/overlay.ts';

/**
 * Whether the overlay takes the mouse (the cursor is over Mocha) and whether
 * Mocha is in the air. Main makes the window click-through at take-off and
 * ignores the page's requests until the flight ends, so the page must not
 * believe it is interactive while flying: a stale "true" would send nothing
 * after landing, and the window would stay click-through under a cursor that
 * is already over Mocha.
 */
export interface Interactivity {
  /** What the page last asked for, and what the window now does. */
  readonly interactive: boolean;
  readonly flying: boolean;
  /**
   * Asks for the window to take the mouse (or not). Sends only a change, and
   * nothing while flying. Returns true if the state changed.
   */
  set(next: boolean): boolean;
  /** Main made the window click-through already: forget "interactive" without sending. */
  takeOff(): void;
  /** The flight is over and main listens again: the caller should test the cursor now. */
  land(): void;
  /**
   * Follows the stages of a flight as main reports them. Returns true when the
   * flight has ended and the caller must test the cursor now (the window moved
   * under it), false otherwise.
   */
  flight(phase: FlightPhase): boolean;
}

export function createInteractivity(send: (interactive: boolean) => void): Interactivity {
  let interactive = false;
  let flying = false;
  const self: Interactivity = {
    get interactive() {
      return interactive;
    },
    get flying() {
      return flying;
    },
    set(next) {
      if (flying || next === interactive) return false;
      interactive = next;
      send(next);
      return true;
    },
    takeOff() {
      flying = true;
      interactive = false;
    },
    land() {
      flying = false;
    },
    flight(phase) {
      if (phase === 'takeoff') self.takeOff();
      if (phase !== 'end') return false;
      self.land();
      return true;
    },
  };
  return self;
}
