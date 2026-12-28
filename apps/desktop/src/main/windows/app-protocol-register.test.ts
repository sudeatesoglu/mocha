import { describe, expect, it, vi } from 'vitest';
import { APP_PRIVILEGES, APP_SCHEME } from './app-protocol.ts';
import { registerAppScheme, serveAppScheme } from './app-protocol-register.ts';

describe('registerAppScheme', () => {
  it('declares app:// with exactly the three privileges, and never bypasses the CSP', () => {
    const registerSchemesAsPrivileged = vi.fn();

    registerAppScheme({ registerSchemesAsPrivileged });

    expect(registerSchemesAsPrivileged).toHaveBeenCalledExactlyOnceWith([
      { scheme: APP_SCHEME, privileges: APP_PRIVILEGES },
    ]);
    expect(Object.keys(APP_PRIVILEGES).sort()).toEqual(['secure', 'standard', 'supportFetchAPI']);
  });
});

describe('serveAppScheme', () => {
  const setup = () => {
    let handler: ((request: Request) => Promise<Response>) | undefined;
    const handle = vi.fn((_scheme: string, next: (request: Request) => Promise<Response>) => {
      handler = next;
    });
    const readFile = vi.fn(async () => new TextEncoder().encode('<html></html>'));
    const realpath = vi.fn(async (path: string) => path);
    serveAppScheme({ handle }, { root: '/srv/renderer', readFile, realpath });
    return {
      handle,
      readFile,
      call: (url: string, method = 'GET') => handler?.(new Request(url, { method })),
    };
  };

  it('handles the app scheme once', () => {
    const { handle } = setup();

    expect(handle).toHaveBeenCalledOnce();
    expect(handle.mock.calls[0]?.[0]).toBe(APP_SCHEME);
  });

  it('serves a page of the renderer folder', async () => {
    const { call, readFile } = setup();

    const response = await call('app://mocha/tower.html');

    expect(response?.status).toBe(200);
    expect(readFile).toHaveBeenCalledWith('/srv/renderer/tower.html');
  });

  it('refuses a path that is not a plain file name with a 404', async () => {
    const { call, readFile } = setup();

    expect((await call('app://mocha/a%2f..%2fsecret.html'))?.status).toBe(404);
    expect(readFile).not.toHaveBeenCalled();
  });
});
