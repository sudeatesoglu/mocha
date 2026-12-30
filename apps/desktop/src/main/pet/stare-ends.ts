/** The part of the stare controller the things that end a stare need. */
export interface StareEnding {
  /** Ends the stare on show at once. */
  end(): void;
  /** A click or a key: a rest of the cursor near Mocha starts over. */
  disturb(): void;
}

type Getter = () => StareEnding | undefined;

/**
 * Hover ends a stare first, so the pet hop that follows plays on its own:
 * the cursor came onto Mocha's pixels (interactive true).
 */
export function endStareOnHover<A extends unknown[]>(
  stare: Getter,
  setIgnoreMouseEvents: (ignore: boolean, ...rest: A) => void,
): (ignore: boolean, ...rest: A) => void {
  return (ignore, ...rest) => {
    if (!ignore) stare()?.end();
    setIgnoreMouseEvents(ignore, ...rest);
  };
}

/** A click or the start of a drag ends the stare, and the cursor's rest starts over. */
export function endStareOnGrab<T extends { start(): void }>(dragger: T, stare: Getter): T {
  return {
    ...dragger,
    start() {
      stare()?.end();
      stare()?.disturb();
      dragger.start();
    },
  };
}

/** A pet is a click too: the rest starts over (the hover before it already ended the stare). */
export function disturbStareOnPet(stare: Getter, petted: () => void): () => void {
  return () => {
    stare()?.end();
    stare()?.disturb();
    petted();
  };
}

/** What a subscription to a state that changes looks like, for pause and breaks. */
type Subscribe<S> = (listener: (next: S) => void) => unknown;

/**
 * Ends a stare when Mocha must be quiet: a pause begins, or the user's work
 * stops (a break, a focus session, a ritual).
 */
export function endStareWhenQuiet(
  stare: Getter,
  pause: Subscribe<boolean>,
  breaks: Subscribe<{ phase: string }>,
): void {
  pause((paused) => {
    if (paused) stare()?.end();
  });
  breaks((next) => {
    if (next.phase !== 'working') stare()?.end();
  });
}
