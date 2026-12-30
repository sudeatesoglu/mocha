import { describe, expect, it } from 'vitest';
import {
  assertOwnPorts,
  CDP_PORT,
  INSPECT_PORT,
  type LaunchDeps,
  POLL_MS,
  pidFileFor,
  removeRecords,
  runMarkerFor,
  START_WAIT_MS,
  STOP_WAIT_MS,
  startDev,
  startVerified,
  stillRunning,
  stopDev,
} from './launch.ts';

const T = 'Mon Dec 28 01:26:50 2026';
const LOOPBACK = (port: number) => `Electron 9 me 17u IPv4 0x1 0t0 TCP 127.0.0.1:${port} (LISTEN)`;
const WIDE = (port: number) => `Electron 9 me 17u IPv6 0x1 0t0 TCP *:${port} (LISTEN)`;

/** A pretend machine: processes, listening ports, files, a clock, and every call made on it. */
function machine(
  options: { ports?: 'up' | 'never' | 'wide' | 'nodb'; busy?: number; late?: boolean } = {},
) {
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
      rows = options.late
        ? `  1 0 ${T}\n  100 1 ${T}\n  555 1 ${T}`
        : `  1 0 ${T}\n  100 1 ${T}\n  101 100 ${T}\n  102 101 ${T}\n  555 1 ${T}`;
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
      // The Electron process and its helper appear a moment after the wrapper.
      if (options.late && slept >= POLL_MS && !rows.includes('  101 ')) {
        rows += `\n  101 100 ${T}\n  102 101 ${T}`;
      }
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

  it('notes a process that appears after the start, with its own start time, and writes it down', async () => {
    const { deps, files } = machine({ late: true });

    const record = await startDev(deps, { folder: '/tmp/run' });

    expect(record).toEqual({ root: 100, pids: [102, 101], starts: { 100: T, 101: T, 102: T } });
    expect(JSON.parse(files.get(pidFileFor('/tmp/run')) ?? '')).toEqual(record);
  });

  it('notes a process that appeared before the ports failed, and stops it', async () => {
    const { deps, calls } = machine({ late: true, ports: 'never' });
    await expect(startDev(deps, { folder: '/tmp/run' })).rejects.toThrow('did not come up');
    expect(calls.filter((call) => call.startsWith('kill'))).toEqual([
      'kill 102',
      'kill 101',
      'kill 100',
    ]);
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

    expect(stopped).toEqual({ stopped: [102, 101, 100], stillAlive: [] });
    expect(calls).toEqual(['kill 102', 'kill 101', 'kill 100']);
    expect(calls).not.toContain('kill 555');
  });

  it('leaves alone a root whose PID was reused by another process after the run died', async () => {
    const { deps, calls, files } = machine();
    await startDev(deps, { folder: '/tmp/run' });
    // The run died; the system later gave PID 100 to something else, which started later.
    deps.ps = () => `  1 0 ${T}\n  100 1 Mon Dec 28 03:00:00 2026`;
    calls.length = 0;

    expect(await stopDev(deps, '/tmp/run')).toEqual({ stopped: [], stillAlive: [] });
    expect(calls).toEqual([]);
    expect(files.has(pidFileFor('/tmp/run'))).toBe(true);
  });

  it('stops the recorded children when the root has died and they were left running', async () => {
    const { deps, calls } = machine();
    await startDev(deps, { folder: '/tmp/run' });
    // The wrapper died; its children now belong to launchd. 555 is not ours and stays alone.
    let rows = `  1 0 ${T}\n  101 1 ${T}\n  102 101 ${T}\n  555 1 ${T}`;
    deps.ps = () => rows;
    const kill = deps.kill;
    deps.kill = (pid) => {
      kill(pid);
      rows = rows.replace(new RegExp(`^ +${pid} .*\\n?`, 'm'), '');
    };
    calls.length = 0;

    expect(await stopDev(deps, '/tmp/run')).toEqual({ stopped: [102, 101], stillAlive: [] });
    expect(calls).toEqual(['kill 102', 'kill 101']);
  });

  it('leaves alone an orphaned child whose PID the system reused', async () => {
    const { deps, calls } = machine();
    await startDev(deps, { folder: '/tmp/run' });
    let rows = `  1 0 ${T}\n  101 1 ${T}\n  102 1 Mon Dec 28 03:00:00 2026`;
    deps.ps = () => rows;
    deps.kill = (pid) => {
      calls.push(`kill ${pid}`);
      rows = rows.replace(new RegExp(`^ +${pid} .*\\n?`, 'm'), '');
    };
    calls.length = 0;

    expect(await stopDev(deps, '/tmp/run')).toEqual({ stopped: [101], stillAlive: [] });
    expect(calls).toEqual(['kill 101']);
  });

  it('does nothing for a run that is already gone', async () => {
    const { deps, calls } = machine();
    await startDev(deps, { folder: '/tmp/run' });
    await stopDev(deps, '/tmp/run');
    calls.length = 0;

    expect(await stopDev(deps, '/tmp/run')).toEqual({ stopped: [], stillAlive: [] });
    expect(calls).toEqual([]);
  });

  const errno = (code: string) => Object.assign(new Error(code), { code });

  it('looks again before each kill: a process that left by itself is not killed or waited for', async () => {
    const { deps, calls } = machine();
    await startDev(deps, { folder: '/tmp/run' });
    const kill = deps.kill;
    // Stopping 102 makes its parent 101 exit on its own.
    deps.kill = (pid) => {
      kill(pid);
      if (pid === 102) kill(101);
    };
    calls.length = 0;

    expect(await stopDev(deps, '/tmp/run')).toEqual({ stopped: [102, 100], stillAlive: [] });
    expect(calls).toEqual(['kill 102', 'kill 101', 'kill 100']);
  });

  it('counts a process that is gone when it is signalled (ESRCH) as stopped, and goes on', async () => {
    const { deps, calls } = machine();
    await startDev(deps, { folder: '/tmp/run' });
    const kill = deps.kill;
    deps.kill = (pid) => {
      if (pid === 101) {
        kill(pid);
        throw errno('ESRCH');
      }
      kill(pid);
    };
    calls.length = 0;

    expect(await stopDev(deps, '/tmp/run')).toEqual({ stopped: [102, 101, 100], stillAlive: [] });
    expect(calls).toEqual(['kill 102', 'kill 101', 'kill 100']);
  });

  it('raises any other error from kill, such as a permission error, and stops going on', async () => {
    const { deps } = machine();
    await startDev(deps, { folder: '/tmp/run' });
    deps.kill = () => {
      throw errno('EPERM');
    };
    await expect(stopDev(deps, '/tmp/run')).rejects.toThrow('EPERM');
  });

  it('raises an error that has no code too', async () => {
    const { deps } = machine();
    await startDev(deps, { folder: '/tmp/run' });
    deps.kill = () => {
      throw 'broken';
    };
    await expect(stopDev(deps, '/tmp/run')).rejects.toBe('broken');
  });

  it('waits a bounded time for a process that stays, and says it is still alive', async () => {
    const { deps } = machine();
    await startDev(deps, { folder: '/tmp/run' });
    const kill = deps.kill;
    // 101 ignores the signal.
    deps.kill = (pid) => {
      if (pid !== 101) kill(pid);
    };
    let slept = 0;
    const sleep = deps.sleep;
    deps.sleep = async (ms) => {
      slept += ms;
      await sleep(ms);
    };

    const result = await stopDev(deps, '/tmp/run');

    expect(result).toEqual({ stopped: [102, 101, 100], stillAlive: [101] });
    expect(slept).toBeGreaterThanOrEqual(STOP_WAIT_MS);
    expect(slept).toBeLessThanOrEqual(STOP_WAIT_MS + 5 * POLL_MS);
  });

  it('stops waiting as soon as a slow process is gone', async () => {
    const { deps } = machine();
    await startDev(deps, { folder: '/tmp/run' });
    const kill = deps.kill;
    let pending: number | undefined;
    // 101 needs a moment: it leaves one poll after it was signalled.
    deps.kill = (pid) => {
      if (pid === 101) pending = pid;
      else kill(pid);
    };
    const sleep = deps.sleep;
    deps.sleep = async (ms) => {
      await sleep(ms);
      if (pending !== undefined && ms === POLL_MS) {
        kill(pending);
        pending = undefined;
      }
    };
    expect(await stopDev(deps, '/tmp/run')).toEqual({ stopped: [102, 101, 100], stillAlive: [] });
  });

  it('refuses a folder with no record', async () => {
    await expect(stopDev(machine().deps, '/tmp/none')).rejects.toThrow('ENOENT');
  });
});

describe('stillRunning', () => {
  it('lists what of the run is alive, an orphaned child included, and nothing once all is gone', async () => {
    const { deps } = machine();
    await startDev(deps, { folder: '/tmp/run' });
    expect(stillRunning(deps, '/tmp/run')).toEqual([102, 101, 100]);

    deps.ps = () => `  1 0 ${T}\n  102 1 ${T}`;
    expect(stillRunning(deps, '/tmp/run')).toEqual([102]);

    deps.ps = () => `  1 0 ${T}\n  102 1 Mon Dec 28 03:00:00 2026`;
    expect(stillRunning(deps, '/tmp/run')).toEqual([]);
  });

  it('refuses a folder with no record', () => {
    expect(() => stillRunning(machine().deps, '/tmp/none')).toThrow('ENOENT');
  });
});

describe('startVerified', () => {
  it('gives the record when the app proves it uses the run folder', async () => {
    const { deps, calls } = machine();
    const record = await startVerified(deps, { folder: '/tmp/run' }, async () => undefined);
    expect(record.root).toBe(100);
    expect(calls.filter((call) => call.startsWith('kill'))).toEqual([]);
  });

  it('stops everything it started, and raises the error, when the app does not', async () => {
    const { deps, calls } = machine();
    await expect(
      startVerified(deps, { folder: '/tmp/run' }, async () => {
        throw new Error('the app is not using the run folder as its data folder');
      }),
    ).rejects.toThrow('not using the run folder');
    expect(calls.filter((call) => call.startsWith('kill'))).toEqual([
      'kill 102',
      'kill 101',
      'kill 100',
    ]);
  });
});

describe('assertOwnPorts', () => {
  const FOREIGN = (port: number) =>
    `Chrome 4242 me 17u IPv4 0x1 0t0 TCP 127.0.0.1:${port} (LISTEN)`;
  const OURS = (port: number) => `Electron 100 me 17u IPv4 0x1 0t0 TCP 127.0.0.1:${port} (LISTEN)`;

  async function running() {
    const { deps } = machine();
    await startDev(deps, { folder: '/tmp/run' });
    return deps;
  }

  it('passes when our own processes hold both ports', async () => {
    const deps = await running();
    deps.lsof = (port) => OURS(port);
    expect(() => assertOwnPorts(deps, '/tmp/run')).not.toThrow();
  });

  it('passes for a recorded child of the run, even when the root has died', async () => {
    const deps = await running();
    deps.ps = () => `  1 0 ${T}\n  101 1 ${T}\n  102 101 ${T}`;
    deps.lsof = (port) => `Electron 101 me 17u IPv4 0x1 0t0 TCP 127.0.0.1:${port} (LISTEN)`;
    expect(() => assertOwnPorts(deps, '/tmp/run')).not.toThrow();
  });

  it.each([CDP_PORT, INSPECT_PORT])('refuses a foreign owner of port %s', async (port) => {
    const deps = await running();
    deps.lsof = (asked) => (asked === port ? FOREIGN(asked) : OURS(asked));
    expect(() => assertOwnPorts(deps, '/tmp/run')).toThrow(
      `port ${port} is held by a process this run did not start`,
    );
  });

  it('refuses when one of several listeners is foreign', async () => {
    const deps = await running();
    deps.lsof = (port) => `${OURS(port)}\n${FOREIGN(port)}`;
    expect(() => assertOwnPorts(deps, '/tmp/run')).toThrow('did not start');
  });

  it('refuses a recorded PID that the system reused for another process', async () => {
    const deps = await running();
    deps.ps = () => `  1 0 ${T}\n  100 1 Mon Dec 28 03:00:00 2026`;
    deps.lsof = (port) => OURS(port);
    expect(() => assertOwnPorts(deps, '/tmp/run')).toThrow('did not start');
  });

  it.each([CDP_PORT, INSPECT_PORT])('refuses when nothing listens on port %s', async (port) => {
    const deps = await running();
    deps.lsof = (asked) => (asked === port ? '' : OURS(asked));
    expect(() => assertOwnPorts(deps, '/tmp/run')).toThrow(
      `nothing of the run listens on port ${port}`,
    );
  });
});

describe('runMarkerFor and removeRecords', () => {
  it('puts the marker next to the folder, beside the PID file', () => {
    expect(runMarkerFor('/tmp/run')).toBe('/tmp/run.run.json');
    expect(pidFileFor('/tmp/run')).toBe('/tmp/run.pids.json');
  });

  it('deletes the PID record, the run marker and the Chromium log, and nothing else', () => {
    const removed: string[] = [];
    removeRecords({ removeFile: (path) => void removed.push(path) }, '/tmp/run');
    expect(removed).toEqual(['/tmp/run.pids.json', '/tmp/run.run.json', '/tmp/run.chrome.log']);
  });
});
