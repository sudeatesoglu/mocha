import { isAbsolute, relative } from 'node:path';

/** What a development run may be told about where to keep its data. */
export type DevUserData = { readonly path: string } | { readonly error: string };

export interface DevUserDataInput {
  /** `MOCHA_DEV_USER_DATA`, as the environment gave it (undefined when unset). */
  readonly value: string | undefined;
  /** A packaged build never reads the variable. */
  readonly isPackaged: boolean;
  /** The system temporary folder. */
  readonly tmpdir: string;
  /** Resolves symlinks; throws when the path does not exist. Injected so the rule stays pure. */
  readonly realpath: (path: string) => string;
  /** Whether the path is a folder. Injected for the same reason. */
  readonly isDirectory: (path: string) => boolean;
}

/**
 * Where development keeps its data when asked to use a throwaway folder. Undefined means "as
 * today" (the Mocha Dev folder): a packaged build, or the variable unset. A value is accepted only
 * if it is an absolute path to an existing folder whose real path (symlinks followed) is strictly
 * inside the real system temporary folder; anything else is an error, so a bad value can never
 * send a run to the installed app's data or quietly to Mocha Dev.
 */
export function devUserDataFolder(input: DevUserDataInput): DevUserData | undefined {
  const { value, isPackaged, tmpdir, realpath, isDirectory } = input;
  if (isPackaged || value === undefined) return undefined;
  if (!isAbsolute(value)) return { error: 'must be an absolute path' };

  let real: string;
  let realTmp: string;
  try {
    real = realpath(value);
    realTmp = realpath(tmpdir);
  } catch {
    return { error: 'must be an existing folder' };
  }
  if (!isDirectory(real)) return { error: 'must be a folder, not a file' };

  const inside = relative(realTmp, real);
  if (inside === '' || inside.startsWith('..') || isAbsolute(inside)) {
    return { error: 'must be inside the system temporary folder, and not be it' };
  }
  return { path: real };
}
