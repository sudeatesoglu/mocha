import { extname, resolve, sep } from 'node:path';

/**
 * A safe handler for the `app://mocha/<page>` protocol, which serves the
 * renderer pages instead of `file://` (#45). This file has no Electron import,
 * so every rule is tested without an app; `app-protocol-register.ts` hands it to
 * Electron.
 *
 * It serves files from ONE folder, the built renderer (`root`), and nothing
 * else. It never serves the user's data folder (userData): skins from there,
 * if they ever come, need a handler of their own.
 */

/** The scheme and host of every page: `app://mocha/index.html`. */
export const APP_SCHEME = 'app';
export const APP_HOST = 'mocha';

/** The pages the renderer build makes, each its own `<name>.html` (the overlay is `index`). */
export const RENDERER_PAGES = [
  'index',
  'comment',
  'reminder',
  'ritual',
  'settings',
  'tower',
] as const;
export type RendererPage = (typeof RENDERER_PAGES)[number];

/** The URL of a page when it is served by the handler: `app://mocha/tower.html`. */
export function appPageUrl(page: RendererPage): string {
  return `${APP_SCHEME}://${APP_HOST}/${page}.html`;
}

/**
 * What to give `protocol.registerSchemesAsPrivileged` for the scheme (before
 * the app is ready): a standard scheme, treated as secure, and usable by fetch.
 */
export const APP_PRIVILEGES = {
  standard: true,
  secure: true,
  supportFetchAPI: true,
} as const;

/**
 * The file types the renderer build produces or may load, and how to name
 * them. Anything else is refused, so a stray file in the folder is never sent.
 */
export const MIME_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

/** `app://mocha` then the path, then an optional query or hash (both ignored). */
const APP_URL = /^app:\/\/mocha([^?#]*)(?:[?#].*)?$/i;
/** Encoded slash, backslash or NUL: a path never needs them, so they are refused as written. */
const ENCODED_SEPARATOR = /%2f|%5c|%00/i;

/**
 * Turns `app://mocha/<path>` into an absolute file inside `root`, or
 * undefined when the URL must not be served. Refused: another scheme or
 * host, an empty path or the bare root, `.` and `..` (also encoded), empty
 * segments, backslashes, colons, NUL and absolute paths. It only looks at the
 * text; see `isInsideRealRoot` for symbolic links.
 */
export function resolveRendererPath(root: string, url: string): string | undefined {
  const match = APP_URL.exec(url);
  if (!match) return undefined;
  const rawPath = match[1] as string;
  if (!rawPath.startsWith('/') || ENCODED_SEPARATOR.test(rawPath)) return undefined;
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return undefined; // a malformed % sequence
  }
  if (/[\\\0:]/.test(decoded)) return undefined;
  const segments = decoded.slice(1).split('/');
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    return undefined;
  }
  return containedPath(root, resolve(root, ...segments));
}

/**
 * `file` when it lies strictly below `root` (the check includes the separator,
 * so a sibling folder with the same start does not pass), otherwise undefined.
 * The segments are already clean when this runs; it is the last line of defence.
 */
export function containedPath(root: string, file: string): string | undefined {
  const base = resolve(root);
  return file.startsWith(base + sep) ? file : undefined;
}

/**
 * True when `file` is still inside `root` after symbolic links are followed,
 * so a link in the folder cannot lead out of it. A file that cannot be
 * resolved (missing, unreadable) counts as outside.
 */
export async function isInsideRealRoot(
  root: string,
  file: string,
  realpath: (path: string) => Promise<string>,
): Promise<boolean> {
  try {
    const [realRoot, realFile] = await Promise.all([realpath(root), realpath(file)]);
    return realFile.startsWith(realRoot + sep);
  } catch {
    return false;
  }
}

export interface AppProtocolDeps {
  /** The built renderer folder: the only place anything is served from. */
  root: string;
  readFile: (path: string) => Promise<Uint8Array>;
  realpath: (path: string) => Promise<string>;
}

const plain = (status: number, headers: Record<string, string> = {}): Response =>
  new Response(null, {
    status,
    headers: { 'X-Content-Type-Options': 'nosniff', ...headers },
  });

/**
 * The handler for `protocol.handle('app', ...)`. GET and HEAD only (405
 * otherwise); 404 for a refused path, an unknown file type, a link out of the
 * folder or a file that cannot be read. Every answer says `nosniff`.
 */
export function createAppProtocolHandler(
  deps: AppProtocolDeps,
): (request: Request) => Promise<Response> {
  return async (request) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return plain(405, { Allow: 'GET, HEAD' });
    }
    const file = resolveRendererPath(deps.root, request.url);
    const type = file ? MIME_TYPES[extname(file).toLowerCase()] : undefined;
    if (!file || !type) return plain(404);
    if (!(await isInsideRealRoot(deps.root, file, deps.realpath))) return plain(404);
    let body: Uint8Array;
    try {
      body = await deps.readFile(file);
    } catch {
      return plain(404);
    }
    const headers = { 'Content-Type': type, 'Content-Length': String(body.byteLength) };
    return request.method === 'HEAD'
      ? plain(200, headers)
      : new Response(body, {
          status: 200,
          headers: { 'X-Content-Type-Options': 'nosniff', ...headers },
        });
  };
}
