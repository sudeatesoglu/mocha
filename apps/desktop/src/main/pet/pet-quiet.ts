/** What makes Mocha keep still, from the parts of main that know it. */
export interface PetQuietDeps {
  /** The rules for comments and bubbles: paused, a break, a ritual, a bubble, quiet hours, hush. */
  keptQuiet(): boolean;
  /** The user is dragging Mocha. */
  dragging(): boolean;
  /** The user has been away so long that nobody would see anything. */
  away(): boolean;
}

/**
 * The one answer to "must Mocha keep still now?", shared by the flight and
 * the stare so the two can never drift apart. Reduce motion is not in it:
 * it ends flights altogether, but a stare may still show (rarely, and with
 * no hop), so each of them reads it on its own.
 */
export function createPetQuiet({ keptQuiet, dragging, away }: PetQuietDeps): () => boolean {
  return () => keptQuiet() || dragging() || away();
}

/** Flights never run with Reduce motion on. */
export function flightQuiet(quiet: () => boolean, reducedMotion: () => boolean): () => boolean {
  return () => quiet() || reducedMotion();
}

/** A skin without the art for it is never asked to stare, so no cooldown is spent on it. */
export function stareQuiet(quiet: () => boolean, capable: () => boolean): () => boolean {
  return () => quiet() || !capable();
}
