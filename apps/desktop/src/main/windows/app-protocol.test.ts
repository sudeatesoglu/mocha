import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { readFile, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  APP_HOST,
  APP_PRIVILEGES,
  APP_SCHEME,
  appPageUrl,
  containedPath,
  createAppProtocolHandler,
  isInsideRealRoot,
  MIME_TYPES,
  RENDERER_PAGES,
  resolveRendererPath,
} from './app-protocol.ts';

const ROOT = resolve(sep, 'srv', 'renderer');
const ok = (path: string) => resolve(ROOT, path);

describe('the scheme', () => {
  it('is app://mocha, standard, secure and usable by fetch', () => {
    expect(APP_SCHEME).toBe('app');
    expect(APP_HOST).toBe('mocha');
    expect(APP_PRIVILEGES).toEqual({ standard: true, secure: true, supportFetchAPI: true });
  });
});

describe('resolveRendererPath', () => {
  it('finds a page and an asset inside the root', () => {
    expect(resolveRendererPath(ROOT, 'app://mocha/index.html')).toBe(ok('index.html'));
    expect(resolveRendererPath(ROOT, 'app://mocha/assets/index-1a2b.js')).toBe(
      ok('assets/index-1a2b.js'),
    );
  });

  it('ignores the query and the hash', () => {
    expect(resolveRendererPath(ROOT, 'app://mocha/tower.html?tab=2#top')).toBe(ok('tower.html'));
    expect(resolveRendererPath(ROOT, 'app://mocha/tower.html#a?b')).toBe(ok('tower.html'));
  });

  it('accepts a normal percent-encoded name', () => {
    expect(resolveRendererPath(ROOT, 'app://mocha/a%20b.html')).toBe(ok('a b.html'));
  });

  it('refuses another scheme or another host', () => {
    for (const url of [
      'file:///srv/renderer/index.html',
      'http://mocha/index.html',
      'https://mocha/index.html',
      'app://evil/index.html',
      'app://mochax/index.html',
      'app://mocha.evil/index.html',
      'app://user@mocha/index.html',
      'app://mocha:80/index.html',
      'app:/mocha/index.html',
      'app:index.html',
      'mocha/index.html',
      '',
    ]) {
      expect(resolveRendererPath(ROOT, url), url).toBeUndefined();
    }
  });

  it('refuses an empty path, the bare root and a folder', () => {
    for (const url of [
      'app://mocha',
      'app://mocha/',
      'app://mocha?x=1',
      'app://mocha#x',
      'app://mocha/assets/',
    ]) {
      expect(resolveRendererPath(ROOT, url), url).toBeUndefined();
    }
  });

  it('refuses .. and . in every form', () => {
    for (const url of [
      'app://mocha/../secret.html',
      'app://mocha/assets/../../secret.html',
      'app://mocha/assets/..',
      'app://mocha/./index.html',
      'app://mocha/%2e%2e/secret.html',
      'app://mocha/%2E%2E/secret.html',
      'app://mocha/assets/%2e%2e/%2e%2e/secret.html',
      'app://mocha/.%2e/secret.html',
      'app://mocha/%2e/index.html',
    ]) {
      expect(resolveRendererPath(ROOT, url), url).toBeUndefined();
    }
  });

  it('refuses an encoded slash or backslash, a backslash, NUL and a colon', () => {
    for (const url of [
      'app://mocha/..%2fsecret.html',
      'app://mocha/..%2Fsecret.html',
      'app://mocha/assets%2f..%2f..%2fsecret.html',
      'app://mocha/..%5csecret.html',
      'app://mocha/..%5Csecret.html',
      'app://mocha/..\\secret.html',
      'app://mocha/assets\\index.js',
      'app://mocha/index.html%00.png',
      'app://mocha/index.html\0.png',
      'app://mocha/C:/Windows/win.ini',
      'app://mocha/C%3A/x.html',
    ]) {
      expect(resolveRendererPath(ROOT, url), url).toBeUndefined();
    }
  });

  it('refuses absolute paths and empty segments', () => {
    for (const url of [
      'app://mocha//etc/passwd',
      'app://mocha///etc/passwd',
      'app://mocha/assets//index.js',
      'app://mocha/%2fetc/passwd',
    ]) {
      expect(resolveRendererPath(ROOT, url), url).toBeUndefined();
    }
  });

  it('refuses a broken percent sequence', () => {
    expect(resolveRendererPath(ROOT, 'app://mocha/%zz.html')).toBeUndefined();
    expect(resolveRendererPath(ROOT, 'app://mocha/%e0%a4%a.html')).toBeUndefined();
  });

  it('keeps a double-encoded dot as a plain name inside the root', () => {
    // %252e decodes once to the text "%2e", which is a file name, not "..".
    expect(resolveRendererPath(ROOT, 'app://mocha/%252e%252e/x.html')).toBe(ok('%2e%2e/x.html'));
  });

  it('never leaves the root, whatever the root looks like', () => {
    expect(resolveRendererPath(`${ROOT}${sep}`, 'app://mocha/index.html')).toBe(ok('index.html'));
    const sibling = `${ROOT}-private`;
    for (const url of ['app://mocha/../renderer-private/x.html', 'app://mocha/x/../../y.html']) {
      const file = resolveRendererPath(ROOT, url);
      expect(file === undefined || file.startsWith(ROOT + sep)).toBe(true);
      expect(file?.startsWith(sibling)).not.toBe(true);
    }
  });

  it('serves only from the root it is given, never the user data folder', () => {
    const userData = resolve(sep, 'home', 'me', 'Library', 'Application Support', 'Mocha');
    for (const url of [
      'app://mocha/settings.json',
      'app://mocha/mocha.db',
      `app://mocha${userData}/settings.json`,
      'app://mocha/userData/settings.json',
    ]) {
      const file = resolveRendererPath(ROOT, url);
      expect(file === undefined || file.startsWith(ROOT + sep)).toBe(true);
      expect(file?.startsWith(userData)).not.toBe(true);
    }
  });
});

describe('containedPath', () => {
  it('keeps a file below the root and refuses the root, a sibling and any other place', () => {
    expect(containedPath(ROOT, ok('a/b.html'))).toBe(ok('a/b.html'));
    expect(containedPath(ROOT, ROOT)).toBeUndefined();
    expect(containedPath(ROOT, `${ROOT}-private${sep}a.html`)).toBeUndefined();
    expect(containedPath(ROOT, resolve(sep, 'etc', 'passwd'))).toBeUndefined();
  });
});

describe('isInsideRealRoot', () => {
  it('is true when both resolve and the file is below the root', async () => {
    const real = async (path: string) => path;
    expect(await isInsideRealRoot(ROOT, ok('a.html'), real)).toBe(true);
  });

  it('is false when the file resolves outside the root, also to a sibling with the same start', async () => {
    const real = async (path: string) => (path === ROOT ? ROOT : '/etc/passwd');
    expect(await isInsideRealRoot(ROOT, ok('a.html'), real)).toBe(false);
    const sibling = async (path: string) => (path === ROOT ? ROOT : `${ROOT}-private/a.html`);
    expect(await isInsideRealRoot(ROOT, ok('a.html'), sibling)).toBe(false);
  });

  it('is false when the file cannot be resolved', async () => {
    const real = async (path: string) => {
      if (path === ROOT) return ROOT;
      throw new Error('ENOENT');
    };
    expect(await isInsideRealRoot(ROOT, ok('a.html'), real)).toBe(false);
  });
});

describe('createAppProtocolHandler', () => {
  const files: Record<string, string> = {
    [ok('index.html')]: '<!doctype html><title>mocha</title>',
    [ok('assets/app.js')]: 'console.log(1)',
    [ok('assets/app.css')]: 'body{}',
    [ok('assets/sprite.png')]: 'PNG',
    [ok('data.json')]: '{}',
    [ok('logo.svg')]: '<svg/>',
    [ok('font.woff2')]: 'WOFF',
    [ok('index.html.map')]: '{}',
    [ok('run.sh')]: 'echo',
    [ok('README')]: 'text',
  };
  const readFileFake = async (path: string) => {
    const text = files[path];
    if (text === undefined) throw new Error('ENOENT');
    return new TextEncoder().encode(text);
  };
  const handler = createAppProtocolHandler({
    root: ROOT,
    readFile: readFileFake,
    realpath: async (path) => path,
  });
  const get = (path: string, method = 'GET') =>
    handler(new Request(`app://mocha${path}`, { method }));

  it('serves a page with its type and nosniff', async () => {
    const response = await get('/index.html');
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(response.headers.get('Content-Length')).toBe(
      String('<!doctype html><title>mocha</title>'.length),
    );
    expect(await response.text()).toBe('<!doctype html><title>mocha</title>');
  });

  it.each([
    ['/assets/app.js', 'text/javascript; charset=utf-8'],
    ['/assets/app.css', 'text/css; charset=utf-8'],
    ['/assets/sprite.png', 'image/png'],
    ['/data.json', 'application/json; charset=utf-8'],
    ['/logo.svg', 'image/svg+xml'],
    ['/font.woff2', 'font/woff2'],
  ])('serves %s as %s with nosniff', async (path, type) => {
    const response = await get(path);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe(type);
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  it('answers HEAD with the headers and no body', async () => {
    const response = await get('/index.html', 'HEAD');
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
    expect(response.headers.get('Content-Length')).toBe('35');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(await response.text()).toBe('');
  });

  it('answers any other method with 405, Allow and nosniff', async () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      const response = await get('/index.html', method);
      expect(response.status, method).toBe(405);
      expect(response.headers.get('Allow')).toBe('GET, HEAD');
      expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    }
  });

  it('answers 404 for a file type that is not on the list, even if the file exists', async () => {
    for (const path of ['/index.html.map', '/run.sh', '/README']) {
      const response = await get(path);
      expect(response.status, path).toBe(404);
      expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    }
  });

  it('answers 404 for a refused path and for a missing file', async () => {
    for (const path of ['/../x.html', '/%2e%2e/x.html', '/..%2fx.html', '/', '/missing.html']) {
      expect((await get(path)).status, path).toBe(404);
    }
    expect((await handler(new Request('http://mocha/index.html'))).status).toBe(404);
  });

  it('refuses a file whose real path leaves the root', async () => {
    const escaping = createAppProtocolHandler({
      root: ROOT,
      readFile: readFileFake,
      realpath: async (path) => (path === ROOT ? ROOT : '/etc/passwd'),
    });
    expect((await escaping(new Request('app://mocha/index.html'))).status).toBe(404);
  });

  it('knows exactly the listed types', () => {
    expect(Object.keys(MIME_TYPES).sort()).toEqual(
      ['.css', '.html', '.js', '.json', '.png', '.svg', '.woff2'].sort(),
    );
  });
});

describe('with real files and a symbolic link', () => {
  let base: string;
  let root: string;
  const real = createAppProtocolHandler;

  beforeAll(() => {
    base = mkdtempSync(join(tmpdir(), 'mocha-app-protocol-'));
    root = join(base, 'renderer');
    mkdirSync(join(root, 'assets'), { recursive: true });
    mkdirSync(join(base, 'outside'));
    writeFileSync(join(root, 'index.html'), '<p>hello</p>');
    writeFileSync(join(base, 'outside', 'secret.html'), '<p>secret</p>');
    writeFileSync(join(base, 'secret.html'), '<p>secret</p>');
    // A link inside the root that points outside it: to a file and to a folder.
    symlinkSync(join(base, 'secret.html'), join(root, 'link.html'));
    symlinkSync(join(base, 'outside'), join(root, 'assets', 'out'));
  });

  afterAll(() => rmSync(base, { recursive: true, force: true }));

  it('serves a real file and refuses links that lead out of the root', async () => {
    const handler = real({ root, readFile, realpath });
    const page = await handler(new Request('app://mocha/index.html'));
    expect(page.status).toBe(200);
    expect(await page.text()).toBe('<p>hello</p>');
    expect((await handler(new Request('app://mocha/link.html'))).status).toBe(404);
    expect((await handler(new Request('app://mocha/assets/out/secret.html'))).status).toBe(404);
    expect((await handler(new Request('app://mocha/nothing.html'))).status).toBe(404);
  });

  it('works when the root itself is reached through a link', async () => {
    const alias = join(base, 'alias');
    symlinkSync(root, alias);
    const handler = real({ root: alias, readFile, realpath });
    expect((await handler(new Request('app://mocha/index.html'))).status).toBe(200);
  });
});

describe('appPageUrl', () => {
  it('is app://mocha/<page>.html', () => {
    expect(appPageUrl('tower')).toBe('app://mocha/tower.html');
    expect(appPageUrl('index')).toBe('app://mocha/index.html');
  });

  it.each(RENDERER_PAGES)('maps %s to its own html file below the root', (page) => {
    expect(resolveRendererPath(ROOT, appPageUrl(page))).toBe(ok(`${page}.html`));
  });

  it('lists exactly the pages the build makes and the folder holds', () => {
    const config = readFileSync(
      resolve(import.meta.dirname, '../../../electron.vite.config.ts'),
      'utf8',
    );
    const inputs = [...config.matchAll(/resolve\('src\/renderer\/(\w+)\.html'\)/g)].map(
      (m) => m[1],
    );
    const onDisk = readdirSync(resolve(import.meta.dirname, '../../renderer'))
      .filter((name) => name.endsWith('.html'))
      .map((name) => name.slice(0, -'.html'.length));
    expect([...RENDERER_PAGES].sort()).toEqual(inputs.sort());
    expect([...RENDERER_PAGES].sort()).toEqual(onDisk.sort());
  });
});
