import { basename, join } from 'node:path';
import { type DebugDeps, loopbackUrl } from './inspector.ts';
import {
  CDP_PORT,
  chromeLogFor,
  DATABASE_FILE,
  type LaunchDeps,
  POLL_MS,
  pidFileFor,
  runMarkerFor,
  START_WAIT_MS,
  stillRunning,
  stopRecord,
} from './launch.ts';
import { mergeRecord, type PidRecord, parsePs, recordOf, stillOurs } from './pids.ts';
import { exposed, parseLsof } from './ports.ts';
import { isStrictlyInside } from './run-folder.ts';

/** What a smoke build calls itself; the installed app is "Mocha" and is never accepted. */
export const SMOKE_NAME = 'Mocha Smoke';
export const SMOKE_ID = 'io.github.sudeatesoglu.mocha-smoke';
/** The debug port of a packaged run: loopback only, and not one of the development ports. */
export const PACKAGED_CDP_PORT = 9333;
/** Every window of the packaged app loads from here (never `file://`). */
export const APP_ORIGIN = 'app://mocha/';

/**
 * Where the windows of a packaged app load from: `app` is the app protocol (#287), `file` is
 * the app.asar itself, which is what a build without that protocol does.
 */
export const ORIGINS = ['app', 'file'] as const;
export type Origin = (typeof ORIGINS)[number];
/** Every window of a `file` run is a file inside the app's own archive. */
export const ASAR_MARK = '/Contents/Resources/app.asar/';

/** What a packaged run writes next to its folder; its absence means a development run. */
export interface RunMarker {
  readonly kind: 'packaged';
  readonly port: number;
  readonly origin: Origin;
}

/** Reads a run marker. Anything that is not exactly a packaged run on its port is refused. */
export function parseRunMarker(text: string): RunMarker {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('the run marker is not JSON; refused');
  }
  if (
    typeof value !== 'object' ||
    value === null ||
    !('kind' in value) ||
    !('port' in value) ||
    value.kind !== 'packaged' ||
    value.port !== PACKAGED_CDP_PORT
  ) {
    throw new Error('the run marker is not a packaged run on the packaged port; refused');
  }
  // A marker written before `origin` existed means the app protocol.
  const origin = 'origin' in value ? value.origin : 'app';
  if (origin !== 'app' && origin !== 'file')
    throw new Error('the run marker has an unknown origin; refused');
  return { kind: 'packaged', port: PACKAGED_CDP_PORT, origin };
}

/** What the bundle check reads, injected so tests need no real bundle. */
export interface BundleDeps {
  /** Resolves symlinks; throws when the path does not exist. */
  realpath(path: string): string;
  /** The text of a file in the bundle (`Contents/Info.plist`). */
  readFile(path: string): string;
  /** The text of one file inside an `app.asar`, read without unpacking it. */
  readAsarFile(asar: string, file: string): string;
  exists(path: string): boolean;
}

/** The value of a string key in an XML property list, or undefined. */
function plistString(plist: string, key: string): string | undefined {
  const match = new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`).exec(plist);
  return match?.[1];
}

/** The program inside a bundle, and the real path of the bundle. */
export interface SmokeBundle {
  readonly bundle: string;
  readonly executable: string;
}

/**
 * Refuses unless `path` is a smoke build: a `.app` strictly inside the real temporary folder
 * whose Info.plist name and identifier, and whose asar `productName`, are the smoke ones. The
 * asar name is what the app reports as its own, so it decides which data folder and keychain
 * item it would use; a bundle that still says "Mocha" is refused whatever else it says.
 */
export function assertSmokeBundle(deps: BundleDeps, path: string, tmpdir: string): SmokeBundle {
  const bundle = deps.realpath(path);
  if (!isStrictlyInside(bundle, deps.realpath(tmpdir)) || !bundle.endsWith('.app')) {
    throw new Error('not an app bundle inside the temporary folder; nothing was started');
  }
  const contents = join(bundle, 'Contents');
  const plist = deps.readFile(join(contents, 'Info.plist'));
  if (plistString(plist, 'CFBundleName') !== SMOKE_NAME) {
    throw new Error(`the bundle is not named "${SMOKE_NAME}"; nothing was started`);
  }
  if (plistString(plist, 'CFBundleIdentifier') !== SMOKE_ID) {
    throw new Error(`the bundle identifier is not ${SMOKE_ID}; nothing was started`);
  }
  const product: unknown = JSON.parse(
    deps.readAsarFile(join(contents, 'Resources', 'app.asar'), 'package.json'),
  );
  const productName =
    typeof product === 'object' && product !== null && 'productName' in product
      ? product.productName
      : undefined;
  if (productName !== SMOKE_NAME) {
    throw new Error(`the app inside the bundle is not named "${SMOKE_NAME}"; nothing was started`);
  }
  const program = plistString(plist, 'CFBundleExecutable');
  if (program === undefined || program === '' || program !== basename(program)) {
    throw new Error('the bundle names no program; nothing was started');
  }
  const executable = join(contents, 'MacOS', program);
  if (!deps.exists(executable)) throw new Error('the bundle has no program; nothing was started');
  return { bundle, executable };
}

/**
 * What the packaged app is started with: its own data folder, a mock keychain (so its cookie
 * store never creates or reads a keychain item), and the debug port on a port of its own.
 */
export const packagedArgs = (folder: string): string[] => [
  `--user-data-dir=${folder}`,
  '--use-mock-keychain',
  `--remote-debugging-port=${PACKAGED_CDP_PORT}`,
  // Chromium's own log, next to the run folder, for `check-packaged` to read.
  '--enable-logging=file',
  `--log-file=${chromeLogFor(folder)}`,
];

/** What the packaged start needs from the machine, injected so tests start and stop nothing real. */
export interface PackagedDeps extends BundleDeps {
  /** Starts the program directly (never through `open`); returns its PID. */
  spawn(executable: string, args: string[]): number;
  /** The output of `ps -axo pid,ppid,lstart`. */
  ps(): string;
  /** The output of `lsof -nP -iTCP:<port> -sTCP:LISTEN`. */
  lsof(port: number): string;
  kill(pid: number): void;
  sleep(ms: number): Promise<void>;
  writeFile(path: string, data: string): void;
}

export interface PackagedOptions {
  /** The smoke `.app` bundle. */
  readonly bundle: string;
  /** The run's throwaway data folder (already made and seeded). */
  readonly folder: string;
  /** The system temporary folder the bundle must be in. */
  readonly tmpdir: string;
  /** Where the windows must load from; the app protocol unless said otherwise. */
  readonly origin?: Origin;
}

/**
 * Stops what `record` started and returns `reason` for the error to raise, with the processes
 * that could not be stopped added when there are any. The reason always survives: a failure to
 * stop is part of the message, never a replacement for it.
 */
async function stopped(deps: PackagedDeps, record: PidRecord, reason: string): Promise<string> {
  try {
    const { stillAlive } = await stopRecord(deps, record);
    return stillAlive.length > 0 ? `${reason}; still running: ${stillAlive.join(', ')}` : reason;
  } catch (error) {
    return `${reason}; stopping it failed: ${error instanceof Error ? error.message : String(error)}`;
  }
}

/**
 * Starts the smoke build on the run folder and writes down every process it started. Refuses a
 * bundle that is not the smoke build, and a busy debug port. Stops what it started, and raises,
 * when the port never comes up, the database does not appear in the run folder, the port listens
 * beyond 127.0.0.1, or a process the run did not start holds it. There is no inspector: the
 * packaged app has it switched off.
 */
export async function startPackaged(
  deps: PackagedDeps,
  options: PackagedOptions,
): Promise<PidRecord> {
  const { executable } = assertSmokeBundle(deps, options.bundle, options.tmpdir);
  const listening = () => parseLsof(deps.lsof(PACKAGED_CDP_PORT));
  if (listening().length > 0) {
    throw new Error(`port ${PACKAGED_CDP_PORT} is busy; nothing was started`);
  }
  const marker: RunMarker = {
    kind: 'packaged',
    port: PACKAGED_CDP_PORT,
    origin: options.origin ?? 'app',
  };
  const root = deps.spawn(executable, packagedArgs(options.folder));
  const file = pidFileFor(options.folder);
  let record = recordOf(root, parsePs(deps.ps()));
  // Written at once, so a run that never comes up can still be stopped.
  deps.writeFile(file, JSON.stringify(record));
  // Says that this is a packaged run, so `capture` and `inject` know which port and rules apply.
  deps.writeFile(runMarkerFor(options.folder), JSON.stringify(marker));
  const track = (): PidRecord => {
    const next = mergeRecord(record, parsePs(deps.ps()));
    if (JSON.stringify(next) !== JSON.stringify(record)) deps.writeFile(file, JSON.stringify(next));
    record = next;
    return record;
  };
  const fail = async (message: string): Promise<never> => {
    throw new Error(await stopped(deps, track(), message));
  };

  let waited = 0;
  while (listening().length === 0) {
    if (waited >= START_WAIT_MS) return fail('the debug port did not come up; stopped');
    await deps.sleep(POLL_MS);
    waited += POLL_MS;
    track();
  }
  // The app makes its database in its data folder when it starts; seeing it in the run folder
  // proves the app uses that folder, and so not the installed app's.
  while (!deps.exists(join(options.folder, DATABASE_FILE))) {
    if (waited >= START_WAIT_MS) {
      return fail('the app did not make its database in the run folder; stopped');
    }
    await deps.sleep(POLL_MS);
    waited += POLL_MS;
    track();
  }

  const listeners = listening();
  const started = track();
  const wide = exposed(listeners);
  if (wide.length > 0) {
    return fail(`the debug port listens beyond 127.0.0.1 (${wide[0]?.address}); stopped`);
  }
  const ours = stillOurs(started, parsePs(deps.ps()));
  if (listeners.some((listener) => !ours.includes(listener.pid))) {
    return fail('the debug port is held by a process this run did not start; stopped');
  }
  return started;
}

/** One entry of the debugger's target list (`/json`). */
export interface Target {
  readonly type: string;
  readonly url: string;
}

/**
 * Whether every window of the packaged app loaded from `app://mocha/`: at least one page, and
 * none from `file://` or anywhere else. Returns the page URLs.
 */
export function assertAppProtocol(targets: readonly Target[]): string[] {
  const pages = targets.filter((target) => target.type === 'page').map((target) => target.url);
  if (pages.length === 0) throw new Error('the app has no window');
  const other = pages.find((url) => !url.startsWith(APP_ORIGIN));
  if (other !== undefined) throw new Error(`a window did not load from ${APP_ORIGIN}: ${other}`);
  return pages;
}

/**
 * Whether every window loaded from where `origin` says. For `file`: at least one page, and every
 * page a `file://` address inside the app's own `app.asar`, so nothing outside the bundle.
 */
export function assertPageOrigin(targets: readonly Target[], origin: Origin): string[] {
  if (origin === 'app') return assertAppProtocol(targets);
  const pages = targets.filter((target) => target.type === 'page').map((target) => target.url);
  if (pages.length === 0) throw new Error('the app has no window');
  const other = pages.find((url) => !url.startsWith('file://') || !url.includes(ASAR_MARK));
  if (other !== undefined)
    throw new Error(`a window did not load from the app's archive: ${other}`);
  return pages;
}

/**
 * Starts the run, then proves with `verify` that it is the run's own and loaded right. When that
 * fails, everything the run started is stopped and the error is raised.
 */
export async function startPackagedVerified(
  deps: PackagedDeps,
  options: PackagedOptions,
  verify: () => Promise<void>,
): Promise<PidRecord> {
  const record = await startPackaged(deps, options);
  try {
    await verify();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(await stopped(deps, record, reason));
  }
  return record;
}

/** The targets of the packaged app's debugger, read from 127.0.0.1 only. */
export async function listTargets(deps: DebugDeps): Promise<Target[]> {
  const text = await deps.fetchText(
    loopbackUrl(
      `http://127.0.0.1:${PACKAGED_CDP_PORT}/json`,
      PACKAGED_CDP_PORT,
      'http:',
    ).toString(),
  );
  const list: unknown = JSON.parse(text);
  if (!Array.isArray(list)) throw new Error('the debugger gave no list of targets');
  return list.flatMap((item: Record<string, unknown>) =>
    typeof item['type'] === 'string' && typeof item['url'] === 'string'
      ? [{ type: item['type'], url: item['url'] }]
      : [],
  );
}

/** What waiting for the windows needs: the targets as they are now, and a clock. */
export interface WindowDeps {
  targets(): Promise<Target[]>;
  sleep(ms: number): Promise<void>;
}

/**
 * Waits, for a bounded time, until the app has at least one window and none is still blank (a
 * window that has not loaded yet shows as `about:blank`), then applies the strict check. A
 * window from `file://` or anywhere else is not blank, so it fails at once.
 */
export async function awaitAppProtocol(
  deps: WindowDeps,
  origin: Origin = 'app',
): Promise<string[]> {
  let targets = await deps.targets();
  const loading = (list: readonly Target[]) => {
    const pages = list.filter((target) => target.type === 'page');
    return pages.length === 0 || pages.some((page) => page.url === 'about:blank');
  };
  for (let waited = 0; loading(targets) && waited < START_WAIT_MS; waited += POLL_MS) {
    await deps.sleep(POLL_MS);
    targets = await deps.targets();
  }
  return assertPageOrigin(targets, origin);
}

/** What the checks of a packaged run read. */
export interface OwnedDeps extends Pick<LaunchDeps, 'readFile' | 'ps' | 'lsof'> {
  /** The windows the debugger lists now. */
  targets(): Promise<Target[]>;
}

/**
 * Refuses, before anything is captured, unless the debug port of the packaged run is the run's
 * own: something listens, on 127.0.0.1 only, every listener is a process the run recorded (with
 * its start time), and every window loaded from `app://mocha/`. Another browser on that port, a
 * port open to the network or a window from `file://` is refused, never captured.
 */
export async function assertPackagedOwned(
  deps: OwnedDeps,
  folder: string,
  origin: Origin = 'app',
): Promise<void> {
  const listeners = parseLsof(deps.lsof(PACKAGED_CDP_PORT));
  if (listeners.length === 0) {
    throw new Error(`nothing of the run listens on port ${PACKAGED_CDP_PORT}`);
  }
  const wide = exposed(listeners);
  if (wide.length > 0) {
    throw new Error(`port ${PACKAGED_CDP_PORT} listens beyond 127.0.0.1 (${wide[0]?.address})`);
  }
  const ours = stillRunning(deps, folder);
  if (listeners.some((listener) => !ours.includes(listener.pid))) {
    throw new Error(`port ${PACKAGED_CDP_PORT} is held by a process this run did not start`);
  }
  assertPageOrigin(await deps.targets(), origin);
}

/** What choosing the capture port reads. */
export interface RouteDeps extends OwnedDeps {
  exists(path: string): boolean;
}

/**
 * The debug port to capture from. With no marker the run is a development run: `devCheck` (the
 * proof for those) runs, and the port is the development one, as before. With a marker, it must
 * be exactly a packaged run's, and the packaged proofs run; a marker that is wrong is refused and
 * never falls back to the development port.
 */
export async function capturePort(
  deps: RouteDeps,
  folder: string,
  devCheck: () => Promise<void>,
): Promise<number> {
  const marker = runMarkerFor(folder);
  if (!deps.exists(marker)) {
    await devCheck();
    return CDP_PORT;
  }
  const { port, origin } = parseRunMarker(deps.readFile(marker));
  await assertPackagedOwned(deps, folder, origin);
  return port;
}

/** Refuses `inject` on a packaged run: it has no inspector to inject through. */
export function assertNotPackaged(deps: Pick<RouteDeps, 'exists'>, folder: string): void {
  if (deps.exists(runMarkerFor(folder))) {
    throw new Error('a packaged run has no inspector; inject works on start runs only');
  }
}
