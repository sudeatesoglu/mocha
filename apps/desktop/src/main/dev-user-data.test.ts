import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { devUserDataFolder } from './dev-user-data.ts';

/** A small pretend file system: folders and links, with the macOS /var -> /private/var twist. */
function fakeFs(links: Record<string, string>, files: string[] = []) {
  const known = new Set([
    '/private/var/tmp',
    '/private/var/tmp/run',
    '/Users/me/Library',
    ...files,
  ]);
  const resolve = (path: string): string => {
    const link = links[path];
    if (link) return link;
    return path.startsWith('/var/') ? `/private${path}` : path;
  };
  return {
    realpath: (path: string) => {
      const real = resolve(path);
      if (!known.has(real)) throw new Error('ENOENT');
      return real;
    },
    isDirectory: (path: string) => !files.includes(path),
  };
}

const TMP = '/var/tmp';
const APP_DATA = '/Users/me/Library/Application Support';
const base = { isPackaged: false, appData: APP_DATA, tmpdir: TMP };

describe('devUserDataFolder', () => {
  it('keeps every unpackaged run in Mocha Dev when the variable is unset', () => {
    expect(devUserDataFolder({ ...base, value: undefined, ...fakeFs({}) })).toEqual({
      path: '/Users/me/Library/Application Support/Mocha Dev',
    });
  });

  it('never picks the installed app\'s folder, which is "Mocha" beside Mocha Dev', () => {
    const result = devUserDataFolder({ ...base, value: undefined, ...fakeFs({}) });

    expect(result).not.toEqual({ path: join(APP_DATA, 'Mocha') });
  });

  it('is undefined in a packaged build, which keeps its default folder and ignores the variable', () => {
    const fs = fakeFs({});
    expect(
      devUserDataFolder({ ...base, isPackaged: true, value: '/var/tmp/run', ...fs }),
    ).toBeUndefined();
    expect(
      devUserDataFolder({ ...base, isPackaged: true, value: 'nonsense', ...fs }),
    ).toBeUndefined();
    expect(
      devUserDataFolder({ ...base, isPackaged: true, value: undefined, ...fs }),
    ).toBeUndefined();
  });

  it('accepts an existing folder inside the temporary folder, and returns its real path', () => {
    expect(devUserDataFolder({ ...base, value: '/var/tmp/run', ...fakeFs({}) })).toEqual({
      path: '/private/var/tmp/run',
    });
  });

  it('refuses a relative path', () => {
    expect(devUserDataFolder({ ...base, value: 'run', ...fakeFs({}) })).toEqual({
      error: 'must be an absolute path',
    });
  });

  it('refuses an empty value', () => {
    expect(devUserDataFolder({ ...base, value: '', ...fakeFs({}) })).toEqual({
      error: 'must be an absolute path',
    });
  });

  it('refuses a folder outside the temporary folder, such as the installed app data', () => {
    const result = devUserDataFolder({ ...base, value: '/Users/me/Library', ...fakeFs({}) });
    expect(result).toEqual({ error: 'must be inside the system temporary folder, and not be it' });
  });

  it('refuses the temporary folder itself', () => {
    const result = devUserDataFolder({ ...base, value: '/var/tmp', ...fakeFs({}) });
    expect(result).toEqual({ error: 'must be inside the system temporary folder, and not be it' });
  });

  it('refuses a link inside the temporary folder that points outside it', () => {
    const fs = fakeFs({ '/var/tmp/sneaky': '/Users/me/Library' });
    expect(devUserDataFolder({ ...base, value: '/var/tmp/sneaky', ...fs })).toEqual({
      error: 'must be inside the system temporary folder, and not be it',
    });
  });

  it('refuses a way back out with ..', () => {
    const fs = fakeFs({ '/var/tmp/run/../../../Users/me/Library': '/Users/me/Library' });
    const value = '/var/tmp/run/../../../Users/me/Library';
    expect(devUserDataFolder({ ...base, value, ...fs })).toMatchObject({
      error: expect.any(String),
    });
  });

  it('refuses a folder that does not exist', () => {
    expect(devUserDataFolder({ ...base, value: '/var/tmp/missing', ...fakeFs({}) })).toEqual({
      error: 'must be an existing folder',
    });
  });

  it('refuses a file where a folder is needed', () => {
    const fs = fakeFs({}, ['/private/var/tmp/file']);
    expect(devUserDataFolder({ ...base, value: '/var/tmp/file', ...fs })).toEqual({
      error: 'must be a folder, not a file',
    });
  });
});

describe('devUserDataFolder on the real file system', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'mocha-dev-user-data-test-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const real = (value: string) =>
    devUserDataFolder({
      value,
      isPackaged: false,
      appData: APP_DATA,
      tmpdir: tmpdir(),
      realpath: realpathSync,
      isDirectory: (path) => statSync(path).isDirectory(),
    });

  it('accepts a folder made in the temporary folder', () => {
    expect(real(dir)).toEqual({ path: realpathSync(dir) });
  });

  it('refuses a real link that leaves the temporary folder, and a real file', () => {
    const out = join(dir, 'out');
    symlinkSync(process.cwd(), out);
    expect(real(out)).toMatchObject({ error: expect.any(String) });

    const file = join(dir, 'file');
    writeFileSync(file, '');
    expect(real(file)).toEqual({ error: 'must be a folder, not a file' });
    mkdirSync(join(dir, 'ok'));
    expect(real(join(dir, 'ok'))).toEqual({ path: join(realpathSync(dir), 'ok') });
  });
});
