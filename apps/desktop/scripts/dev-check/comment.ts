import { request } from 'node:http';
import { join } from 'node:path';
import { type LaunchDeps, stillRunning } from './launch.ts';
import { assertNotPackaged } from './packaged.ts';
import { exposed, parseLsof } from './ports.ts';

// Makes a run's Mocha comment on a page (#377): it turns the browser companion on in the
// run's throwaway settings, and later reports a made-up page as the extension would. The
// token lives only in those settings and in the request; nothing here prints it.

/** The only origin the app's API answers (core's EXTENSION_ORIGIN; a test keeps them equal). */
export const EXTENSION_ORIGIN = 'chrome-extension://bklkopgekhoiendfbkifbpmplojpgipp';

/** Where a run is paired: the port its API asks for, and its token. */
export interface RunPairing {
  readonly port: number;
  readonly token: string;
}

type Random = (size: number) => Uint8Array;

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/**
 * A pairing of the run's own. The port is from the range nothing registers, so never the one
 * the installed Mocha asks for: its extension stays paired with it. When the port is taken
 * the app picks another and writes that down.
 */
export function newRunPairing(random: Random): RunPairing {
  const [high = 0, low = 0] = random(2);
  return {
    port: 49_152 + ((high * 256 + low) % 16_384),
    token: [...random(26)].map((byte) => BASE32[byte % 32]).join(''),
  };
}

/** A page that does not exist. Its site is new every time: Mocha comments on a new one only. */
export function madeUpPage(random: Random) {
  const name = Buffer.from(random(4)).toString('hex');
  return { kind: 'video', site: `page-${name}.example`, title: 'Folding a paper boat' } as const;
}

/** POSTs a report to the API on 127.0.0.1 and resolves with the status. No other host. */
export type Post = (port: number, token: string, body: string) => Promise<number>;

const POST_TIMEOUT_MS = 3_000;

export const postContext: Post = (port, token, body) =>
  new Promise((resolve, reject) => {
    const sent = request(
      {
        host: '127.0.0.1',
        port,
        method: 'POST',
        path: '/v1/context',
        headers: {
          Authorization: `Bearer ${token}`,
          Origin: EXTENSION_ORIGIN,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
        },
        agent: false,
        timeout: POST_TIMEOUT_MS,
      },
      (response) => {
        response.resume();
        resolve(response.statusCode as number);
      },
    );
    sent.on('timeout', () => sent.destroy(new Error('the app did not answer the report')));
    sent.on('error', reject);
    sent.end(body);
  });

/** The port and token in a run's settings, as the app last wrote them. */
export function pairingOf(settings: string): RunPairing {
  let browser: { allowed?: unknown; port?: unknown; token?: unknown } | undefined;
  try {
    browser = (JSON.parse(settings) as { browser?: typeof browser }).browser;
  } catch {
    // The parser's own message quotes the file, which holds the token.
    throw new Error('the settings of the run cannot be read');
  }
  const { allowed, port, token } = browser ?? {};
  if (allowed !== true || !Number.isInteger(port) || typeof token !== 'string') {
    throw new Error('this run has no browser companion; start it with --browser');
  }
  return { port: port as number, token };
}

export interface CommentDeps extends Pick<LaunchDeps, 'ps' | 'lsof' | 'readFile' | 'exists'> {
  /** Proves the app answering the debug ports is the run's own; throws when it is not. */
  verify(): Promise<void>;
  post: Post;
  random: Random;
}

/**
 * Reports a made-up page to the run in `folder`. It sends only when every process listening
 * on the API's port is one the run started, and only on the loopback, so the token and the
 * page never reach another app, the installed Mocha included.
 */
export async function sendComment(deps: CommentDeps, folder: string) {
  assertNotPackaged(deps, folder);
  await deps.verify();
  const { port, token } = pairingOf(deps.readFile(join(folder, 'settings.json')));
  const ours = stillRunning(deps, folder);
  const listeners = parseLsof(deps.lsof(port));
  if (listeners.length === 0) throw new Error(`nothing of the run listens on port ${port}`);
  if (listeners.some((listener) => !ours.includes(listener.pid))) {
    throw new Error(`port ${port} is held by a process this run did not start; nothing was sent`);
  }
  if (exposed(listeners).length > 0) {
    throw new Error(`port ${port} listens beyond 127.0.0.1; nothing was sent`);
  }
  const page = madeUpPage(deps.random);
  const status = await deps.post(port, token, JSON.stringify(page));
  if (status !== 204) throw new Error(`the app refused the report with status ${status}`);
  return page;
}
