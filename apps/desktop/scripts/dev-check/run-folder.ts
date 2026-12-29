import { basename, isAbsolute, join, relative } from 'node:path';

/** Every throwaway folder starts with this, and nothing else is ever deleted. */
export const RUN_PREFIX = 'mocha-check-';

/** The file system calls the run folder needs, injected so tests never touch a real disk. */
export interface RunFolderFs {
  /** Makes a new folder named from `prefix` and returns its path. */
  mkdtemp(prefix: string): string;
  writeFile(path: string, data: string): void;
  /** Deletes a folder and what is in it. */
  removeFolder(path: string): void;
  /** Resolves symlinks; throws when the path does not exist. */
  realpath(path: string): string;
}

/** Whether `child` is strictly inside `parent` (both already resolved). */
export function isStrictlyInside(child: string, parent: string): boolean {
  const path = relative(parent, child);
  return path !== '' && !path.startsWith('..') && !isAbsolute(path);
}

/** Makes this run's own data folder inside the system temporary folder. */
export function makeRunFolder(fs: RunFolderFs, tmpdir: string): string {
  const folder = fs.mkdtemp(join(fs.realpath(tmpdir), RUN_PREFIX));
  if (!isStrictlyInside(fs.realpath(folder), fs.realpath(tmpdir))) {
    throw new Error('the run folder is not inside the temporary folder');
  }
  return folder;
}

/** Writes the settings the run starts with. */
export function seedSettings(fs: RunFolderFs, folder: string, settings: object): void {
  fs.writeFile(join(folder, 'settings.json'), `${JSON.stringify(settings, null, 2)}\n`);
}

/**
 * The real path of a run folder, and only of a run folder: it must be strictly inside the real
 * temporary folder and its name must start with RUN_PREFIX. Anything else is refused.
 */
export function assertRunFolder(fs: RunFolderFs, folder: string, tmpdir: string): string {
  const real = fs.realpath(folder);
  if (!isStrictlyInside(real, fs.realpath(tmpdir)) || !basename(real).startsWith(RUN_PREFIX)) {
    throw new Error('not a run folder; nothing was changed');
  }
  return real;
}

/** Deletes a run folder, and only a run folder. */
export function removeRunFolder(fs: RunFolderFs, folder: string, tmpdir: string): void {
  fs.removeFolder(assertRunFolder(fs, folder, tmpdir));
}

/** Where the screenshots of a run are kept: its folder's own name plus `.shots`. */
export const shotsFolderOf = (folder: string): string => `${folder}.shots`;

/**
 * Deletes the screenshot folder of a run, and only that: it must be exactly the run folder's real
 * path plus `.shots`, inside the temporary folder, and not a link to somewhere else. Returns
 * whether there was one.
 */
export function removeShotsFolder(fs: RunFolderFs, folder: string, tmpdir: string): boolean {
  const run = assertRunFolder(fs, folder, tmpdir);
  const shots = shotsFolderOf(run);
  let real: string;
  try {
    real = fs.realpath(shots);
  } catch {
    return false;
  }
  if (real !== shots || !isStrictlyInside(real, fs.realpath(tmpdir))) {
    throw new Error('not the screenshot folder of this run; nothing was changed');
  }
  fs.removeFolder(real);
  return true;
}
