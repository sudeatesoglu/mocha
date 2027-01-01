import { isAbsolute, relative } from 'node:path';
import { INSPECT_PORT } from './launch.ts';

/** The only hosts the harness will talk to. There is no option to change them. */
const LOOPBACK_HOSTS: readonly string[] = ['127.0.0.1', '[::1]'];

/** A WebSocket as the harness uses it; the real one and a test double both fit. */
export interface SocketLike {
  send(data: string): void;
  close(): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
}

/** What the inspector and the screenshot code need from the machine. */
export interface DebugDeps {
  /** GETs a URL and returns the body. Only ever called with a 127.0.0.1 address. */
  fetchText(url: string): Promise<string>;
  /** Opens a WebSocket. Only ever called with a 127.0.0.1 address. */
  open(url: string): Promise<SocketLike>;
  /** Resolves symlinks; throws when the path does not exist. */
  realpath(path: string): string;
}

/** `raw` as a URL, refused unless it is on 127.0.0.1 (or ::1) at the expected port. */
export function loopbackUrl(raw: string, port: number, protocol: 'http:' | 'ws:'): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`not a URL: ${raw}`);
  }
  if (
    !LOOPBACK_HOSTS.includes(url.hostname) ||
    url.port !== String(port) ||
    url.protocol !== protocol
  ) {
    throw new Error(`refused: ${url.host} is not 127.0.0.1:${port}`);
  }
  return url;
}

/** Whether a target's address is the page `file`, such as `comment.html`. */
const isPage = (url: unknown, file: string): boolean =>
  typeof url === 'string' && URL.canParse(url) && new URL(url).pathname.endsWith(`/${file}`);

/**
 * The address of the debugger of a target on `port`, read from its `/json` list: the first one,
 * the first of a type, or the one whose page is `file`.
 */
export function debuggerUrl(listText: string, port: number, type?: string, file?: string): string {
  const list: unknown = JSON.parse(listText);
  const targets = Array.isArray(list) ? (list as Array<Record<string, unknown>>) : [];
  const target = targets.find(
    (item) =>
      typeof item['webSocketDebuggerUrl'] === 'string' &&
      (type === undefined || item['type'] === type) &&
      (file === undefined || isPage(item['url'], file)),
  );
  if (target === undefined) throw new Error(`nothing to talk to on 127.0.0.1:${port}`);
  return loopbackUrl(target['webSocketDebuggerUrl'] as string, port, 'ws:').toString();
}

/** How long one call may take before it is given up. */
export const CALL_TIMEOUT_MS = 10_000;

/** A DevTools-protocol connection: calls are matched to their answers by id. */
export interface Rpc {
  call(method: string, params: object): Promise<unknown>;
  close(): void;
}

/** An event the debugger sends on its own (not the answer to a call). */
export interface DebugEvent {
  readonly method: string;
  readonly params: unknown;
}

export function createRpc(socket: SocketLike, onEvent?: (event: DebugEvent) => void): Rpc {
  let next = 0;
  const pending = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>();
  socket.onmessage = (event) => {
    const message = JSON.parse(String(event.data)) as {
      id?: number;
      method?: string;
      params?: unknown;
      result?: unknown;
      error?: { message?: string };
    };
    if (message.id === undefined && typeof message.method === 'string') {
      onEvent?.({ method: message.method, params: message.params });
      return;
    }
    const waiting = message.id === undefined ? undefined : pending.get(message.id);
    if (message.id === undefined || waiting === undefined) return;
    pending.delete(message.id);
    if (message.error) waiting.reject(new Error(message.error.message ?? 'the call failed'));
    else waiting.resolve(message.result);
  };
  socket.onclose = () => {
    for (const waiting of pending.values()) waiting.reject(new Error('the connection closed'));
    pending.clear();
  };
  return {
    call: (method, params) =>
      new Promise((resolve, reject) => {
        next += 1;
        const id = next;
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`${method} timed out`));
        }, CALL_TIMEOUT_MS);
        pending.set(id, {
          resolve: (value) => {
            clearTimeout(timer);
            resolve(value);
          },
          reject: (error) => {
            clearTimeout(timer);
            reject(error);
          },
        });
        socket.send(JSON.stringify({ id, method, params }));
      }),
    close: () => socket.close(),
  };
}

/** Connects to a target on `port` (127.0.0.1 only). */
export async function connect(
  deps: DebugDeps,
  port: number,
  type?: string,
  file?: string,
): Promise<Rpc> {
  const list = await deps.fetchText(
    loopbackUrl(`http://127.0.0.1:${port}/json`, port, 'http:').toString(),
  );
  return createRpc(await deps.open(debuggerUrl(list, port, type, file)));
}

/** Runs `expression` in the app's main process, which has `require` in this context. */
export async function evaluate(rpc: Rpc, expression: string): Promise<unknown> {
  const answer = (await rpc.call('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
    includeCommandLineAPI: true,
  })) as { result?: { value?: unknown }; exceptionDetails?: { text?: string } };
  if (answer.exceptionDetails) {
    throw new Error(`the app could not run that: ${answer.exceptionDetails.text ?? 'unknown'}`);
  }
  return answer.result?.value;
}

/** Whether `child` is `parent` or inside it (both already resolved). */
function insideOrSame(child: string, parent: string): boolean {
  const path = relative(parent, child);
  return path === '' || (!path.startsWith('..') && !isAbsolute(path));
}

/** Refuses unless the app's data folder is the run's own folder, or inside it. */
export function checkUserData(deps: DebugDeps, actual: unknown, folder: string): void {
  try {
    if (typeof actual === 'string' && insideOrSame(deps.realpath(actual), deps.realpath(folder))) {
      return;
    }
  } catch {
    // A path that does not exist is not the run's folder either.
  }
  throw new Error('the app is not using the run folder as its data folder');
}

/**
 * Connects to the app on 9229 and proves that it is the run's own: its data folder must be the
 * run folder. Otherwise nothing is injected, the connection is closed and the call throws.
 */
export async function connectVerified(deps: DebugDeps, folder: string): Promise<Rpc> {
  const rpc = await connect(deps, INSPECT_PORT);
  try {
    checkUserData(deps, await evaluate(rpc, "require('electron').app.getPath('userData')"), folder);
  } catch (error) {
    rpc.close();
    throw error;
  }
  return rpc;
}

/** Mocha's window rectangle, on the screen. */
export async function windowBounds(
  rpc: Rpc,
): Promise<{ x: number; y: number; width: number; height: number }> {
  const value = (await evaluate(
    rpc,
    '(() => { const w = require("electron").BrowserWindow.getAllWindows()[0]; return w ? w.getBounds() : null })()',
  )) as Record<string, unknown> | null;
  if (
    value === null ||
    typeof value !== 'object' ||
    ![value['x'], value['y'], value['width'], value['height']].every((n) => typeof n === 'number')
  ) {
    throw new Error('Mocha has no window to measure');
  }
  return value as { x: number; y: number; width: number; height: number };
}

/**
 * Replaces the app's cursor and idle readings with a fake the harness sets. Only the running dev
 * process is changed, and the real mouse is never moved or sent an event: the app just stops
 * asking the system. The fake starts from the real readings, so nothing jumps.
 */
export const INSTALL_FAKE = `(() => {
  const e = require('electron');
  globalThis.__fake ??= {
    ...e.screen.getCursorScreenPoint(),
    idle: e.powerMonitor.getSystemIdleTime(),
  };
  e.screen.getCursorScreenPoint = () => ({ x: globalThis.__fake.x, y: globalThis.__fake.y });
  e.powerMonitor.getSystemIdleTime = () => globalThis.__fake.idle;
  return true;
})()`;

export async function installFake(rpc: Rpc): Promise<void> {
  await evaluate(rpc, INSTALL_FAKE);
}

/** Sets the fake cursor and/or idle. Only finite numbers are ever put into the expression. */
export async function setFake(
  rpc: Rpc,
  change: { cursor?: { x: number; y: number }; idle?: number },
): Promise<void> {
  const patch: Record<string, number> = {};
  if (change.cursor) {
    patch['x'] = change.cursor.x;
    patch['y'] = change.cursor.y;
  }
  if (change.idle !== undefined) patch['idle'] = change.idle;
  if (!Object.values(patch).every(Number.isFinite)) throw new Error('the fake takes numbers only');
  await evaluate(rpc, `Object.assign(globalThis.__fake, ${JSON.stringify(patch)})`);
}
