/**
 * Brings a settings file written by an older version up to date, before it
 * is checked. Today: the accessories Mocha wears used to be saved under
 * `look`; `look` now names Baby or Adult (#275), and the accessories are
 * kept for each look under `accessories`. The old ones belong to Baby, the
 * only look there was. Anything that is not an object is left as it is for
 * the schema to refuse.
 */
export function migrateSettings(json: unknown): unknown {
  if (typeof json !== 'object' || json === null || Array.isArray(json)) return json;
  const { look, ...rest } = json as Record<string, unknown>;
  if (typeof look !== 'object' || look === null || Array.isArray(look)) return json;
  const accessories =
    typeof rest['accessories'] === 'object' &&
    rest['accessories'] !== null &&
    !Array.isArray(rest['accessories'])
      ? (rest['accessories'] as Record<string, unknown>)
      : {};
  // A file that already has Baby's accessories keeps them; the old key is dropped.
  return { ...rest, accessories: { baby: look, ...accessories } };
}
