import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assertRunFolder,
  isStrictlyInside,
  makeRunFolder,
  RUN_PREFIX,
  removeRunFolder,
  removeShotsFolder,
  seedSettings,
  shotsFolderOf,
} from './run-folder.ts';

/** A pretend disk that remembers every path it is asked about. */
function fakeDisk(links: Record<string, string> = {}) {
  const touched: string[] = [];
  const written: Record<string, string> = {};
  const removed: string[] = [];
  const real = (path: string) =>
    links[path] ?? (path.startsWith('/var/') ? `/private${path}` : path);
  return {
    touched,
    written,
    removed,
    fs: {
      mkdtemp: (prefix: string) => {
        touched.push(prefix);
        return `${prefix}abc123`;
      },
      writeFile: (path: string, data: string) => {
        touched.push(path);
        written[path] = data;
      },
      removeFolder: (path: string) => {
        touched.push(path);
        removed.push(path);
      },
      realpath: (path: string) => {
        touched.push(path);
        return real(path);
      },
    },
  };
}

const TMP = '/var/folders/xy/T';

describe('isStrictlyInside', () => {
  it('is true only below the parent', () => {
    expect(isStrictlyInside('/a/b/c', '/a/b')).toBe(true);
    expect(isStrictlyInside('/a/b', '/a/b')).toBe(false);
    expect(isStrictlyInside('/a', '/a/b')).toBe(false);
    expect(isStrictlyInside('/x/y', '/a/b')).toBe(false);
  });
});

describe('a run folder', () => {
  it('is made inside the real temporary folder, with the run prefix', () => {
    const { fs } = fakeDisk();
    expect(makeRunFolder(fs, TMP)).toBe(`/private${TMP}/${RUN_PREFIX}abc123`);
  });

  it('is refused if the made folder turns out to be outside it', () => {
    const { fs } = fakeDisk({ [`/private${TMP}/${RUN_PREFIX}abc123`]: '/Users/me/Library' });
    expect(() => makeRunFolder(fs, TMP)).toThrow('not inside the temporary folder');
  });

  it('gets its settings written into it', () => {
    const { fs, written } = fakeDisk();
    seedSettings(fs, '/private/var/folders/xy/T/mocha-check-abc', { look: 'adult' });
    expect(written['/private/var/folders/xy/T/mocha-check-abc/settings.json']).toBe(
      '{\n  "look": "adult"\n}\n',
    );
  });

  it('is accepted by the check that stop and clean use, as its real path', () => {
    const { fs } = fakeDisk();
    expect(assertRunFolder(fs, `${TMP}/${RUN_PREFIX}abc`, TMP)).toBe(
      `/private${TMP}/${RUN_PREFIX}abc`,
    );
  });

  it('is deleted when it is a run folder inside the temporary folder', () => {
    const { fs, removed } = fakeDisk();
    removeRunFolder(fs, `${TMP}/${RUN_PREFIX}abc`, TMP);
    expect(removed).toEqual([`/private${TMP}/${RUN_PREFIX}abc`]);
  });

  it.each([
    ['the temporary folder itself', TMP],
    ['a folder without the prefix', `${TMP}/other`],
    ['the installed app data', '/Users/me/Library/Application Support/Mocha'],
    ['the dev app data', '/Users/me/Library/Application Support/Mocha Dev'],
    ['a prefixed folder outside the temporary folder', `/Users/me/${RUN_PREFIX}abc`],
  ])('is refused, and nothing deleted, for %s', (_name, folder) => {
    const { fs, removed } = fakeDisk();
    expect(() => removeRunFolder(fs, folder, TMP)).toThrow('nothing was changed');
    expect(removed).toEqual([]);
  });

  it('is refused when a link with the prefix points outside the temporary folder', () => {
    const link = `${TMP}/${RUN_PREFIX}link`;
    const { fs, removed } = fakeDisk({ [link]: '/Users/me/Library/Application Support/Mocha' });
    expect(() => removeRunFolder(fs, link, TMP)).toThrow('nothing was changed');
    expect(removed).toEqual([]);
  });

  it('never touches the installed app data on a whole make, seed and remove', () => {
    const { fs, touched } = fakeDisk();
    const folder = makeRunFolder(fs, TMP);
    seedSettings(fs, folder, {});
    removeRunFolder(fs, folder, TMP);
    expect(touched.length).toBeGreaterThan(0);
    expect(touched.filter((path) => path.includes('Application Support'))).toEqual([]);
    expect(join(folder, 'x').startsWith(`/private${TMP}`)).toBe(true);
  });
});

describe('removeShotsFolder', () => {
  const RUN = `${TMP}/${RUN_PREFIX}abc`;
  const REAL_RUN = `/private${RUN}`;

  it("deletes the run folder's own .shots folder and says so", () => {
    const { fs, removed } = fakeDisk();
    expect(removeShotsFolder(fs, RUN, TMP)).toBe(true);
    expect(removed).toEqual([shotsFolderOf(REAL_RUN)]);
  });

  it('does nothing when there are no screenshots', () => {
    const { fs, removed } = fakeDisk();
    const missing = {
      ...fs,
      realpath: (path: string) => {
        if (path.endsWith('.shots')) throw new Error('ENOENT');
        return fs.realpath(path);
      },
    };
    expect(removeShotsFolder(missing, RUN, TMP)).toBe(false);
    expect(removed).toEqual([]);
  });

  it('refuses a .shots link that leads somewhere else, and deletes nothing', () => {
    const { fs, removed } = fakeDisk({ [shotsFolderOf(REAL_RUN)]: '/Users/me/Documents' });
    expect(() => removeShotsFolder(fs, RUN, TMP)).toThrow('not the screenshot folder');
    expect(removed).toEqual([]);
  });

  it('refuses a .shots folder that resolves outside the temporary folder', () => {
    const outside = `/elsewhere/${RUN_PREFIX}abc.shots`;
    const { fs, removed } = fakeDisk({ [shotsFolderOf(REAL_RUN)]: outside });
    expect(() => removeShotsFolder(fs, RUN, TMP)).toThrow('not the screenshot folder');
    expect(removed).toEqual([]);
  });

  it('refuses a folder that is not a run folder, before looking at any .shots', () => {
    const { fs, removed } = fakeDisk();
    expect(() => removeShotsFolder(fs, `${TMP}/other`, TMP)).toThrow('not a run folder');
    expect(removed).toEqual([]);
  });
});
