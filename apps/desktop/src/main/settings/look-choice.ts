import type { LookName } from '../../shared/looks.ts';

/** What a request to change the look comes to. */
export type LookChoice =
  | { kind: 'change'; look: LookName }
  | { kind: 'same' | 'unavailable' | 'busy'; look: LookName };

/**
 * Decides a request from Settings to show another look.
 *
 * - Not offered (Adult before its art ships): nothing changes.
 * - Mocha is flying: refused, and the window says so. A flight moves the
 *   window every frame by the old size, and a new look resizes it and loads
 *   the page again, so changing in the air would cut the flight short or
 *   land it wrong. A flight lasts a few seconds; the user asks again.
 */
export function chooseLook(request: {
  shown: LookName;
  next: LookName;
  available: readonly LookName[];
  flying: boolean;
}): LookChoice {
  const { shown, next, available, flying } = request;
  if (!available.includes(next)) return { kind: 'unavailable', look: shown };
  if (next === shown) return { kind: 'same', look: shown };
  if (flying) return { kind: 'busy', look: shown };
  return { kind: 'change', look: next };
}
