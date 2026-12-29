import { connect, type DebugDeps, loopbackUrl } from './inspector.ts';
import { CDP_PORT } from './launch.ts';
import { PACKAGED_CDP_PORT } from './packaged.ts';

/** Limits, so a mistyped number cannot fill a disk or hammer the app. */
export const MAX_CAPTURE_SECONDS = 600;
export const MIN_EVERY_MS = 50;

export interface CaptureOptions {
  /** The debug port of the run: the development one or the packaged one, nothing else. */
  readonly port: number;
  /** Where the PNG files go: an existing folder. */
  readonly outDir: string;
  readonly seconds: number;
  readonly everyMs: number;
}

export interface CaptureDeps extends DebugDeps {
  writeFile(path: string, data: Uint8Array): void;
  sleep(ms: number): Promise<void>;
  now(): number;
}

/** The name of frame `index`, taken `elapsed` ms into the capture. */
export const frameName = (index: number, elapsed: number): string =>
  `shot-${String(index).padStart(3, '0')}-${elapsed}ms.png`;

/**
 * Takes screenshots of Mocha's page through the Chromium debugger on 127.0.0.1 at the port of the run, one every
 * `everyMs` for `seconds`, and returns the file names. The screenshots come from the page itself,
 * so nothing outside the app is on them.
 */
export async function capture(deps: CaptureDeps, options: CaptureOptions): Promise<string[]> {
  if (!(options.seconds > 0 && options.seconds <= MAX_CAPTURE_SECONDS)) {
    throw new Error(`seconds must be above 0 and at most ${MAX_CAPTURE_SECONDS}`);
  }
  if (!(options.everyMs >= MIN_EVERY_MS))
    throw new Error(`every must be at least ${MIN_EVERY_MS} ms`);
  if (options.port !== CDP_PORT && options.port !== PACKAGED_CDP_PORT) {
    throw new Error(`port ${options.port} is not a debug port of a run`);
  }
  loopbackUrl(`http://127.0.0.1:${options.port}/json`, options.port, 'http:');
  const rpc = await connect(deps, options.port, 'page');
  const files: string[] = [];
  try {
    const begun = deps.now();
    for (let elapsed = 0; elapsed <= options.seconds * 1000; elapsed = deps.now() - begun) {
      const shot = (await rpc.call('Page.captureScreenshot', { format: 'png' })) as {
        data?: unknown;
      };
      if (typeof shot.data !== 'string') throw new Error('the page gave no screenshot');
      const name = frameName(files.length, elapsed);
      deps.writeFile(`${options.outDir}/${name}`, Buffer.from(shot.data, 'base64'));
      files.push(name);
      await deps.sleep(options.everyMs);
    }
  } finally {
    rpc.close();
  }
  return files;
}
