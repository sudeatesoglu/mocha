import { describe, expect, it } from 'vitest';
import { CDP_PORT, POLL_MS, pidFileFor, runMarkerFor, START_WAIT_MS } from './launch.ts';
import {
  APP_ORIGIN,
  ASAR_MARK,
  assertAppProtocol,
  assertNotPackaged,
  assertPackagedOwned,
  assertPageOrigin,
  assertSmokeBundle,
  awaitAppProtocol,
  type BundleDeps,
  capturePort,
  listTargets,
  type OwnedDeps,
  PACKAGED_CDP_PORT,
  type PackagedDeps,
  packagedArgs,
  parseRunMarker,
  SMOKE_ID,
  SMOKE_NAME,
  startPackaged,
  startPackagedVerified,
} from './packaged.ts';

const TMP = '/private/tmp';
const BUNDLE = `${TMP}/smoke/Mocha Smoke.app`;
const PROGRAM = `${BUNDLE}/Contents/MacOS/Mocha Smoke`;
const T = 'Mon Dec 28 01:26:50 2026';

const plistOf = (
  options: { name?: string; id?: string; program?: string | null } = {},
): string => `<?xml version="1.0"?><plist><dict>
  <key>CFBundleName</key>
  <string>${options.name ?? SMOKE_NAME}</string>
  <key>CFBundleIdentifier</key>
  <string>${options.id ?? SMOKE_ID}</string>
  ${
    options.program === null
      ? ''
      : `<key>CFBundleExecutable</key><string>${options.program ?? 'Mocha Smoke'}</string>`
  }
</dict></plist>`;

/** A pretend bundle: what its plist and asar say, and which paths exist; every read is noted. */
function bundle(
  options: {
    plist?: string;
    product?: string;
    program?: boolean;
    real?: Record<string, string>;
  } = {},
) {
  const reads: string[] = [];
  const deps: BundleDeps = {
    realpath: (path) => {
      const real = options.real?.[path] ?? path;
      if (real === 'missing') throw new Error('ENOENT');
      return real;
    },
    readFile: (path) => {
      reads.push(path);
      return options.plist ?? plistOf();
    },
    readAsarFile: (asar, file) => {
      reads.push(`${asar}:${file}`);
      return options.product ?? JSON.stringify({ name: 'mocha', productName: SMOKE_NAME });
    },
    exists: (path) => options.program !== false && path === PROGRAM,
  };
  return { deps, reads };
}

describe('assertSmokeBundle', () => {
  it('accepts a smoke build inside the temporary folder and names its program', () => {
    const { deps, reads } = bundle();
    expect(assertSmokeBundle(deps, BUNDLE, TMP)).toEqual({ bundle: BUNDLE, executable: PROGRAM });
    expect(reads).toEqual([
      `${BUNDLE}/Contents/Info.plist`,
      `${BUNDLE}/Contents/Resources/app.asar:package.json`,
    ]);
  });

  it.each([
    ['outside the temporary folder', '/Applications/Mocha Smoke.app'],
    ['the temporary folder itself', TMP],
    ['not an app', `${TMP}/smoke/Mocha Smoke`],
  ])('refuses a path that is %s, before reading anything', (_why, path) => {
    const { deps, reads } = bundle();
    expect(() => assertSmokeBundle(deps, path, TMP)).toThrow('inside the temporary folder');
    expect(reads).toEqual([]);
  });

  it('judges the real path, so a link out of the temporary folder is refused', () => {
    const { deps } = bundle({ real: { [BUNDLE]: '/Applications/Mocha.app' } });
    expect(() => assertSmokeBundle(deps, BUNDLE, TMP)).toThrow('inside the temporary folder');
  });

  it('refuses a path that does not exist', () => {
    const { deps } = bundle({ real: { [BUNDLE]: 'missing' } });
    expect(() => assertSmokeBundle(deps, BUNDLE, TMP)).toThrow('ENOENT');
  });

  it('refuses a bundle with another name', () => {
    const { deps } = bundle({ plist: plistOf({ name: 'Mocha' }) });
    expect(() => assertSmokeBundle(deps, BUNDLE, TMP)).toThrow('is not named');
  });

  it('refuses a bundle with another identifier', () => {
    const { deps } = bundle({ plist: plistOf({ id: 'io.github.sudeatesoglu.mocha' }) });
    expect(() => assertSmokeBundle(deps, BUNDLE, TMP)).toThrow('identifier');
  });

  it.each([
    ['still says Mocha', JSON.stringify({ productName: 'Mocha' })],
    ['has no product name', JSON.stringify({ name: SMOKE_NAME })],
    ['is not an object', 'null'],
  ])('refuses an app inside that %s', (_why, product) => {
    const { deps } = bundle({ product });
    expect(() => assertSmokeBundle(deps, BUNDLE, TMP)).toThrow('app inside the bundle');
  });

  it.each([null, '', '../../../bin/sh', 'a/b'])('refuses the program name %j', (program) => {
    const { deps } = bundle({ plist: plistOf({ program }) });
    expect(() => assertSmokeBundle(deps, BUNDLE, TMP)).toThrow('names no program');
  });

  it('refuses a bundle whose program is missing', () => {
    const { deps } = bundle({ program: false });
    expect(() => assertSmokeBundle(deps, BUNDLE, TMP)).toThrow('has no program');
  });
});

describe('packagedArgs', () => {
  it('gives the run its own folder, a mock keychain and a loopback debug port of its own', () => {
    expect(packagedArgs('/tmp/run')).toEqual([
      '--user-data-dir=/tmp/run',
      '--use-mock-keychain',
      '--remote-debugging-port=9333',
      '--enable-logging=file',
      '--log-file=/tmp/run.chrome.log',
    ]);
    expect([9223, 9229]).not.toContain(PACKAGED_CDP_PORT);
  });
});

/** A pretend machine for the packaged start. */
function machine(
  options: {
    ports?: 'up' | 'never' | 'wide' | 'foreign';
    busy?: boolean;
    nodb?: boolean;
    late?: boolean;
    product?: string;
    /** This process is already gone when it is signalled (ESRCH). */
    gone?: number;
    /** Signalling this process fails for a reason other than it being gone. */
    denied?: number;
  } = {},
) {
  const calls: string[] = [];
  /** Every path the start looked at, whichever call it came through. */
  const touched: string[] = [];
  const files = new Map<string, string>();
  const parts = bundle(options.product === undefined ? {} : { product: options.product });
  let rows = `  1 0 ${T}`;
  let up = false;
  let slept = 0;
  const deps: PackagedDeps = {
    realpath: (path) => {
      touched.push(path);
      return parts.deps.realpath(path);
    },
    readFile: (path) => {
      touched.push(path);
      return parts.deps.readFile(path);
    },
    readAsarFile: (asar, file) => {
      touched.push(asar);
      return parts.deps.readAsarFile(asar, file);
    },
    spawn: (executable, args) => {
      calls.push(`spawn ${executable} ${args.join(' ')}`);
      rows = options.late
        ? `  1 0 ${T}\n  100 1 ${T}\n  555 1 ${T}`
        : `  1 0 ${T}\n  100 1 ${T}\n  101 100 ${T}\n  555 1 ${T}`;
      return 100;
    },
    ps: () => rows,
    lsof: (port) => {
      calls.push(`lsof ${port}`);
      if (options.busy) return `X 555 me 17u IPv4 0x1 0t0 TCP 127.0.0.1:${port} (LISTEN)`;
      if (!up) return '';
      if (options.ports === 'wide') return `X 101 me 17u IPv6 0x1 0t0 TCP *:${port} (LISTEN)`;
      const pid = options.ports === 'foreign' ? 555 : 101;
      return `X ${pid} me 17u IPv4 0x1 0t0 TCP 127.0.0.1:${port} (LISTEN)`;
    },
    kill: (pid) => {
      calls.push(`kill ${pid}`);
      if (pid === options.denied) throw Object.assign(new Error('EPERM'), { code: 'EPERM' });
      if (pid === options.gone) {
        rows = rows
          .split('\n')
          .filter((line) => Number(line.trim().split(/\s+/)[0]) !== pid)
          .join('\n');
        throw Object.assign(new Error('ESRCH'), { code: 'ESRCH' });
      }
      rows = rows
        .split('\n')
        .filter((line) => Number(line.trim().split(/\s+/)[0]) !== pid)
        .join('\n');
    },
    sleep: async (ms) => {
      slept += ms;
      if (options.late && slept >= POLL_MS && !rows.includes('  101 ')) rows += `\n  101 100 ${T}`;
      if (options.ports !== 'never' && slept >= 2 * POLL_MS) up = true;
    },
    exists: (path) => {
      touched.push(path);
      return path === `/private/tmp/run/mocha.db` ? !options.nodb && up : parts.deps.exists(path);
    },
    writeFile: (path, data) => void files.set(path, data),
  };
  return { deps, calls, files, touched };
}

const OPTIONS = { bundle: BUNDLE, folder: `${TMP}/run`, tmpdir: TMP };
const kills = (calls: string[]) => calls.filter((call) => call.startsWith('kill'));

describe('startPackaged', () => {
  it('starts the program directly with the run arguments and records what it started', async () => {
    const { deps, calls, files } = machine();

    const record = await startPackaged(deps, OPTIONS);

    expect(calls.filter((call) => call.startsWith('spawn'))).toEqual([
      `spawn ${PROGRAM} --user-data-dir=${TMP}/run --use-mock-keychain --remote-debugging-port=9333 --enable-logging=file --log-file=${TMP}/run.chrome.log`,
    ]);
    expect(calls.filter((call) => call.startsWith('lsof'))).toSatisfy((all: string[]) =>
      all.every((call) => call === 'lsof 9333'),
    );
    expect(record).toEqual({ root: 100, pids: [101], starts: { 100: T, 101: T } });
    expect(JSON.parse(files.get(pidFileFor(OPTIONS.folder)) ?? '')).toEqual(record);
    expect(JSON.parse(files.get(runMarkerFor(OPTIONS.folder)) ?? '')).toEqual({
      kind: 'packaged',
      port: 9333,
      origin: 'app',
    });
  });

  it('writes the marker right after the PID file, before it waits for anything', async () => {
    const { deps, files } = machine({ ports: 'never' });
    const order: string[] = [];
    const write = deps.writeFile;
    deps.writeFile = (path, data) => {
      order.push(path);
      write(path, data);
    };
    await expect(startPackaged(deps, OPTIONS)).rejects.toThrow('did not come up');
    expect(order.slice(0, 2)).toEqual([pidFileFor(OPTIONS.folder), runMarkerFor(OPTIONS.folder)]);
    expect(files.has(runMarkerFor(OPTIONS.folder))).toBe(true);
  });

  it('notes a process that appears after the start, with its own start time', async () => {
    const { deps, files } = machine({ late: true });
    const record = await startPackaged(deps, OPTIONS);
    expect(record.pids).toEqual([101]);
    expect(JSON.parse(files.get(pidFileFor(OPTIONS.folder)) ?? '')).toEqual(record);
  });

  it('refuses a bundle that still says Mocha, and starts nothing', async () => {
    const { deps, calls, files } = machine({ product: JSON.stringify({ productName: 'Mocha' }) });
    await expect(startPackaged(deps, OPTIONS)).rejects.toThrow('app inside the bundle');
    expect(calls).toEqual([]);
    expect(files.size).toBe(0);
  });

  it('refuses, and starts nothing, when the debug port is busy', async () => {
    const { deps, calls, files } = machine({ busy: true });
    await expect(startPackaged(deps, OPTIONS)).rejects.toThrow('port 9333 is busy');
    expect(calls).toEqual(['lsof 9333']);
    expect(files.size).toBe(0);
  });

  it('stops what it started when the port never comes up', async () => {
    const { deps, calls } = machine({ ports: 'never' });
    await expect(startPackaged(deps, OPTIONS)).rejects.toThrow('did not come up');
    expect(kills(calls)).toEqual(['kill 101', 'kill 100']);
    expect(START_WAIT_MS).toBeGreaterThan(POLL_MS);
  });

  it('stops what it started when the database does not appear in the run folder', async () => {
    const { deps, calls } = machine({ nodb: true });
    await expect(startPackaged(deps, OPTIONS)).rejects.toThrow('did not make its database');
    expect(kills(calls)).toEqual(['kill 101', 'kill 100']);
  });

  it('stops what it started when the port listens beyond 127.0.0.1', async () => {
    const { deps, calls } = machine({ ports: 'wide' });
    await expect(startPackaged(deps, OPTIONS)).rejects.toThrow('beyond 127.0.0.1 (*)');
    expect(kills(calls)).toEqual(['kill 101', 'kill 100']);
  });

  it('stops what it started when another process holds the port, and never stops that one', async () => {
    const { deps, calls } = machine({ ports: 'foreign' });
    await expect(startPackaged(deps, OPTIONS)).rejects.toThrow('did not start');
    expect(kills(calls)).toEqual(['kill 101', 'kill 100']);
    expect(kills(calls)).not.toContain('kill 555');
  });
});

describe('startPackaged failing while a process is already gone', () => {
  it('raises the real reason, and still stops the rest, when one process exits on its own', async () => {
    const { deps, calls } = machine({ ports: 'never', gone: 101 });
    await expect(startPackaged(deps, OPTIONS)).rejects.toThrow(
      /^the debug port did not come up; stopped$/,
    );
    expect(kills(calls)).toEqual(['kill 101', 'kill 100']);
  });

  it('names what is still running when it could not be stopped', async () => {
    const { deps } = machine({ ports: 'never' });
    // The root never goes: its kill does nothing.
    const kill = deps.kill;
    deps.kill = (pid) => (pid === 100 ? undefined : kill(pid));
    await expect(startPackaged(deps, OPTIONS)).rejects.toThrow(
      'the debug port did not come up; stopped; still running: 100',
    );
  });

  it('keeps the real reason when stopping fails for another reason', async () => {
    const { deps } = machine({ ports: 'never', denied: 101 });
    await expect(startPackaged(deps, OPTIONS)).rejects.toThrow(
      'the debug port did not come up; stopped; stopping it failed: EPERM',
    );
  });

  it('keeps the real reason when stopping fails with something that is not an error', async () => {
    const { deps } = machine({ ports: 'never' });
    deps.kill = () => {
      throw 'boom';
    };
    await expect(startPackaged(deps, OPTIONS)).rejects.toThrow('stopping it failed: boom');
  });

  it('keeps a check that fails as the reason, and stops everything', async () => {
    const { deps, calls } = machine({ gone: 101 });
    await expect(
      startPackagedVerified(deps, OPTIONS, async () => {
        throw 'a window did not load';
      }),
    ).rejects.toThrow('a window did not load');
    expect(kills(calls)).toEqual(['kill 101', 'kill 100']);
  });
});

describe('startPackaged and the installed app', () => {
  it('looks at no home or application data path and names no keychain, but the mock one', async () => {
    const { deps, calls, touched } = machine();
    await startPackaged(deps, OPTIONS);

    expect(touched.length).toBeGreaterThan(0);
    for (const path of touched) {
      expect(path).toMatch(/^\/private\/tmp(\/|$)/);
      expect(path).not.toMatch(/Application Support|Library|\/Users\/|keychain|Safe Storage/i);
    }
    const named = calls.filter((call) => /keychain|security|Safe Storage/i.test(call));
    expect(named).toHaveLength(1);
    expect(named[0]).toContain('--use-mock-keychain');
    expect(calls.every((call) => /^(spawn|lsof|kill) /.test(call))).toBe(true);
  });
});

describe('assertAppProtocol', () => {
  const page = (url: string) => ({ type: 'page', url });

  it('returns the pages when every window loaded from the app protocol', () => {
    expect(
      assertAppProtocol([
        page(`${APP_ORIGIN}index.html`),
        page(`${APP_ORIGIN}tower.html`),
        { type: 'service_worker', url: 'file:///ignored' },
      ]),
    ).toEqual([`${APP_ORIGIN}index.html`, `${APP_ORIGIN}tower.html`]);
  });

  it('refuses a window loaded from a file', () => {
    expect(() =>
      assertAppProtocol([page(`${APP_ORIGIN}index.html`), page('file:///x/index.html')]),
    ).toThrow('did not load from app://mocha/: file:///x/index.html');
  });

  it('refuses an app with no window', () => {
    expect(() => assertAppProtocol([])).toThrow('no window');
  });
});

describe('startPackagedVerified', () => {
  it('returns the record when the check passes', async () => {
    const { deps, calls } = machine();
    const record = await startPackagedVerified(deps, OPTIONS, async () => {});
    expect(record.root).toBe(100);
    expect(kills(calls)).toEqual([]);
  });

  it('stops everything the run started when the check fails', async () => {
    const { deps, calls } = machine();
    await expect(
      startPackagedVerified(deps, OPTIONS, async () => {
        throw new Error('a window did not load');
      }),
    ).rejects.toThrow('a window did not load');
    expect(kills(calls)).toEqual(['kill 101', 'kill 100']);
  });
});

describe('listTargets', () => {
  const debug = (body: string, urls: string[] = []) => ({
    fetchText: async (url: string) => {
      urls.push(url);
      return body;
    },
    open: async () => {
      throw new Error('not used');
    },
    realpath: (path: string) => path,
  });

  it('reads the page list from 127.0.0.1 on the packaged port, skipping odd entries', async () => {
    const urls: string[] = [];
    const targets = await listTargets(
      debug(JSON.stringify([{ type: 'page', url: `${APP_ORIGIN}a` }, { type: 1 }, {}]), urls),
    );
    expect(targets).toEqual([{ type: 'page', url: `${APP_ORIGIN}a` }]);
    expect(urls).toEqual(['http://127.0.0.1:9333/json']);
  });

  it('refuses an answer that is not a list', async () => {
    await expect(listTargets(debug('{}'))).rejects.toThrow('no list of targets');
  });
});

describe('awaitAppProtocol', () => {
  const page = (url: string) => ({ type: 'page', url });
  function windows(polls: Array<Array<{ type: string; url: string }>>) {
    let slept = 0;
    let asked = 0;
    return {
      deps: {
        targets: async () => polls[Math.min(asked++, polls.length - 1)] ?? [],
        sleep: async (ms: number) => {
          slept += ms;
        },
      },
      asked: () => asked,
      slept: () => slept,
    };
  }

  it('waits while a window is still blank, then passes when it has loaded', async () => {
    const { deps, asked } = windows([[page('about:blank')], [page(`${APP_ORIGIN}index.html`)]]);
    expect(await awaitAppProtocol(deps)).toEqual([`${APP_ORIGIN}index.html`]);
    expect(asked()).toBe(2);
  });

  it('waits while there is no window at all', async () => {
    const { deps } = windows([[], [], [page(`${APP_ORIGIN}index.html`)]]);
    expect(await awaitAppProtocol(deps)).toEqual([`${APP_ORIGIN}index.html`]);
  });

  it('fails at once, without waiting, on a window from a file', async () => {
    const { deps, slept } = windows([[page('file:///x/index.html')]]);
    await expect(awaitAppProtocol(deps)).rejects.toThrow('did not load from app://mocha/');
    expect(slept()).toBe(0);
  });

  it('gives up after the bounded wait and fails on what is still blank', async () => {
    const { deps, slept } = windows([[page('about:blank')]]);
    await expect(awaitAppProtocol(deps)).rejects.toThrow('about:blank');
    expect(slept()).toBe(START_WAIT_MS);
  });

  it('gives up after the bounded wait when there is never a window', async () => {
    const { deps } = windows([[]]);
    await expect(awaitAppProtocol(deps)).rejects.toThrow('no window');
  });
});

describe('parseRunMarker', () => {
  it('reads a packaged run on the packaged port', () => {
    expect(parseRunMarker('{"kind":"packaged","port":9333}')).toEqual({
      kind: 'packaged',
      port: 9333,
      origin: 'app',
    });
    expect(parseRunMarker('{"kind":"packaged","port":9333,"origin":"file"}').origin).toBe('file');
  });

  it.each([
    'not json',
    'null',
    '3',
    '[]',
    '{}',
    '{"kind":"packaged"}',
    '{"port":9333}',
    '{"kind":"dev","port":9333}',
    '{"kind":"packaged","port":9223}',
    '{"kind":"packaged","port":"9333"}',
    '{"kind":"packaged","port":9229}',
    '{"kind":"packaged","port":9333,"origin":"web"}',
  ])('refuses %s', (text) => {
    expect(() => parseRunMarker(text)).toThrow('run marker');
  });
});

/** Counts how often the development proof ran. */
function counter() {
  let count = 0;
  return {
    proof: async () => {
      count += 1;
    },
    get count() {
      return count;
    },
  };
}

describe('assertPackagedOwned and capturePort', () => {
  const FOLDER = '/tmp/mocha-check-x';
  const RECORD = JSON.stringify({ root: 100, pids: [101], starts: { 100: T, 101: T } });
  const OURS = (port: number) => `X 101 me 17u IPv4 0x1 0t0 TCP 127.0.0.1:${port} (LISTEN)`;
  const PAGES = [{ type: 'page', url: `${APP_ORIGIN}index.html` }];

  /** A packaged run as the checks see it, with one thing changeable at a time. */
  function owned(
    over: {
      lsof?: (port: number) => string;
      ps?: string;
      marker?: string | null;
      targets?: Array<{ type: string; url: string }>;
      dev?: boolean;
    } = {},
  ) {
    const asked: string[] = [];
    const marker = over.marker === undefined ? '{"kind":"packaged","port":9333}' : over.marker;
    const deps: OwnedDeps & { exists(path: string): boolean } = {
      readFile: (path) => {
        asked.push(`read ${path}`);
        if (path === pidFileFor(FOLDER)) return RECORD;
        if (path === runMarkerFor(FOLDER) && marker !== null) return marker;
        throw new Error('ENOENT');
      },
      exists: (path) => path === runMarkerFor(FOLDER) && marker !== null && over.dev !== true,
      ps: () => over.ps ?? `  1 0 ${T}\n  100 1 ${T}\n  101 100 ${T}\n  555 1 ${T}`,
      lsof: (port) => {
        asked.push(`lsof ${port}`);
        return (over.lsof ?? OURS)(port);
      },
      targets: async () => over.targets ?? PAGES,
    };
    return { deps, asked };
  }

  it('passes when the run holds the port on 127.0.0.1 and every window is from app://', async () => {
    await expect(assertPackagedOwned(owned().deps, FOLDER)).resolves.toBeUndefined();
  });

  it('refuses a foreign listener, even next to one of ours', async () => {
    const foreign = (port: number) =>
      `${OURS(port)}\nChrome 555 me 17u IPv4 0x1 0t0 TCP 127.0.0.1:${port} (LISTEN)`;
    await expect(assertPackagedOwned(owned({ lsof: foreign }).deps, FOLDER)).rejects.toThrow(
      'held by a process this run did not start',
    );
  });

  it('refuses a listener only another program holds', async () => {
    const other = (port: number) => `Chrome 555 me 17u IPv4 0x1 0t0 TCP 127.0.0.1:${port} (LISTEN)`;
    await expect(assertPackagedOwned(owned({ lsof: other }).deps, FOLDER)).rejects.toThrow(
      'did not start',
    );
  });

  it('refuses a recorded PID that the system reused for another process', async () => {
    const reused = `  1 0 ${T}\n  101 100 Mon Dec 28 03:00:00 2026`;
    await expect(assertPackagedOwned(owned({ ps: reused }).deps, FOLDER)).rejects.toThrow(
      'did not start',
    );
  });

  it('refuses a listener on 0.0.0.0 or on every address', async () => {
    for (const address of ['0.0.0.0', '*']) {
      const wide = (port: number) => `X 101 me 17u IPv4 0x1 0t0 TCP ${address}:${port} (LISTEN)`;
      await expect(assertPackagedOwned(owned({ lsof: wide }).deps, FOLDER)).rejects.toThrow(
        'beyond 127.0.0.1',
      );
    }
  });

  it('refuses when nothing listens', async () => {
    await expect(assertPackagedOwned(owned({ lsof: () => '' }).deps, FOLDER)).rejects.toThrow(
      'nothing of the run listens on port 9333',
    );
  });

  it('refuses a window from file://, or anywhere but app://mocha/, or no window at all', async () => {
    await expect(
      assertPackagedOwned(
        owned({ targets: [{ type: 'page', url: 'file:///x/index.html' }] }).deps,
        FOLDER,
      ),
    ).rejects.toThrow('did not load from');
    await expect(
      assertPackagedOwned(
        owned({ targets: [{ type: 'page', url: 'https://example.com/' }] }).deps,
        FOLDER,
      ),
    ).rejects.toThrow('did not load from');
    await expect(assertPackagedOwned(owned({ targets: [] }).deps, FOLDER)).rejects.toThrow(
      'no window',
    );
  });

  it('gives the packaged port for a packaged run, after the packaged checks and not the dev ones', async () => {
    const { deps, asked } = owned();
    const dev = counter();
    expect(await capturePort(deps, FOLDER, dev.proof)).toBe(9333);
    expect(dev.count).toBe(0);
    expect(asked.filter((a) => a.startsWith('lsof'))).toEqual(['lsof 9333']);
  });

  it('keeps a run with no marker a development run: its own proof, and port 9223, nothing else', async () => {
    const { deps, asked } = owned({ marker: null });
    const dev = counter();
    expect(await capturePort(deps, FOLDER, dev.proof)).toBe(CDP_PORT);
    expect(dev.count).toBe(1);
    expect(asked).toEqual([]);
  });

  it('raises what the development proof raises, and gives no port', async () => {
    const { deps } = owned({ marker: null });
    await expect(
      capturePort(deps, FOLDER, async () => {
        throw new Error('foreign owner');
      }),
    ).rejects.toThrow('foreign owner');
  });

  it.each([
    'garbage',
    '{"kind":"packaged","port":9223}',
    '{"kind":"dev","port":9333}',
    '{"port":9333}',
  ])('refuses the marker %s and never falls back to 9223', async (marker) => {
    const { deps } = owned({ marker });
    const dev = counter();
    await expect(capturePort(deps, FOLDER, dev.proof)).rejects.toThrow('run marker');
    expect(dev.count).toBe(0);
  });

  it('refuses a packaged run whose port is held by another program, with no development fallback', async () => {
    const other = (port: number) => `Chrome 555 me 17u IPv4 0x1 0t0 TCP 127.0.0.1:${port} (LISTEN)`;
    const { deps } = owned({ lsof: other });
    const dev = counter();
    await expect(capturePort(deps, FOLDER, dev.proof)).rejects.toThrow('did not start');
    expect(dev.count).toBe(0);
  });
});

describe('assertNotPackaged', () => {
  it('refuses inject on a packaged run, which has no inspector', () => {
    const exists = (path: string) => path === runMarkerFor('/tmp/run');
    expect(() => assertNotPackaged({ exists }, '/tmp/run')).toThrow(
      'a packaged run has no inspector; inject works on start runs only',
    );
  });

  it('lets inject go on for a run with no marker, which is a development run', () => {
    expect(() => assertNotPackaged({ exists: () => false }, '/tmp/run')).not.toThrow();
  });
});

describe('the file origin', () => {
  const INSIDE = `file:///x/Mocha Smoke.app${ASAR_MARK}out/renderer/index.html?look=adult`;
  const page = (url: string) => ({ type: 'page', url });

  it('accepts pages that are files inside the app archive', () => {
    expect(assertPageOrigin([page(INSIDE), { type: 'worker', url: 'x' }], 'file')).toEqual([
      INSIDE,
    ]);
  });

  it.each([
    ['a file outside the archive', 'file:///etc/hosts'],
    ['the app protocol', `${APP_ORIGIN}index.html`],
    ['a blank page', 'about:blank'],
    ['a web page', `https://example.test${ASAR_MARK}x`],
  ])('refuses %s', (_why, url) => {
    expect(() => assertPageOrigin([page(INSIDE), page(url)], 'file')).toThrow(
      "did not load from the app's archive",
    );
  });

  it('refuses an app with no window', () => {
    expect(() => assertPageOrigin([], 'file')).toThrow('no window');
  });

  it('keeps the strict app check for the app origin', () => {
    expect(() => assertPageOrigin([page(INSIDE)], 'app')).toThrow('did not load from app://mocha/');
  });

  it('waits for a blank window, then passes a file window, when the origin is file', async () => {
    const polls = [[page('about:blank')], [page(INSIDE)]];
    let asked = 0;
    const pages = await awaitAppProtocol(
      {
        targets: async () => polls[Math.min(asked++, 1)] ?? [],
        sleep: async () => {},
      },
      'file',
    );
    expect(pages).toEqual([INSIDE]);
  });

  it('writes the origin into the run marker', async () => {
    const { deps, files } = machine();
    await startPackaged(deps, { ...OPTIONS, origin: 'file' });
    expect(JSON.parse(files.get(runMarkerFor(OPTIONS.folder)) ?? '')).toEqual({
      kind: 'packaged',
      port: 9333,
      origin: 'file',
    });
  });
});

describe('capturePort with a file run', () => {
  const FOLDER = '/tmp/mocha-check-y';
  const RECORD = JSON.stringify({ root: 100, pids: [101], starts: { 100: T, 101: T } });
  const deps = (url: string): OwnedDeps & { exists(path: string): boolean } => ({
    readFile: (path) => {
      if (path === pidFileFor(FOLDER)) return RECORD;
      if (path === runMarkerFor(FOLDER)) return '{"kind":"packaged","port":9333,"origin":"file"}';
      throw new Error('ENOENT');
    },
    exists: (path) => path === runMarkerFor(FOLDER),
    ps: () => `  1 0 ${T}\n  100 1 ${T}\n  101 100 ${T}`,
    lsof: (port) => `X 101 me 17u IPv4 0x1 0t0 TCP 127.0.0.1:${port} (LISTEN)`,
    targets: async () => [{ type: 'page', url }],
  });

  it('judges the windows by the origin in the marker', async () => {
    const inside = `file:///x/M.app${ASAR_MARK}index.html`;
    expect(await capturePort(deps(inside), FOLDER, async () => {})).toBe(9333);
    await expect(
      capturePort(deps(`${APP_ORIGIN}index.html`), FOLDER, async () => {}),
    ).rejects.toThrow("app's archive");
  });
});
