import { describe, expect, it, vi } from 'vitest';
import {
  CALL_TIMEOUT_MS,
  checkUserData,
  connect,
  connectVerified,
  createRpc,
  type DebugDeps,
  debuggerUrl,
  evaluate,
  INSTALL_FAKE,
  installFake,
  loopbackUrl,
  type SocketLike,
  setFake,
  windowBounds,
} from './inspector.ts';

const WS = 'ws://127.0.0.1:9229/abc';
const LIST = JSON.stringify([{ type: 'node', webSocketDebuggerUrl: WS }]);

/** A socket that answers each call with `reply(message)`, and remembers what was sent. */
function socket(reply: (message: { id: number; method: string; params: object }) => object | null) {
  const sent: Array<{ id: number; method: string; params: Record<string, unknown> }> = [];
  const fake: SocketLike & { closed: boolean } = {
    closed: false,
    onmessage: null,
    onclose: null,
    send(data) {
      const message = JSON.parse(data);
      sent.push(message);
      const answer = reply(message);
      if (answer)
        queueMicrotask(() =>
          fake.onmessage?.({ data: JSON.stringify({ id: message.id, ...answer }) }),
        );
    },
    close() {
      fake.closed = true;
    },
  };
  return { fake, sent };
}

const deps = (sock: SocketLike, over: Partial<DebugDeps> = {}): DebugDeps & { urls: string[] } => {
  const urls: string[] = [];
  return {
    urls,
    fetchText: async (url) => {
      urls.push(url);
      return LIST;
    },
    open: async (url) => {
      urls.push(url);
      return sock;
    },
    realpath: (path) => path,
    ...over,
  };
};

describe('loopbackUrl', () => {
  it.each([
    ['http://127.0.0.1:9229/json', 9229, 'http:'],
    ['ws://[::1]:9229/x', 9229, 'ws:'],
  ] as const)('accepts %s', (raw, port, protocol) => {
    expect(loopbackUrl(raw, port, protocol).port).toBe(String(port));
  });

  it.each([
    ['ws://0.0.0.0:9229/x', 'ws:'],
    ['ws://192.168.1.5:9229/x', 'ws:'],
    ['ws://localhost:9229/x', 'ws:'],
    ['ws://example.com:9229/x', 'ws:'],
    ['ws://127.0.0.1:9230/x', 'ws:'],
    ['wss://127.0.0.1:9229/x', 'ws:'],
    ['ws://127.0.0.1:9229/x', 'http:'],
  ] as const)('refuses %s', (raw, protocol) => {
    expect(() => loopbackUrl(raw, 9229, protocol)).toThrow('refused');
  });

  it('refuses something that is not a URL', () => {
    expect(() => loopbackUrl('nope', 9229, 'ws:')).toThrow('not a URL');
  });
});

describe('debuggerUrl', () => {
  it('takes the first target with a debugger address, or the first of a type', () => {
    expect(debuggerUrl(LIST, 9229)).toBe(WS);
    const list = JSON.stringify([
      { type: 'other', webSocketDebuggerUrl: 'ws://127.0.0.1:9223/a' },
      { type: 'page', webSocketDebuggerUrl: 'ws://127.0.0.1:9223/b' },
    ]);
    expect(debuggerUrl(list, 9223, 'page')).toBe('ws://127.0.0.1:9223/b');
  });

  it('takes the target of one page by its file name', () => {
    const page = (url: unknown, path: string) => ({
      type: 'page',
      url,
      webSocketDebuggerUrl: `ws://127.0.0.1:9223/${path}`,
    });
    const list = JSON.stringify([
      page(undefined, 'a'),
      page('not a url', 'b'),
      page('http://localhost:5173/index.html', 'c'),
      page('http://localhost:5173/comment.html?x=1', 'd'),
    ]);

    expect(debuggerUrl(list, 9223, 'page', 'comment.html')).toBe('ws://127.0.0.1:9223/d');
    expect(() => debuggerUrl(list, 9223, 'page', 'tower.html')).toThrow('nothing to talk to');
  });

  it('refuses when there is nothing to talk to', () => {
    expect(() => debuggerUrl('[]', 9229)).toThrow('nothing to talk to');
    expect(() => debuggerUrl('{}', 9229)).toThrow('nothing to talk to');
    expect(() => debuggerUrl('[{"type":"node"}]', 9229)).toThrow('nothing to talk to');
    expect(() => debuggerUrl(LIST, 9229, 'page')).toThrow('nothing to talk to');
  });

  it('refuses a debugger address on another host, even when the list came from 127.0.0.1', () => {
    const list = JSON.stringify([{ webSocketDebuggerUrl: 'ws://10.0.0.7:9229/x' }]);
    expect(() => debuggerUrl(list, 9229)).toThrow('refused');
  });
});

describe('createRpc events', () => {
  it('hands what the debugger sends on its own to the listener, and matches no call to it', async () => {
    const { fake } = socket((m) => ({ result: { echoed: m.method } }));
    const seen: Array<{ method: string; params: unknown }> = [];
    const rpc = createRpc(fake, (event) => seen.push(event));
    fake.onmessage?.({ data: JSON.stringify({ method: 'Log.entryAdded', params: { a: 1 } }) });
    fake.onmessage?.({ data: JSON.stringify({ method: 'Runtime.executionContextCreated' }) });
    expect(seen).toEqual([
      { method: 'Log.entryAdded', params: { a: 1 } },
      { method: 'Runtime.executionContextCreated', params: undefined },
    ]);
    expect(await rpc.call('A', {})).toEqual({ echoed: 'A' });
  });

  it('ignores a message that is neither an answer nor an event', () => {
    const { fake } = socket(() => ({ result: {} }));
    const seen: unknown[] = [];
    createRpc(fake, (event) => seen.push(event));
    fake.onmessage?.({ data: '{}' });
    expect(seen).toEqual([]);
  });

  it('ignores events when nobody listens', () => {
    const { fake } = socket(() => ({ result: {} }));
    createRpc(fake);
    expect(() =>
      fake.onmessage?.({ data: JSON.stringify({ method: 'Log.entryAdded', params: {} }) }),
    ).not.toThrow();
  });
});

describe('createRpc', () => {
  it('matches each answer to its call by id', async () => {
    const { fake, sent } = socket((m) => ({ result: { echoed: m.method } }));
    const rpc = createRpc(fake);
    expect(await Promise.all([rpc.call('A', {}), rpc.call('B', { x: 1 })])).toEqual([
      { echoed: 'A' },
      { echoed: 'B' },
    ]);
    expect(sent.map((m) => m.id)).toEqual([1, 2]);
    rpc.close();
    expect(fake.closed).toBe(true);
  });

  it('rejects with the app error, with a default text when it has none', async () => {
    const first = createRpc(socket(() => ({ error: { message: 'bad' } })).fake);
    await expect(first.call('A', {})).rejects.toThrow('bad');
    const second = createRpc(socket(() => ({ error: {} })).fake);
    await expect(second.call('A', {})).rejects.toThrow('the call failed');
  });

  it('ignores a message that is not an answer to a call in flight', async () => {
    const { fake } = socket(() => null);
    const rpc = createRpc(fake);
    fake.onmessage?.({ data: JSON.stringify({ method: 'Event' }) });
    fake.onmessage?.({ data: JSON.stringify({ id: 99, result: 1 }) });
    const call = rpc.call('A', {});
    fake.onmessage?.({ data: JSON.stringify({ id: 1, result: 'ok' }) });
    await expect(call).resolves.toBe('ok');
  });

  it('rejects what is waiting when the connection closes', async () => {
    const { fake } = socket(() => null);
    const call = createRpc(fake).call('A', {});
    fake.onclose?.();
    await expect(call).rejects.toThrow('connection closed');
  });

  it('gives a call up after the timeout', async () => {
    vi.useFakeTimers();
    try {
      const call = createRpc(socket(() => null).fake).call('A', {});
      const settled = expect(call).rejects.toThrow('A timed out');
      await vi.advanceTimersByTimeAsync(CALL_TIMEOUT_MS);
      await settled;
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('connect and evaluate', () => {
  it('only ever uses 127.0.0.1 addresses', async () => {
    const { fake } = socket(() => ({ result: { result: { value: 7 } } }));
    const d = deps(fake);
    const rpc = await connect(d, 9229);
    expect(await evaluate(rpc, '1+1')).toBe(7);
    expect(d.urls).toEqual(['http://127.0.0.1:9229/json', WS]);
  });

  it('asks for the main process context with require, and returns plain values', async () => {
    const { fake, sent } = socket(() => ({ result: { result: { value: 1 } } }));
    await evaluate(createRpc(fake), 'x');
    expect(sent[0]).toMatchObject({
      method: 'Runtime.evaluate',
      params: {
        expression: 'x',
        returnByValue: true,
        awaitPromise: true,
        includeCommandLineAPI: true,
      },
    });
  });

  it('raises what the app could not run, and gives undefined when there is no value', async () => {
    const bad = createRpc(
      socket(() => ({ result: { exceptionDetails: { text: 'Uncaught' } } })).fake,
    );
    await expect(evaluate(bad, 'x')).rejects.toThrow('Uncaught');
    const unknown = createRpc(socket(() => ({ result: { exceptionDetails: {} } })).fake);
    await expect(evaluate(unknown, 'x')).rejects.toThrow('unknown');
    const empty = createRpc(socket(() => ({ result: {} })).fake);
    expect(await evaluate(empty, 'x')).toBeUndefined();
  });
});

describe('checkUserData', () => {
  const d = deps(socket(() => null).fake);

  it('accepts the run folder itself and anything inside it', () => {
    expect(() => checkUserData(d, '/tmp/mocha-check-a', '/tmp/mocha-check-a')).not.toThrow();
    expect(() => checkUserData(d, '/tmp/mocha-check-a/sub', '/tmp/mocha-check-a')).not.toThrow();
  });

  it('follows symlinks on both sides', () => {
    const real = deps(socket(() => null).fake, {
      realpath: (path) => (path.startsWith('/var/') ? `/private${path}` : path),
    });
    expect(() => checkUserData(real, '/var/x/run', '/private/var/x/run')).not.toThrow();
  });

  it.each([
    '/tmp/mocha-check-b',
    '/tmp',
    '/tmp/mocha-check-a/../elsewhere',
    '/Users/me/Documents',
    7,
    undefined,
  ])('refuses %s', (actual) => {
    expect(() => checkUserData(d, actual, '/tmp/mocha-check-a')).toThrow(
      'not using the run folder',
    );
  });

  it('refuses a path that does not exist', () => {
    const missing = deps(socket(() => null).fake, {
      realpath: () => {
        throw new Error('ENOENT');
      },
    });
    expect(() => checkUserData(missing, '/tmp/a', '/tmp/a')).toThrow('not using the run folder');
  });
});

describe('connectVerified', () => {
  it('gives the connection when the app uses the run folder', async () => {
    const { fake, sent } = socket(() => ({ result: { result: { value: '/tmp/mocha-check-a' } } }));
    const rpc = await connectVerified(deps(fake), '/tmp/mocha-check-a');
    expect(sent[0]?.params['expression']).toContain("getPath('userData')");
    expect(fake.closed).toBe(false);
    rpc.close();
  });

  it('closes the connection and throws when the app uses another folder', async () => {
    const { fake, sent } = socket(() => ({ result: { result: { value: '/tmp/other' } } }));
    await expect(connectVerified(deps(fake), '/tmp/mocha-check-a')).rejects.toThrow(
      'not using the run folder',
    );
    expect(fake.closed).toBe(true);
    expect(sent).toHaveLength(1);
  });
});

describe('windowBounds', () => {
  it('reads the window rectangle', async () => {
    const bounds = { x: 1, y: 2, width: 3, height: 4 };
    const rpc = createRpc(socket(() => ({ result: { result: { value: bounds } } })).fake);
    expect(await windowBounds(rpc)).toEqual(bounds);
  });

  it.each([null, 'x', { x: 1, y: 2, width: 3 }])('refuses %j', async (value) => {
    const rpc = createRpc(socket(() => ({ result: { result: { value } } })).fake);
    await expect(windowBounds(rpc)).rejects.toThrow('no window');
  });
});

describe('the fake cursor', () => {
  it('installs by replacing the readings in the app, never by touching the real mouse', async () => {
    const { fake, sent } = socket(() => ({ result: { result: { value: true } } }));
    await installFake(createRpc(fake));
    const expression = String(sent[0]?.params['expression']);
    expect(expression).toBe(INSTALL_FAKE);
    expect(expression).toContain('e.screen.getCursorScreenPoint = ');
    expect(expression).toContain('e.powerMonitor.getSystemIdleTime = ');
    expect(expression).not.toMatch(/setPosition|warp|robot|CGEvent|osascript|sendInputEvent/i);
  });

  it('sets the cursor and idle with numbers only', async () => {
    const { fake, sent } = socket(() => ({ result: { result: { value: 1 } } }));
    const rpc = createRpc(fake);
    await setFake(rpc, { cursor: { x: 3, y: 4 }, idle: 5 });
    await setFake(rpc, { idle: 0 });
    await setFake(rpc, { cursor: { x: 1, y: 2 } });
    expect(sent.map((m) => m.params['expression'])).toEqual([
      'Object.assign(globalThis.__fake, {"x":3,"y":4,"idle":5})',
      'Object.assign(globalThis.__fake, {"idle":0})',
      'Object.assign(globalThis.__fake, {"x":1,"y":2})',
    ]);
  });

  it('refuses anything that is not a finite number', async () => {
    const rpc = createRpc(socket(() => ({ result: {} })).fake);
    await expect(setFake(rpc, { idle: Number.NaN })).rejects.toThrow('numbers only');
    await expect(setFake(rpc, { cursor: { x: Number.POSITIVE_INFINITY, y: 0 } })).rejects.toThrow(
      'numbers only',
    );
  });
});
