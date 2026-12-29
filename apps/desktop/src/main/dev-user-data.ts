import { isAbsolute, join, relative } from 'node:path';

/** Where an unpackaged run keeps its data, or why it may not start. */
export type DevUserData = { readonly path: string } | { readonly error: string };

export interface DevUserDataInput {
  /** `MOCHA_DEV_USER_DATA`, as the environment gave it (undefined when unset). */
  readonly value: string | undefined;
  /** A packaged build keeps the default folder and never reads the variable. */
  readonly isPackaged: boolean;
  /** The folder of every app's data (`app.getPath('appData')`); Mocha Dev lives inside it. */
  readonly appData: string;
  /** The system temporary folder. */
  readonly tmpdir: string;
  /** Resolves symlinks; throws when the path does not exist. Injected so the rule stays pure. */
  readonly realpath: (path: string) => string;
  /** Whether the path is a folder. Injected for the same reason. */
  readonly isDirectory: (path: string) => boolean;
}

/**
 * Where an unpackaged run keeps its data: every run that is not the installed app (the dev server,
 * `electron-vite preview`, `electron .` on a local build) stays out of the installed app's data.
 * It gets the Mocha Dev folder, or, when `MOCHA_DEV_USER_DATA` is set, a throwaway folder. A value
 * is accepted only if it is an absolute path to an existing folder whose real path (symlinks
 * followed) is strictly inside the real system temporary folder; anything else is an error, so a
 * bad value can never send a run to the installed app's data or quietly to Mocha Dev. Undefined
 * means a packaged build, which keeps the default folder and ignores the variable.
 */
export function devUserDataFolder(input: DevUserDataInput): DevUserData | undefined {
  const { value, isPackaged, appData, tmpdir, realpath, isDirectory } = input;
  if (isPackaged) return undefined;
  if (value === undefined) return { path: join(appData, 'Mocha Dev') };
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
