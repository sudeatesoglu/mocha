import { describe, expect, it } from 'vitest';
import {
  CDP_PORT,
  INSPECT_PORT,
  type LaunchDeps,
  POLL_MS,
  pidFileFor,
  START_WAIT_MS,
  startDev,
  stopDev,
} from './launch.ts';

const T = 'Mon Dec 28 01:26:50 2026';
const LOOPBACK = (port: number) => `Electron 9 me 17u IPv4 0x1 0t0 TCP 127.0.0.1:${port} (LISTEN)`;
const WIDE = (port: number) => `Electron 9 me 17u IPv6 0x1 0t0 TCP *:${port} (LISTEN)`;

/** A pretend machine: processes, listening ports, files, a clock, and every call made on it. */
function machine(options: { ports?: 'up' | 'never' | 'wide' | 'nodb'; busy?: number } = {}) {
  const calls: string[] = [];
  const files = new Map<string, string>();
  let rows = `  1 0 ${T}`;
  let up = false;
  let slept = 0;
  const deps: LaunchDeps = {
    spawn: (args, env) => {
      calls.push(
        `spawn ${args.join(' ')} data=${env['MOCHA_DEV_USER_DATA']} stare=${env['MOCHA_DEV_STARE_MS']}`,
      );
      rows = `  1 0 ${T}\n  100 1 ${T}\n  101 100 ${T}\n  102 101 ${T}\n  555 1 ${T}`;
      return 100;
    },
    ps: () => rows,
    lsof: (port) => {
      if (options.busy === port) return LOOPBACK(port);
      if (!up) return '';
      return options.ports === 'wide' ? WIDE(port) : LOOPBACK(port);
    },
    kill: (pid) => {
      calls.push(`kill ${pid}`);
      rows = rows
        .split('\n')
        .filter((line) => Number(line.trim().split(/\s+/)[0]) !== pid)
        .join('\n');
    },
    sleep: async (ms) => {
      slept += ms;
      if (options.ports !== 'never' && slept >= 2 * POLL_MS) up = true;
    },
    exists: (path) => options.ports !== 'nodb' && up && path === '/tmp/run/mocha.db',
    readFile: (path) => {
      const text = files.get(path);
      if (text === undefined) throw new Error('ENOENT');
      return text;
    },
    writeFile: (path, data) => void files.set(path, data),
  };
  return { deps, calls, files };
}

describe('startDev', () => {
  it('starts the app on the throwaway folder, waits for both ports, and records what it started', async () => {
    const { deps, calls, files } = machine();

    const record = await startDev(deps, {
      folder: '/tmp/run',
      env: { MOCHA_DEV_STARE_MS: '90000' },
    });

    expect(calls).toEqual([
      `spawn exec electron-vite dev --remoteDebuggingPort ${CDP_PORT} --inspect ${INSPECT_PORT} data=/tmp/run stare=90000`,
    ]);
    expect(record).toEqual({
      root: 100,
      pids: [102, 101],
      starts: { 100: T, 101: T, 102: T },
    });
    expect(JSON.parse(files.get(pidFileFor('/tmp/run')) ?? '')).toEqual(record);
  });

  it.each([CDP_PORT, INSPECT_PORT])(
    'refuses, and starts nothing, when port %s is busy',
    async (port) => {
      const { deps, calls, files } = machine({ busy: port });
      await expect(startDev(deps, { folder: '/tmp/run' })).rejects.toThrow(`port ${port} is busy`);
      expect(calls).toEqual([]);
      expect(files.size).toBe(0);
    },
  );

  it('stops what it started when the ports never come up', async () => {
    const { deps, calls } = machine({ ports: 'never' });
    await expect(startDev(deps, { folder: '/tmp/run' })).rejects.toThrow('did not come up');
    expect(calls.filter((call) => call.startsWith('kill'))).toEqual([
      'kill 102',
      'kill 101',
      'kill 100',
    ]);
    expect(START_WAIT_MS).toBeGreaterThan(POLL_MS);
  });

  it('stops what it started when the app never makes its database in the run folder', async () => {
    const { deps, calls } = machine({ ports: 'nodb' });
    await expect(startDev(deps, { folder: '/tmp/run' })).rejects.toThrow(
      'did not make its database',
    );
    expect(calls.filter((call) => call.startsWith('kill'))).toEqual([
      'kill 102',
      'kill 101',
      'kill 100',
    ]);
  });

  it('stops what it started when a port listens beyond 127.0.0.1', async () => {
    const { deps, calls } = machine({ ports: 'wide' });
    await expect(startDev(deps, { folder: '/tmp/run' })).rejects.toThrow('beyond 127.0.0.1 (*)');
    expect(calls.filter((call) => call.startsWith('kill'))).toEqual([
      'kill 102',
      'kill 101',
      'kill 100',
    ]);
  });
});

describe('stopDev', () => {
  it('stops only the recorded processes, one at a time, deepest first, and not the others', async () => {
    const { deps, calls } = machine();
    await startDev(deps, { folder: '/tmp/run' });
    calls.length = 0;

    const stopped = await stopDev(deps, '/tmp/run');

    expect(stopped).toEqual([102, 101, 100]);
    expect(calls).toEqual(['kill 102', 'kill 101', 'kill 100']);
    expect(calls).not.toContain('kill 555');
  });

  it('leaves alone a root whose PID was reused by another process after the run died', async () => {
    const { deps, calls, files } = machine();
    await startDev(deps, { folder: '/tmp/run' });
    // The run died; the system later gave PID 100 to something else, which started later.
    deps.ps = () => `  1 0 ${T}\n  100 1 Mon Dec 28 03:00:00 2026`;
    calls.length = 0;

    expect(await stopDev(deps, '/tmp/run')).toEqual([]);
    expect(calls).toEqual([]);
    expect(files.has(pidFileFor('/tmp/run'))).toBe(true);
  });

  it('does nothing for a run that is already gone', async () => {
    const { deps, calls } = machine();
    await startDev(deps, { folder: '/tmp/run' });
    await stopDev(deps, '/tmp/run');
    calls.length = 0;

    expect(await stopDev(deps, '/tmp/run')).toEqual([]);
    expect(calls).toEqual([]);
  });

  it('refuses a folder with no record', async () => {
    await expect(stopDev(machine().deps, '/tmp/none')).rejects.toThrow('ENOENT');
  });
});
