import { describe, expect, it } from 'vitest';
import {
  type CheckDeps,
  checkPackaged,
  classifyLog,
  countLog,
  DENY_PATTERNS,
  errorOfEvent,
  MAX_LINE_CHARS,
  MAX_LINES,
  PET_PROBE,
  PET_WAIT_MS,
  petDrawn,
  stopRun,
} from './check.ts';
import type { SocketLike } from './inspector.ts';
import type { LaunchDeps } from './launch.ts';
import { chromeLogFor, pidFileFor, runMarkerFor } from './launch.ts';
import { ASAR_MARK } from './packaged.ts';

describe('classifyLog', () => {
  it('fails the deny patterns and only counts the rest of the error lines as noise', () => {
    const report = classifyLog(
      [
        '[1:2:1229/101010.1:INFO:CONSOLE(3)] "fine", source: x',
        '[1:2:1229/101010.1:ERROR:CONSOLE(4)] "boom", source: x',
        '[1:2:1229/101010.1:INFO:x] Uncaught TypeError: x',
        '[1:2:1229/101010.1:WARNING:x] Refused to load the script',
        '[1:2:1229/101010.1:ERROR:x] net::ERR_FILE_NOT_FOUND',
        '[1:2:1229/101010.1:ERROR:gpu_process_host.cc(1)] GPU process exited',
        '[1:2:1229/101010.1:WARNING:gpu] only a warning',
        '',
      ].join('\n'),
    );
    expect(report.deniedCount).toBe(4);
    expect(report.denied).toHaveLength(4);
    expect(report.noiseCount).toBe(1);
    expect(report.noise).toEqual([
      '[1:2:1229/101010.1:ERROR:gpu_process_host.cc(1)] GPU process exited',
    ]);
  });

  it('names the four patterns', () => {
    expect(DENY_PATTERNS.map(({ name }) => name)).toEqual([
      'console error',
      'uncaught',
      'blocked by the content security policy',
      'network error',
    ]);
  });

  it('counts every line but keeps and cuts only a few', () => {
    const many = Array.from({ length: MAX_LINES + 5 }, () => ':ERROR:CONSOLE x').join('\n');
    const noise = Array.from({ length: MAX_LINES + 5 }, () => `:ERROR:gpu ${'y'.repeat(500)}`).join(
      '\n',
    );
    const report = classifyLog(`${many}\n${noise}`);
    expect(report.deniedCount).toBe(MAX_LINES + 5);
    expect(report.denied).toHaveLength(MAX_LINES);
    expect(report.noiseCount).toBe(MAX_LINES + 5);
    expect(report.noise).toHaveLength(MAX_LINES);
    expect(report.noise[0]).toHaveLength(MAX_LINE_CHARS + 1);
  });
});

describe('errorOfEvent', () => {
  const event = (method: string, params: unknown) => ({ method, params });

  it('reports an exception with its description, or its text', () => {
    expect(
      errorOfEvent(
        event('Runtime.exceptionThrown', {
          exceptionDetails: { exception: { description: 'Error: x' } },
        }),
      ),
    ).toBe('exception: Error: x');
    expect(
      errorOfEvent(event('Runtime.exceptionThrown', { exceptionDetails: { text: 'Uncaught' } })),
    ).toBe('exception: Uncaught');
    expect(errorOfEvent(event('Runtime.exceptionThrown', undefined))).toBe('exception: ');
  });

  it('reports console.error only, with its arguments', () => {
    const args = [{ value: 'bad' }, { description: 'Error: y' }, {}];
    expect(errorOfEvent(event('Runtime.consoleAPICalled', { type: 'error', args }))).toBe(
      'console.error: bad Error: y ',
    );
    expect(errorOfEvent(event('Runtime.consoleAPICalled', { type: 'error' }))).toBe(
      'console.error: ',
    );
    expect(errorOfEvent(event('Runtime.consoleAPICalled', { type: 'log', args }))).toBeUndefined();
  });

  it('reports a log entry of level error only', () => {
    const entry = { level: 'error', text: 'Failed to load', url: 'file:///x' };
    expect(errorOfEvent(event('Log.entryAdded', { entry }))).toBe(
      'log error: Failed to load (file:///x)',
    );
    expect(errorOfEvent(event('Log.entryAdded', { entry: { level: 'error' } }))).toBe(
      'log error:  ()',
    );
    expect(errorOfEvent(event('Log.entryAdded', { entry: { level: 'warning' } }))).toBeUndefined();
    expect(errorOfEvent(event('Log.entryAdded', {}))).toBeUndefined();
  });

  it('ignores every other event', () => {
    expect(errorOfEvent(event('Page.loadEventFired', {}))).toBeUndefined();
  });
});

describe('petDrawn', () => {
  it('needs opaque pixels and the look of the run', () => {
    expect(petDrawn({ opaque: 10, look: 'adult' }, 'adult')).toBe(true);
    expect(petDrawn({ opaque: 0, look: 'adult' }, 'adult')).toBe(false);
    expect(petDrawn({ opaque: 10, look: 'baby' }, 'adult')).toBe(false);
    expect(petDrawn({ opaque: '10', look: 'adult' }, 'adult')).toBe(false);
    expect(petDrawn({ error: 'SecurityError' }, 'adult')).toBe(false);
    expect(petDrawn(null, 'adult')).toBe(false);
    expect(petDrawn('x', 'adult')).toBe(false);
  });

  it('is read-only: the probe never assigns, draws or clears', () => {
    expect(PET_PROBE).toContain('getImageData');
    expect(PET_PROBE).not.toMatch(/putImageData|fillRect|clearRect|drawImage|\.src\s*=|innerHTML/);
  });
});

const FOLDER = '/tmp/mocha-check-z';
const T = 'Mon Dec 28 01:26:50 2026';
const PAGE = `file:///x/Mocha Smoke.app${ASAR_MARK}out/renderer/index.html?look=adult`;
const WS = 'ws://127.0.0.1:9333/devtools/page/1';

/** A pretend packaged run: its files, its pages and what the overlay's canvas holds. */
function machine(
  over: {
    marker?: string;
    settings?: string;
    log?: string | null;
    probe?: (n: number) => unknown;
    events?: Array<{ method: string; params: unknown }>;
    pages?: Array<{ type: string; url: string; webSocketDebuggerUrl?: string }>;
    listing?: string;
  } = {},
) {
  const calls: string[] = [];
  const closed: number[] = [];
  let slept = 0;
  let probes = 0;
  const pages = over.pages ?? [
    { type: 'page', url: PAGE, webSocketDebuggerUrl: WS },
    { type: 'page', url: PAGE.replace('index', 'tower'), webSocketDebuggerUrl: WS },
    { type: 'service_worker', url: 'x' },
  ];
  const deps: CheckDeps = {
    readFile: (path) => {
      if (path === pidFileFor(FOLDER))
        return JSON.stringify({ root: 100, pids: [101], starts: { 100: T, 101: T } });
      if (path === runMarkerFor(FOLDER))
        return over.marker ?? '{"kind":"packaged","port":9333,"origin":"file"}';
      if (path === `${FOLDER}/settings.json`) return over.settings ?? '{"look":"adult"}';
      if (path === chromeLogFor(FOLDER)) {
        if (over.log === null) throw new Error('ENOENT');
        return over.log ?? '[1:1:x:INFO:y] fine';
      }
      throw new Error(`unexpected read ${path}`);
    },
    ps: () => `  1 0 ${T}\n  100 1 ${T}\n  101 100 ${T}`,
    lsof: (port) => `X 101 me 17u IPv4 0x1 0t0 TCP 127.0.0.1:${port} (LISTEN)`,
    targets: async () => pages.map(({ type, url }) => ({ type, url })),
    fetchText: async (url) => {
      calls.push(`fetch ${url}`);
      return over.listing ?? JSON.stringify(pages);
    },
    open: async (url) => {
      calls.push(`open ${url}`);
      const socket: SocketLike = {
        onmessage: null,
        onclose: null,
        send(data) {
          const message = JSON.parse(data);
          calls.push(`call ${message.method}`);
          let result: unknown = {};
          if (message.method === 'Runtime.evaluate') {
            probes += 1;
            result = {
              result: { value: (over.probe ?? (() => ({ opaque: 5, look: 'adult' })))(probes) },
            };
          }
          queueMicrotask(() => {
            socket.onmessage?.({ data: JSON.stringify({ id: message.id, result }) });
            if (message.method === 'Log.enable') {
              for (const event of over.events ?? []) {
                socket.onmessage?.({ data: JSON.stringify(event) });
              }
            }
          });
        },
        close: () => void closed.push(1),
      };
      return socket;
    },
    realpath: (path) => path,
    sleep: async (ms) => {
      slept += ms;
    },
  };
  return { deps, calls, closed, slept: () => slept, probes: () => probes };
}

describe('checkPackaged', () => {
  it('passes a clean run: watches every page, finds the pet, reads the log', async () => {
    const { deps, calls, closed, slept } = machine();
    const summary = await checkPackaged(deps, FOLDER, 5);

    expect(summary.ok).toBe(true);
    expect(summary).toMatchObject({
      origin: 'file',
      look: 'adult',
      seconds: 5,
      pages: [PAGE, PAGE.replace('index', 'tower')],
      errors: [],
      chromium: { denied: [], noise: [], deniedCount: 0, noiseCount: 0 },
      pet: { opaque: 5, look: 'adult' },
    });
    expect(calls.filter((call) => call.startsWith('open'))).toEqual([`open ${WS}`, `open ${WS}`]);
    expect(calls.filter((call) => call.startsWith('call Runtime.enable'))).toHaveLength(2);
    expect(calls.filter((call) => call.startsWith('call Log.enable'))).toHaveLength(2);
    expect(closed).toHaveLength(2);
    expect(slept()).toBe(5000);
  });

  it('fails on an exception, a console error and a log error, and says what they were', async () => {
    const { deps } = machine({
      events: [
        { method: 'Runtime.exceptionThrown', params: { exceptionDetails: { text: 'Uncaught' } } },
        { method: 'Runtime.consoleAPICalled', params: { type: 'error', args: [{ value: 'x' }] } },
        { method: 'Log.entryAdded', params: { entry: { level: 'error', text: 'no', url: 'u' } } },
        { method: 'Runtime.consoleAPICalled', params: { type: 'log', args: [] } },
      ],
    });
    const summary = await checkPackaged(deps, FOLDER, 1);
    expect(summary.ok).toBe(false);
    expect(summary.errors.slice(0, 3)).toEqual([
      'exception: Uncaught',
      'console.error: x',
      'log error: no (u)',
    ]);
  });

  it('fails when Chromium logged a console error, and reports the noise next to it', async () => {
    const { deps } = machine({ log: ':ERROR:CONSOLE(1) "x"\n:ERROR:gpu y' });
    const summary = await checkPackaged(deps, FOLDER, 1);
    expect(summary.ok).toBe(false);
    expect(summary.chromium).toMatchObject({ deniedCount: 1, noiseCount: 1 });
  });

  it('passes with noise alone, and shows it', async () => {
    const { deps } = machine({ log: ':ERROR:gpu_process y' });
    const summary = await checkPackaged(deps, FOLDER, 1);
    expect(summary.ok).toBe(true);
    expect(summary.chromium).toMatchObject({ noiseCount: 1, deniedCount: 0 });
  });

  it('fails when there is no Chromium log, which means the switch was not honoured', async () => {
    const { deps } = machine({ log: null });
    const summary = await checkPackaged(deps, FOLDER, 1);
    expect(summary.ok).toBe(false);
    expect(summary.chromium).toEqual({ missing: true });
  });

  it('waits a bounded time for the pet and fails when it is never drawn', async () => {
    const { deps, slept, probes } = machine({ probe: () => ({ opaque: 0, look: 'adult' }) });
    const summary = await checkPackaged(deps, FOLDER, 1);
    expect(summary.ok).toBe(false);
    expect(summary.pet).toBeNull();
    expect(slept()).toBe(PET_WAIT_MS);
    expect(probes()).toBeGreaterThan(1);
  });

  it('fails when the pet is of another look', async () => {
    const { deps } = machine({ probe: () => ({ opaque: 9, look: 'baby' }) });
    expect((await checkPackaged(deps, FOLDER, 1)).ok).toBe(false);
  });

  it('keeps watching after the pet shows up late, for the seconds asked', async () => {
    const { deps, slept } = machine({
      probe: (n) => (n < 5 ? null : { opaque: 3, look: 'adult' }),
    });
    const summary = await checkPackaged(deps, FOLDER, 30);
    expect(summary.ok).toBe(true);
    expect(slept()).toBe(30_000);
  });

  it('watches no longer than the pet wait when that is the longer', async () => {
    const { deps, slept } = machine({ probe: () => null });
    await checkPackaged(deps, FOLDER, 1);
    expect(slept()).toBe(PET_WAIT_MS);
  });

  it('reads a list that is not a list as no pages', async () => {
    const { deps, calls } = machine({ listing: '{}' });
    const summary = await checkPackaged(deps, FOLDER, 1);
    expect(calls.filter((call) => call.startsWith('open'))).toEqual([]);
    expect(summary.ok).toBe(false);
  });

  it('refuses a debugger address that is not 127.0.0.1, before opening anything', async () => {
    const { deps, calls } = machine({
      pages: [{ type: 'page', url: PAGE, webSocketDebuggerUrl: 'ws://10.0.0.5:9333/x' }],
    });
    await expect(checkPackaged(deps, FOLDER, 1)).rejects.toThrow('refused');
    expect(calls.filter((call) => call.startsWith('open'))).toEqual([]);
  });

  it('refuses a run with no look in its settings', async () => {
    const { deps } = machine({ settings: '{}' });
    await expect(checkPackaged(deps, FOLDER, 1)).rejects.toThrow('no look');
    const other = machine({ settings: '"x"' });
    await expect(checkPackaged(other.deps, FOLDER, 1)).rejects.toThrow('no look');
  });

  it('refuses a foreign owner of the port and windows from the wrong origin, before any call', async () => {
    const foreign = machine();
    foreign.deps.lsof = (port) => `X 555 me 17u IPv4 0x1 0t0 TCP 127.0.0.1:${port} (LISTEN)`;
    await expect(checkPackaged(foreign.deps, FOLDER, 1)).rejects.toThrow('did not start');
    expect(foreign.calls).toEqual([]);

    const wrong = machine({ marker: '{"kind":"packaged","port":9333}' });
    await expect(checkPackaged(wrong.deps, FOLDER, 1)).rejects.toThrow(
      'did not load from app://mocha/',
    );
    expect(wrong.calls).toEqual([]);
  });
});

describe('countLog', () => {
  it('counts the lines of each deny pattern by name, and the noise, and keeps no text', () => {
    const counts = countLog(
      [
        ':ERROR:CONSOLE(1) "secret text"',
        ':ERROR:CONSOLE(2) "more"',
        'Uncaught TypeError',
        ':ERROR:gpu_process x',
        ':INFO:fine',
      ].join('\n'),
    );
    expect(counts).toEqual({ denied: { 'console error': 2, uncaught: 1 }, noise: 1 });
    expect(JSON.stringify(counts)).not.toContain('secret');
  });

  it('is empty for a clean log', () => {
    expect(countLog('')).toEqual({ denied: {}, noise: 0 });
  });
});

describe('stopRun', () => {
  /** A pretend run: two processes, a marker or not, a Chromium log or not, and a stubborn root. */
  function run(over: { marker?: boolean; log?: string | null; stubborn?: boolean } = {}) {
    const reads: string[] = [];
    let rows = `  1 0 ${T}\n  100 1 ${T}\n  101 100 ${T}`;
    const deps: LaunchDeps = {
      spawn: () => 0,
      ps: () => rows,
      lsof: () => '',
      kill: (pid) => {
        if (over.stubborn && pid === 100) return;
        rows = rows
          .split('\n')
          .filter((line) => Number(line.trim().split(/\s+/)[0]) !== pid)
          .join('\n');
      },
      sleep: async () => {},
      readFile: (path) => {
        reads.push(path);
        if (path === pidFileFor(FOLDER)) {
          return JSON.stringify({ root: 100, pids: [101], starts: { 100: T, 101: T } });
        }
        if (path === chromeLogFor(FOLDER) && over.log !== null)
          return over.log ?? '[1:1:x:INFO:y] ok';
        throw new Error('ENOENT');
      },
      writeFile: () => {},
      exists: (path) => path === runMarkerFor(FOLDER) && over.marker !== false,
    };
    return { deps, reads };
  }

  it('stops a packaged run, then reads a clean log and passes', async () => {
    const { deps, reads } = run();
    expect(await stopRun(deps, FOLDER)).toEqual({
      stopped: [101, 100],
      stillAlive: [],
      log: { denied: {}, noise: 0 },
      ok: true,
    });
    expect(reads.indexOf(chromeLogFor(FOLDER))).toBeGreaterThan(reads.indexOf(pidFileFor(FOLDER)));
  });

  it('fails on a denied line, and says which pattern and how many, not what the line said', async () => {
    const { deps } = run({ log: ':ERROR:CONSOLE(1) "private words"\nRefused to load' });
    const result = await stopRun(deps, FOLDER);
    expect(result.ok).toBe(false);
    expect(result.log).toEqual({
      denied: { 'console error': 1, 'blocked by the content security policy': 1 },
      noise: 0,
    });
    expect(JSON.stringify(result)).not.toContain('private words');
  });

  it('passes with noise alone and counts it', async () => {
    const { deps } = run({ log: ':ERROR:gpu_process a\n:ERROR:gpu_process b' });
    expect(await stopRun(deps, FOLDER)).toMatchObject({ ok: true, log: { denied: {}, noise: 2 } });
  });

  it('fails when a packaged run has no Chromium log', async () => {
    const { deps } = run({ log: null });
    expect(await stopRun(deps, FOLDER)).toMatchObject({ ok: false, log: { missing: true } });
  });

  it('leaves a development run as it was: no marker, no log read, no log in the result', async () => {
    const { deps, reads } = run({ marker: false, log: ':ERROR:CONSOLE bad' });
    const result = await stopRun(deps, FOLDER);
    expect(result).toEqual({ stopped: [101, 100], stillAlive: [], ok: true });
    expect(reads).not.toContain(chromeLogFor(FOLDER));
  });

  it('still fails when something is left alive, and does not read the log of a run that has not ended', async () => {
    const { deps, reads } = run({ stubborn: true });
    const result = await stopRun(deps, FOLDER);
    expect(result).toMatchObject({ ok: false, stillAlive: [100] });
    expect(result.log).toBeUndefined();
    expect(reads).not.toContain(chromeLogFor(FOLDER));
  });
});
