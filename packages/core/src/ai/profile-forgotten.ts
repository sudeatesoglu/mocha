import {
  cleanProfileValue,
  isNearDuplicate,
  PROFILE_LISTS,
  type ProfileUpdate,
} from './profile.ts';

/** How many deleted values Mocha keeps in mind; the oldest goes first. */
export const MAX_FORGOTTEN = 50;

/** A value as compared: lower case, trimmed and with its spaces collapsed. */
export function normaliseForgotten(value: string): string {
  // "İ" lowercases to "i" and a combining dot, which a typed "i" does not have.
  return value
    .toLowerCase()
    .replace(/\u0307/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The forgotten list with `value` added as the newest entry. A value already
 * there moves to the end instead of twice, and past MAX_FORGOTTEN the
 * oldest entries go. An empty value changes nothing.
 */
export function addForgotten(forgotten: readonly string[], value: string): string[] {
  const entry = normaliseForgotten(value);
  if (!entry) return [...forgotten];
  return [...forgotten.filter((old) => old !== entry), entry].slice(-MAX_FORGOTTEN);
}

/**
 * A stored forgotten list, read strictly: anything that is not a list of
 * strings is empty, and an entry that is not a non-empty string is dropped
 * on its own. Entries are normalised again, without repeats and capped.
 */
export function parseForgotten(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return (raw as unknown[]).reduce<string[]>(
    (list, entry) => (typeof entry === 'string' ? addForgotten(list, entry) : list),
    [],
  );
}

/**
 * `update` without the values the user deleted. A value matches in any case
 * and with any spaces, as typed by the model or as Mocha would keep it
 * ("Likes tea." is "likes tea"), and when it has all the topic words of a
 * deleted one ("Watching ravens" after "Ravens"; `isNearDuplicate` with its
 * arguments the other way round). "Rust" is not dropped after "Rust game
 * engine": it has only some of them. Only the proposed values are looked at;
 * the rest of the update is left as it is.
 */
export function dropForgotten(update: ProfileUpdate, forgotten: readonly string[]): ProfileUpdate {
  if (forgotten.length === 0) return update;
  const known = new Set(forgotten);
  // The same value, or one that has all the topic words of a forgotten one: "Loves ravens" and
  // "Watching ravens" after "Ravens", "Ravens" after "Loves ravens". A value that has only some of
  // them ("Rust" after "Rust game engine") is another thing and passes.
  const matches = (value: string) =>
    known.has(normaliseForgotten(value)) ||
    forgotten.some((entry) => isNearDuplicate(entry, value));
  const gone = (value: string) => matches(value) || matches(cleanProfileValue(value) ?? value);
  const kept: ProfileUpdate = { ...update };
  if (kept.addressAs !== undefined && gone(kept.addressAs)) delete kept.addressAs;
  for (const list of PROFILE_LISTS) {
    const values = kept[list];
    if (!values) continue;
    const rest = values.filter((value) => !gone(value));
    if (rest.length > 0) kept[list] = rest;
    else delete kept[list];
  }
  return kept;
}
