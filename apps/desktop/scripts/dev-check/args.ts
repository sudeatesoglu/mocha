import { FIXTURE_LOOKS, type FixtureLook } from './fixture.ts';

/** What the command line asks for. */
export type Command =
  | {
      readonly kind: 'start';
      readonly look?: FixtureLook;
      readonly perch: boolean;
      readonly sounds: boolean;
    }
  | {
      readonly kind: 'start-packaged';
      readonly app: string;
      readonly look?: FixtureLook;
      readonly perch: boolean;
      readonly sounds: boolean;
    }
  | { readonly kind: 'stop'; readonly folder: string }
  | { readonly kind: 'clean'; readonly folder: string }
  | { readonly kind: 'inject'; readonly folder: string; readonly script: string }
  | {
      readonly kind: 'capture';
      readonly folder: string;
      readonly seconds: number;
      readonly everyMs: number;
    }
  | { readonly kind: 'error'; readonly message: string };

export const USAGE =
  'usage: pnpm dev-check start [--look baby|adult] [--perch] [--sounds] | start-packaged <Mocha Smoke.app> [--look baby|adult] [--perch] [--sounds] | stop <folder> | clean <folder> | inject <folder> <script.json> | capture <folder> [--seconds N] [--every MS]';

/** The defaults of `capture`. */
export const DEFAULT_SECONDS = 10;
export const DEFAULT_EVERY_MS = 200;

const error = (message: string): Command => ({ kind: 'error', message });

/** Reads the arguments after `dev-check`; a mistake is an error to print, never a guess. */
export function parseArgs(argv: readonly string[]): Command {
  const [command, ...rest] = argv;
  if (command === 'stop' || command === 'clean') {
    const [folder, ...extra] = rest;
    if (folder === undefined || folder.startsWith('--')) return error(`${command} needs a folder`);
    if (extra.length > 0) return error(`${command} takes one folder`);
    return { kind: command, folder };
  }
  if (command === 'inject') {
    const [folder, script, ...extra] = rest;
    if (folder === undefined || script === undefined)
      return error('inject needs a folder and a script');
    if (extra.length > 0 || folder.startsWith('--') || script.startsWith('--')) {
      return error('inject takes a folder and a script');
    }
    return { kind: 'inject', folder, script };
  }
  if (command === 'capture') return parseCapture(rest);
  if (command !== 'start' && command !== 'start-packaged') {
    return error(command === undefined ? 'no command' : `unknown command "${command}"`);
  }
  let app: string | undefined;
  if (command === 'start-packaged') {
    app = rest.shift();
    if (app === undefined || app.startsWith('--')) return error('start-packaged needs an app path');
  }

  let look: FixtureLook | undefined;
  let perch = false;
  let sounds = false;
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    if (arg === '--perch') perch = true;
    else if (arg === '--sounds') sounds = true;
    else if (arg === '--look') {
      const value = rest[index + 1];
      if (value === undefined || value.startsWith('--')) return error('--look needs baby or adult');
      if (!FIXTURE_LOOKS.includes(value as FixtureLook)) return error(`unknown look "${value}"`);
      look = value as FixtureLook;
      index += 1;
    } else return error(`unknown argument "${arg}"`);
  }
  const options = look === undefined ? { perch, sounds } : { look, perch, sounds };
  return app === undefined
    ? { kind: 'start', ...options }
    : { kind: 'start-packaged', app, ...options };
}

function parseCapture(rest: readonly string[]): Command {
  const [folder, ...flags] = rest;
  if (folder === undefined || folder.startsWith('--')) return error('capture needs a folder');
  let seconds = DEFAULT_SECONDS;
  let everyMs = DEFAULT_EVERY_MS;
  for (let index = 0; index < flags.length; index += 2) {
    const name = flags[index];
    const value = Number(flags[index + 1]);
    if (name !== '--seconds' && name !== '--every') return error(`unknown argument "${name}"`);
    if (flags[index + 1] === undefined || !Number.isFinite(value)) {
      return error(`${name} needs a number`);
    }
    if (name === '--seconds') seconds = value;
    else everyMs = value;
  }
  return { kind: 'capture', folder, seconds, everyMs };
}
