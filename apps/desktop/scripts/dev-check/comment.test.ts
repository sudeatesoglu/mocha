import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  EXTENSION_ORIGIN as APP_ORIGIN,
  type BrowserCapabilities,
  type BrowsingContext,
} from '@mocha/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleApiRequest } from '../../src/main/api/api-handler.ts';
import { type ApiServer, startApiServer } from '../../src/main/api/api-server.ts';
import { createSettingsStore } from '../../src/main/settings/settings-store.ts';
import {
  type CommentDeps,
  EXTENSION_ORIGIN,
  madeUpPage,
  newRunPairing,
  postContext,
  sendComment,
} from './comment.ts';
import { settingsFixture } from './fixture.ts';
import { runMarkerFor } from './launch.ts';

const FOLDER = '/tmp/mocha-check-a';
const TOKEN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const STARTED = 'Fri Jan  1 10:00:00 2027';
const PS = `  PID  PPID STARTED\n  100     1 ${STARTED}\n`;
const RECORD = JSON.stringify({ root: 100, pids: [100], starts: { 100: STARTED } });
const listener = (pid: number, address = '127.0.0.1') =>
  `COMMAND PID USER FD TYPE DEVICE SIZE/OFF NODE NAME\nElectron ${pid} jane 30u IPv4 0x1 0t0 TCP ${address}:50000 (LISTEN)\n`;
const SETTINGS = JSON.stringify({ browser: { allowed: true, port: 50_000, token: TOKEN } });

function fake(changes: Partial<CommentDeps> & { settings?: string } = {}) {
  const { settings = SETTINGS, ...rest } = changes;
  const post = vi.fn(async () => 204);
  const deps: CommentDeps = {
    ps: () => PS,
    lsof: () => listener(100),
    readFile: (path) => (path.endsWith('settings.json') ? settings : RECORD),
    exists: () => false,
    verify: async () => {},
    post,
    random: (size) => new Uint8Array(size),
    ...rest,
  };
  return { deps, post };
}

describe('sendComment', () => {
  it('reports a made-up page to the port of the run, and never returns the token', async () => {
    const { deps, post } = fake();

    const page = await sendComment(deps, FOLDER);

    expect(page).toEqual(madeUpPage(deps.random));
    expect(post).toHaveBeenCalledExactlyOnceWith(50_000, TOKEN, JSON.stringify(page));
    expect(JSON.stringify(page)).not.toContain(TOKEN);
  });

  it.each([
    ['a packaged run', { exists: (path: string) => path === runMarkerFor(FOLDER) }, /packaged/],
    [
      'an app that is not the run’s',
      { verify: async () => Promise.reject(new Error('not the run folder')) },
      /not the run folder/,
    ],
    ['a run without --browser', { settings: '{"look":"adult"}' }, /start it with --browser/],
    [
      'a companion switched off',
      { settings: JSON.stringify({ browser: { allowed: false, port: 50_000, token: TOKEN } }) },
      /start it with --browser/,
    ],
    ['nothing listening', { lsof: () => '' }, /nothing of the run listens on port 50000/],
    ['a port held by another app', { lsof: () => listener(999) }, /did not start/],
    [
      'another app beside the run on the port',
      { lsof: () => listener(100) + listener(999).split('\n')[1] },
      /did not start/,
    ],
    ['a port open to the network', { lsof: () => listener(100, '*') }, /beyond 127\.0\.0\.1/],
    ['a run that has stopped', { ps: () => 'PID PPID STARTED\n' }, /did not start/],
  ])('sends nothing for %s', async (_, changes, message) => {
    const { deps, post } = fake(changes);

    await expect(sendComment(deps, FOLDER)).rejects.toThrow(message);
    expect(post).not.toHaveBeenCalled();
  });

  it('does not quote settings it cannot read, which hold the token', async () => {
    const { deps } = fake({ settings: `{"token":"${TOKEN}" oops` });

    await expect(sendComment(deps, FOLDER)).rejects.toThrow(
      /^the settings of the run cannot be read$/,
    );
  });

  it('says which status refused it, without the token', async () => {
    const { deps } = fake({ post: async () => 401 });

    await expect(sendComment(deps, FOLDER)).rejects.toThrow(
      /^the app refused the report with status 401$/,
    );
  });
});

describe('newRunPairing', () => {
  it('makes a port outside the registered ones, never the app’s own', () => {
    expect(newRunPairing((size) => new Uint8Array(size)).port).toBe(49_152);
    expect(newRunPairing((size) => new Uint8Array(size).fill(255)).port).toBe(65_535);
  });

  it('is read by the app’s own settings loader exactly as written', async () => {
    const pairing = newRunPairing(randomBytes);
    const fixture = settingsFixture({ browser: pairing });
    const store = createSettingsStore(
      'settings.json',
      {
        read: async () => JSON.stringify(fixture),
        write: async () => {},
        rename: async () => {},
      },
      { warn: () => {} },
    );

    expect(await store.load()).toMatchObject(fixture);
    expect(pairing.token).toMatch(/^[A-Z2-7]{26}$/);
  });
});

describe('postContext, against the app’s own API', () => {
  let server: ApiServer | { close(): unknown; port: number } | undefined;
  afterEach(() => server?.close());

  it('uses the origin the app expects', () => {
    expect(EXTENSION_ORIGIN).toBe(APP_ORIGIN);
  });

  it('is accepted, and the page arrives as the capabilities allow', async () => {
    const reports: BrowsingContext[] = [];
    const { browser } = settingsFixture({ browser: { port: 50_000, token: TOKEN } }) as {
      browser: { capabilities: BrowserCapabilities };
    };
    server = await startApiServer({
      port: 0,
      logger: { warn: () => {} },
      handle: (request) =>
        handleApiRequest(request, {
          token: TOKEN,
          origin: APP_ORIGIN,
          allowRequest: () => true,
          capabilities: () => browser.capabilities,
          report: (context) => reports.push(context),
          read: () => {},
        }),
    });
    const page = madeUpPage(randomBytes);

    expect(await postContext(server.port, TOKEN, JSON.stringify(page))).toBe(204);
    expect(reports).toEqual([page]);
    expect(await postContext(server.port, 'Z'.repeat(26), JSON.stringify(page))).toBe(401);
  });

  it('gives up when nothing listens', async () => {
    const closed = await startApiServer({
      port: 0,
      logger: { warn: () => {} },
      handle: () => ({ status: 204, headers: {}, body: '' }),
    });
    await closed.close();

    await expect(postContext(closed.port, TOKEN, '{}')).rejects.toThrow('ECONNREFUSED');
  });

  it('gives up on an app that never answers', { timeout: 10_000 }, async () => {
    const silent = createServer(() => {});
    await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));
    server = {
      port: (silent.address() as AddressInfo).port,
      close: () => {
        silent.closeAllConnections();
        silent.close();
      },
    };

    await expect(postContext(server.port, TOKEN, '{}')).rejects.toThrow('did not answer');
  });
});
