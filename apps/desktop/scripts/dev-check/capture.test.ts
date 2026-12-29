import { describe, expect, it } from 'vitest';
import {
  type CaptureDeps,
  capture,
  frameName,
  MAX_CAPTURE_SECONDS,
  MIN_EVERY_MS,
} from './capture.ts';
import type { SocketLike } from './inspector.ts';

function machine(shot: unknown = { data: Buffer.from('PNG').toString('base64') }, port = 9223) {
  const PAGE = `ws://127.0.0.1:${port}/page`;
  const urls: string[] = [];
  const written: Array<[string, string]> = [];
  const sent: string[] = [];
  let time = 0;
  const socket: SocketLike & { closed: boolean } = {
    closed: false,
    onmessage: null,
    onclose: null,
    send(data) {
      const message = JSON.parse(data);
      sent.push(message.method);
      queueMicrotask(() =>
        socket.onmessage?.({ data: JSON.stringify({ id: message.id, result: shot }) }),
      );
    },
    close() {
      socket.closed = true;
    },
  };
  const deps: CaptureDeps = {
    fetchText: async (url) => {
      urls.push(url);
      return JSON.stringify([
        { type: 'background_page', webSocketDebuggerUrl: `ws://127.0.0.1:${port}/other` },
        { type: 'page', webSocketDebuggerUrl: PAGE },
      ]);
    },
    open: async (url) => {
      urls.push(url);
      return socket;
    },
    realpath: (path) => path,
    writeFile: (path, data) => void written.push([path, Buffer.from(data).toString()]),
    sleep: async (ms) => {
      time += ms;
    },
    now: () => time,
  };
  return { deps, urls, written, sent, socket };
}

describe('capture', () => {
  it('takes a screenshot of the page every interval for the seconds asked, from 127.0.0.1 only', async () => {
    const { deps, urls, written, sent, socket } = machine();
    const files = await capture(deps, {
      port: 9223,
      outDir: '/tmp/shots',
      seconds: 1,
      everyMs: 400,
    });

    expect(files).toEqual(['shot-000-0ms.png', 'shot-001-400ms.png', 'shot-002-800ms.png']);
    expect(written.map(([path]) => path)).toEqual(files.map((name) => `/tmp/shots/${name}`));
    expect(written[0]?.[1]).toBe('PNG');
    expect(sent).toEqual([
      'Page.captureScreenshot',
      'Page.captureScreenshot',
      'Page.captureScreenshot',
    ]);
    expect(urls).toEqual(['http://127.0.0.1:9223/json', 'ws://127.0.0.1:9223/page']);
    expect(socket.closed).toBe(true);
  });

  it('refuses a capture that is too long, empty, or too fast, before any connection', async () => {
    const { deps, urls } = machine();
    for (const seconds of [0, -1, MAX_CAPTURE_SECONDS + 1, Number.NaN]) {
      await expect(
        capture(deps, { port: 9223, outDir: '/x', seconds, everyMs: 200 }),
      ).rejects.toThrow('seconds');
    }
    await expect(
      capture(deps, { port: 9223, outDir: '/x', seconds: 1, everyMs: MIN_EVERY_MS - 1 }),
    ).rejects.toThrow('every');
    expect(urls).toEqual([]);
  });

  it('closes the connection when the page gives no screenshot', async () => {
    const { deps, written, socket } = machine({});
    await expect(
      capture(deps, { port: 9223, outDir: '/x', seconds: 1, everyMs: 200 }),
    ).rejects.toThrow('no screenshot');
    expect(written).toEqual([]);
    expect(socket.closed).toBe(true);
  });

  it('uses the port it is given: the one of a packaged run, on 127.0.0.1 only', async () => {
    const { deps, urls } = machine(undefined, 9333);
    await capture(deps, { port: 9333, outDir: '/x', seconds: 0.1, everyMs: 200 });
    expect(urls).toEqual(['http://127.0.0.1:9333/json', 'ws://127.0.0.1:9333/page']);
  });

  it.each([9229, 80, 0, 9334])(
    'refuses port %s, which is not a debug port of a run',
    async (port) => {
      const { deps, urls } = machine();
      await expect(capture(deps, { port, outDir: '/x', seconds: 1, everyMs: 200 })).rejects.toThrow(
        'not a debug port of a run',
      );
      expect(urls).toEqual([]);
    },
  );

  it('names frames by number and time', () => {
    expect(frameName(7, 1250)).toBe('shot-007-1250ms.png');
  });
});
