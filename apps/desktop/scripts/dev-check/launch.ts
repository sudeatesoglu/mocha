import {
  mergeRecord,
  type PidRecord,
  parsePidRecord,
  parsePs,
  recordOf,
  stillOurs,
} from './pids.ts';
import { exposed, parseLsof } from './ports.ts';

/** The fixed debug ports; both listen on 127.0.0.1 only. */
export const CDP_PORT = 9223;
export const INSPECT_PORT = 9229;

/** What the launcher needs from the machine, injected so tests start and stop nothing real. */
export interface LaunchDeps {
  /** Starts the dev app with these arguments and environment; returns the PID of what it spawned. */
  spawn(args: string[], env: Record<string, string>): number;
  /** The output of `ps -axo pid,ppid,lstart`. */
  ps(): string;
  /** The output of `lsof -nP -iTCP:<port> -sTCP:LISTEN`. */
  lsof(port: number): string;
  /** Stops one process, by PID. */
  kill(pid: number): void;
  sleep(ms: number): Promise<void>;
  readFile(path: string): string;
  writeFile(path: string, data: string): void;
  exists(path: string): boolean;
}

/** How long to wait for the ports, and how often to look. */
export const START_WAIT_MS = 120_000;
export const POLL_MS = 500;
/** The file the app creates in its data folder, and the proof of which folder that is. */
export const DATABASE_FILE = 'mocha.db';

/** Where the PIDs of the run in `folder` are written: next to the folder, not inside the app's data. */
export const pidFileFor = (folder: string): string => `${folder}.pids.json`;

/** Where Chromium writes its own log for the packaged run in `folder`; `clean` removes it. */
export const chromeLogFor = (folder: string): string => `${folder}.chrome.log`;

/** Where a packaged run says what kind of run it is; a development run has no such file. */

export const runMarkerFor = (folder: string): string => `${folder}.run.json`;

const listening = (deps: LaunchDeps, port: number) => parseLsof(deps.lsof(port));

/** How long `stop` waits for the processes it signalled to be gone. */
export const STOP_WAIT_MS = 10_000;

/** What a stop did: who it stopped, and who of the run is still alive afterwards. */
export interface StopResult {
  readonly stopped: number[];
  readonly stillAlive: number[];
}

/** Whether `kill` failed only because the process was already gone. */
const alreadyGone = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === 'ESRCH';

/**
 * Stops what `record` started, one process at a time, deepest first. The list is looked at again
 * before every kill, because stopping one process can make its parent or a sibling exit by
 * itself. A process that is already gone counts as stopped; any other failure (a permission
 * error, say) is raised. Afterwards it waits, for a bounded time, until none of the run is alive,
 * and says who is still there.
 */
export async function stopRecord(
  deps: Pick<LaunchDeps, 'ps' | 'kill' | 'sleep'>,
  record: PidRecord,
): Promise<StopResult> {
  const stopped: number[] = [];
  const alive = () => stillOurs(record, parsePs(deps.ps()));
  for (
    let next = alive().find((pid) => !stopped.includes(pid));
    next !== undefined;
    next = alive().find((pid) => !stopped.includes(pid))
  ) {
    try {
      deps.kill(next);
    } catch (error) {
      if (!alreadyGone(error)) throw error;
    }
    stopped.push(next);
    await deps.sleep(POLL_MS);
  }
  for (let waited = 0; waited < STOP_WAIT_MS && alive().length > 0; waited += POLL_MS) {
    await deps.sleep(POLL_MS);
  }
  return { stopped, stillAlive: alive() };
}

export interface StartOptions {
  /** The run's throwaway data folder, passed as MOCHA_DEV_USER_DATA. */
  readonly folder: string;
  /** Other development variables, such as MOCHA_DEV_STARE_MS. */
  readonly env?: Record<string, string>;
}

/**
 * Starts the dev app on the throwaway folder with both debug ports on 127.0.0.1, and writes down
 * every process it started. It refuses when a port is busy, and stops what it started when the
 * ports never come up or listen on more than the loopback.
 */
export async function startDev(deps: LaunchDeps, options: StartOptions): Promise<PidRecord> {
  for (const port of [CDP_PORT, INSPECT_PORT]) {
    if (listening(deps, port).length > 0)
      throw new Error(`port ${port} is busy; nothing was started`);
  }
  const root = deps.spawn(
    [
      'exec',
      'electron-vite',
      'dev',
      '--remoteDebuggingPort',
      String(CDP_PORT),
      '--inspect',
      String(INSPECT_PORT),
    ],
    { ...options.env, MOCHA_DEV_USER_DATA: options.folder },
  );
  const file = pidFileFor(options.folder);
  let record = recordOf(root, parsePs(deps.ps()));
  // Written at once, so a run that never comes up can still be stopped.
  deps.writeFile(file, JSON.stringify(record));
  // Looks again, and writes down what has appeared since (the Electron process and its helpers,
  // each with its own start time), so nothing depends on one snapshot taken at the end.
  const track = (): PidRecord => {
    const next = mergeRecord(record, parsePs(deps.ps()));
    if (JSON.stringify(next) !== JSON.stringify(record)) deps.writeFile(file, JSON.stringify(next));
    record = next;
    return record;
  };

  let waited = 0;
  while (listening(deps, CDP_PORT).length === 0 || listening(deps, INSPECT_PORT).length === 0) {
    if (waited >= START_WAIT_MS) {
      await stopRecord(deps, track());
      throw new Error('the debug ports did not come up');
    }
    await deps.sleep(POLL_MS);
    waited += POLL_MS;
    track();
  }

  // The app makes its database in its data folder when it starts. Seeing it in the run folder
  // proves the app really uses that folder, and so not Mocha Dev or the installed app's.
  while (!deps.exists(`${options.folder}/${DATABASE_FILE}`)) {
    if (waited >= START_WAIT_MS) {
      await stopRecord(deps, track());
      throw new Error('the app did not make its database in the run folder; stopped');
    }
    await deps.sleep(POLL_MS);
    waited += POLL_MS;
    track();
  }

  const wide = exposed([...listening(deps, CDP_PORT), ...listening(deps, INSPECT_PORT)]);
  const started = track();
  if (wide.length > 0) {
    await stopRecord(deps, started);
    throw new Error(`a debug port listens beyond 127.0.0.1 (${wide[0]?.address}); stopped`);
  }
  return started;
}

/**
 * Stops the run in `folder`: only the processes it recorded and whose start time still matches,
 * even when the root has died and its children were left running on their own.
 */
export async function stopDev(deps: LaunchDeps, folder: string): Promise<StopResult> {
  return stopRecord(deps, parsePidRecord(deps.readFile(pidFileFor(folder))));
}

/** The recorded processes of the run in `folder` that are still alive, orphans included. */
export function stillRunning(deps: Pick<LaunchDeps, 'readFile' | 'ps'>, folder: string): number[] {
  return stillOurs(parsePidRecord(deps.readFile(pidFileFor(folder))), parsePs(deps.ps()));
}

/**
 * Starts the run, then proves it is the run's own with `verify` (which asks the app where its
 * data folder is). When that fails, everything the run started is stopped and the error is raised.
 */
export async function startVerified(
  deps: LaunchDeps,
  options: StartOptions,
  verify: () => Promise<void>,
): Promise<PidRecord> {
  const record = await startDev(deps, options);
  try {
    await verify();
  } catch (error) {
    await stopDev(deps, options.folder);
    throw error;
  }
  return record;
}

/**
 * Refuses unless every process listening on the two debug ports is one the run recorded and that
 * is still the same process. Another Chromium with remote debugging on 9223, or any other
 * program on 9229, is not ours, whatever its pages show, and is never connected to.
 */
export function assertOwnPorts(deps: LaunchDeps, folder: string): void {
  const ours = stillRunning(deps, folder);
  for (const port of [CDP_PORT, INSPECT_PORT]) {
    const listeners = listening(deps, port);
    if (listeners.length === 0) throw new Error(`nothing of the run listens on port ${port}`);
    if (listeners.some((listener) => !ours.includes(listener.pid))) {
      throw new Error(`port ${port} is held by a process this run did not start; refused`);
    }
  }
}

/** What deleting a run's records needs. */
export interface RecordDeps {
  /** Deletes a file; no error when it is not there. */
  removeFile(path: string): void;
}

/** Deletes the PID record, the run marker and the Chromium log of the run in `folder`, after the guards of `clean`. */
export function removeRecords(deps: RecordDeps, folder: string): void {
  deps.removeFile(pidFileFor(folder));
  deps.removeFile(runMarkerFor(folder));
  deps.removeFile(chromeLogFor(folder));
}
