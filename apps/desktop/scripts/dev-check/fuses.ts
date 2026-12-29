/** What a fuse reads as in the binary (`@electron/fuses` FuseState). */
const ENABLED = 49;
const DISABLED = 48;

/** The fuse that must be off whatever the config says: nothing loads from `file://` any more (#45). */
export const MUST_BE_OFF = 'grantFileProtocolExtraPrivileges';

/**
 * The fuses of a built binary against `electronFuses` in electron-builder.yml. `names` maps a
 * fuse's name to its place in the binary (the library's `FuseV1Options`); `wire` is what the
 * binary says, by place. Every fuse the config lists must read as the config says, and
 * `MUST_BE_OFF` must be disabled even when the config does not list it. Returns one line per
 * fuse for the log, and throws, naming every mismatch, when any is wrong.
 */
export function checkFuses(
  wire: Readonly<Record<string, unknown>>,
  config: unknown,
  names: Readonly<Record<string, string | number>>,
): string[] {
  if (typeof config !== 'object' || config === null || Array.isArray(config)) {
    throw new Error('electron-builder.yml has no electronFuses');
  }
  const expected: Record<string, unknown> = { ...config, [MUST_BE_OFF]: false };
  const lines: string[] = [];
  const wrong: string[] = [];
  for (const [key, want] of Object.entries(expected)) {
    const name = key.charAt(0).toUpperCase() + key.slice(1);
    const place = names[name];
    if (typeof want !== 'boolean' || typeof place !== 'number') {
      wrong.push(`${name}: not a fuse this version knows, or not on or off in the config`);
      continue;
    }
    const state = wire[place];
    const read = state === ENABLED ? 'Enabled' : state === DISABLED ? 'Disabled' : `state ${state}`;
    lines.push(`${name} is ${read}`);
    if (state !== (want ? ENABLED : DISABLED)) {
      wrong.push(`${name} is ${read}, expected ${want ? 'Enabled' : 'Disabled'}`);
    }
  }
  if (wrong.length > 0)
    throw new Error(`the fuses of the built app are wrong: ${wrong.join('; ')}`);
  return lines;
}
