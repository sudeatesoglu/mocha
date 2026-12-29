import { join } from 'node:path';
import { FIXTURE_LOOKS, type FixtureLook } from './fixture.ts';
import {
  createRpc,
  type DebugDeps,
  type DebugEvent,
  evaluate,
  loopbackUrl,
  type Rpc,
} from './inspector.ts';
import {
  chromeLogFor,
  type LaunchDeps,
  POLL_MS,
  runMarkerFor,
  type StopResult,
  stopDev,
} from './launch.ts';
import {
  assertPackagedOwned,
  type OwnedDeps,
  PACKAGED_CDP_PORT,
  parseRunMarker,
} from './packaged.ts';

/**
 * What marks a line of Chromium's own log as an error of the app. Anything else Chromium says at
 * error level (the GPU process, sandbox and so on) is noise: it is counted and shown, never failed.
 */
export const DENY_PATTERNS: ReadonlyArray<{ readonly name: string; readonly pattern: RegExp }> = [
  { name: 'console error', pattern: /:ERROR:CONSOLE/ },
  { name: 'uncaught', pattern: /Uncaught/ },
  { name: 'blocked by the content security policy', pattern: /Refused to/ },
  { name: 'network error', pattern: /net::ERR_/ },
];

/** At most this many lines of each kind, each cut short, so a noisy log cannot fill a summary. */
export const MAX_LINES = 50;
export const MAX_LINE_CHARS = 300;

export interface LogReport {
  /** Lines that match a deny pattern. */
  readonly denied: string[];
  /** Error-level lines that do not; reported, not failed. */
  readonly noise: string[];
  readonly deniedCount: number;
  readonly noiseCount: number;
}

const cut = (line: string): string =>
  line.length > MAX_LINE_CHARS ? `${line.slice(0, MAX_LINE_CHARS)}…` : line;

/** What one line of Chromium's log is: the name of the deny pattern it matches, noise, or neither. */
function kindOfLine(line: string): { denied: string } | 'noise' | undefined {
  const hit = DENY_PATTERNS.find(({ pattern }) => pattern.test(line));
  if (hit !== undefined) return { denied: hit.name };
  return /:ERROR:/.test(line) ? 'noise' : undefined;
}

/** Sorts the lines of Chromium's log into the app's errors and the noise at error level. */
export function classifyLog(text: string): LogReport {
  const denied: string[] = [];
  const noise: string[] = [];
  let deniedCount = 0;
  let noiseCount = 0;
  for (const line of text.split('\n')) {
    const kind = kindOfLine(line);
    if (typeof kind === 'object') {
      deniedCount += 1;
      if (denied.length < MAX_LINES) denied.push(cut(line));
    } else if (kind === 'noise') {
      noiseCount += 1;
      if (noise.length < MAX_LINES) noise.push(cut(line));
    }
  }
  return { denied, noise, deniedCount, noiseCount };
}

const asText = (value: unknown): string => (typeof value === 'string' ? value : '');

/** The error a debugger event reports, or undefined when it is not an error. */
export function errorOfEvent(event: DebugEvent): string | undefined {
  const params = (event.params ?? {}) as Record<string, unknown>;
  if (event.method === 'Runtime.exceptionThrown') {
    const details = (params['exceptionDetails'] ?? {}) as Record<string, unknown>;
    const exception = (details['exception'] ?? {}) as Record<string, unknown>;
    return `exception: ${cut(asText(exception['description']) || asText(details['text']))}`;
  }
  if (event.method === 'Runtime.consoleAPICalled' && params['type'] === 'error') {
    const args = Array.isArray(params['args'])
      ? (params['args'] as Array<Record<string, unknown>>)
      : [];
    const text = args.map((arg) => asText(arg['value']) || asText(arg['description'])).join(' ');
    return `console.error: ${cut(text)}`;
  }
  if (event.method === 'Log.entryAdded') {
    const entry = (params['entry'] ?? {}) as Record<string, unknown>;
    if (entry['level'] === 'error') {
      return `log error: ${cut(asText(entry['text']))} (${asText(entry['url'])})`;
    }
  }
  return undefined;
}

/**
 * Read-only: finds the overlay's canvas and counts its opaque pixels, and reads the look from the
 * page's address (the app loads its page with `?look=`). Changes nothing on the page.
 */
export const PET_PROBE = `(() => {
  const canvas = document.getElementById('mocha');
  if (!(canvas instanceof HTMLCanvasElement)) return null;
  try {
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let opaque = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] === 255) opaque += 1;
    return {
      width: canvas.width,
      height: canvas.height,
      opaque,
      look: new URLSearchParams(location.search).get('look'),
    };
  } catch (error) {
    return { error: String(error) };
  }
})()`;

export interface PetReport {
  readonly width: number;
  readonly height: number;
  readonly opaque: number;
  readonly look: string | null;
}

/** Whether what the probe found is the pet of `look`: drawn (opaque pixels) and the right look. */
export function petDrawn(found: unknown, look: FixtureLook): found is PetReport {
  if (typeof found !== 'object' || found === null) return false;
  const pet = found as Record<string, unknown>;
  return typeof pet['opaque'] === 'number' && pet['opaque'] > 0 && pet['look'] === look;
}

/** What `check-packaged` reads and calls. */
export interface CheckDeps extends OwnedDeps, DebugDeps {
  sleep(ms: number): Promise<void>;
}

export interface CheckSummary {
  readonly ok: boolean;
  readonly origin: string;
  readonly look: string;
  readonly seconds: number;
  readonly pages: string[];
  /** Errors the pages reported while they were watched. */
  readonly errors: string[];
  readonly chromium: LogReport | { readonly missing: true };
  readonly pet: PetReport | null;
}

/** How long to wait for the pet to be drawn, and how long a page may take to answer. */
export const PET_WAIT_MS = 20_000;

/** The look the run was started with, from the settings the harness wrote into its folder. */
function lookOf(deps: Pick<CheckDeps, 'readFile'>, folder: string): FixtureLook {
  const settings: unknown = JSON.parse(deps.readFile(join(folder, 'settings.json')));
  const look =
    typeof settings === 'object' && settings !== null && 'look' in settings
      ? settings.look
      : undefined;
  if (!FIXTURE_LOOKS.includes(look as FixtureLook)) {
    throw new Error('the run has no look in its settings; nothing to compare');
  }
  return look as FixtureLook;
}

/** Opens every page of the packaged app (127.0.0.1 only) and turns on its error reporting. */
async function openPages(deps: DebugDeps, onEvent: (event: DebugEvent) => void): Promise<Rpc[]> {
  const list: unknown = JSON.parse(
    await deps.fetchText(
      loopbackUrl(
        `http://127.0.0.1:${PACKAGED_CDP_PORT}/json`,
        PACKAGED_CDP_PORT,
        'http:',
      ).toString(),
    ),
  );
  const pages = (Array.isArray(list) ? list : []).filter(
    (item: Record<string, unknown>) =>
      item['type'] === 'page' && typeof item['webSocketDebuggerUrl'] === 'string',
  ) as Array<{ webSocketDebuggerUrl: string }>;
  const opened: Rpc[] = [];
  for (const page of pages) {
    const url = loopbackUrl(page.webSocketDebuggerUrl, PACKAGED_CDP_PORT, 'ws:').toString();
    const rpc = createRpc(await deps.open(url), onEvent);
    opened.push(rpc);
    await rpc.call('Runtime.enable', {});
    await rpc.call('Log.enable', {});
  }
  return opened;
}

/**
 * Checks a running packaged run for `seconds`: the port is the run's own (and the windows are
 * where its origin says), no page reports an error, Chromium's own log has none of the deny
 * patterns, and the pet of the run's look is drawn. Reads only; it never changes a page.
 */
export async function checkPackaged(
  deps: CheckDeps,
  folder: string,
  seconds: number,
): Promise<CheckSummary> {
  const { origin } = parseRunMarker(deps.readFile(runMarkerFor(folder)));
  await assertPackagedOwned(deps, folder, origin);
  const look = lookOf(deps, folder);
  const pages = (await deps.targets()).filter((target) => target.type === 'page');
  const errors: string[] = [];
  const rpcs = await openPages(deps, (event) => {
    const error = errorOfEvent(event);
    if (error !== undefined) errors.push(error);
  });
  let pet: PetReport | null = null;
  try {
    let waited = 0;
    while (pet === null && waited < PET_WAIT_MS) {
      for (const rpc of rpcs) {
        const found = await evaluate(rpc, PET_PROBE);
        if (petDrawn(found, look)) pet = found;
      }
      if (pet === null) {
        await deps.sleep(POLL_MS);
        waited += POLL_MS;
      }
    }
    await deps.sleep(Math.max(0, seconds * 1000 - waited));
  } finally {
    for (const rpc of rpcs) rpc.close();
  }
  let chromium: CheckSummary['chromium'];
  try {
    chromium = classifyLog(deps.readFile(chromeLogFor(folder)));
  } catch {
    chromium = { missing: true };
  }
  const ok =
    errors.length === 0 && pet !== null && 'denied' in chromium && chromium.deniedCount === 0;
  return {
    ok,
    origin,
    look,
    seconds,
    pages: pages.map((page) => page.url),
    errors,
    chromium,
    pet,
  };
}

/** What is said about Chromium's log after a run stopped: names and counts, never line text. */
export interface LogCounts {
  /** How many lines matched each deny pattern. */
  readonly denied: Record<string, number>;
  readonly noise: number;
}

/**
 * Counts the lines of Chromium's log by deny pattern and as noise. It reports no line text, for a
 * log that is printed where anyone can read it.
 */
export function countLog(text: string): LogCounts {
  const denied: Record<string, number> = {};
  let noise = 0;
  for (const line of text.split('\n')) {
    const kind = kindOfLine(line);
    if (typeof kind === 'object') denied[kind.denied] = (denied[kind.denied] ?? 0) + 1;
    else if (kind === 'noise') noise += 1;
  }
  return { denied, noise };
}

/** What `stop` reads: everything it needs to stop a run, and to know whether it is a packaged one. */
export type StopDeps = LaunchDeps;

export interface StopReport extends StopResult {
  /** Only for a packaged run: what its Chromium log held once every process had exited. */
  readonly log?: LogCounts | { readonly missing: true };
  /** False when something is still alive, or the log of a packaged run has an error of the app. */
  readonly ok: boolean;
}

/**
 * Stops the run in `folder`, everything it recorded first. Then, for a packaged run only (it has
 * a marker) and only when nothing of it is alive, reads Chromium's log once: a missing log or any
 * line that matches a deny pattern fails, noise is counted. A development run is stopped as before.
 */
export async function stopRun(deps: StopDeps, folder: string): Promise<StopReport> {
  const result = await stopDev(deps, folder);
  const alive = result.stillAlive.length > 0;
  if (!deps.exists(runMarkerFor(folder)) || alive) return { ...result, ok: !alive };
  let log: StopReport['log'];
  try {
    log = countLog(deps.readFile(chromeLogFor(folder)));
  } catch {
    log = { missing: true };
  }
  const clean = 'denied' in log && Object.keys(log.denied).length === 0;
  return { ...result, log, ok: clean };
}
