import { FIXTURE_LOOKS, type FixtureLook } from './fixture.ts';
import { ORIGINS, type Origin } from './packaged.ts';

/** What the command line asks for. */
export type Command =
  | {
      readonly kind: 'start';
      readonly look?: FixtureLook;
      readonly perch: boolean;
      readonly sounds: boolean;
      /** The browser companion on, so `comment` can be used. */
      readonly browser?: true;
    }
  | {
      readonly kind: 'start-packaged';
      readonly app: string;
      readonly origin: Origin;
      readonly look?: FixtureLook;
      readonly perch: boolean;
      readonly sounds: boolean;
    }
  | { readonly kind: 'stop'; readonly folder: string }
  | { readonly kind: 'comment'; readonly folder: string }
  | { readonly kind: 'clean'; readonly folder: string }
  | { readonly kind: 'inject'; readonly folder: string; readonly script: string }
  | {
      readonly kind: 'capture';
      readonly folder: string;
      readonly seconds: number;
      readonly everyMs: number;
      readonly page?: 'comment';
    }
  | { readonly kind: 'check-packaged'; readonly folder: string; readonly seconds: number }
  | { readonly kind: 'scan'; readonly dir: string; readonly run?: string }
  | {
      readonly kind: 'collect';
      readonly folder: string;
      readonly outDir: string;
      readonly label: FixtureLook;
      readonly check: string;
      readonly bundle: string;
    }
  | { readonly kind: 'error'; readonly message: string };

export const USAGE =
  'usage: pnpm dev-check start [--look baby|adult] [--perch] [--sounds] [--browser] | comment <folder> | start-packaged <Mocha Smoke.app> [--look baby|adult] [--perch] [--sounds] [--origin app|file] | check-packaged <folder> [--seconds N] | scan <dir> [--run <folder>] | collect <folder> <outDir> --label baby|adult --check <file> --bundle <app> | stop <folder> | clean <folder> | inject <folder> <script.json> | capture <folder> [--seconds N] [--every MS] [--page comment]';

/** The defaults of `capture`. */
export const DEFAULT_SECONDS = 10;
export const DEFAULT_EVERY_MS = 200;

const error = (message: string): Command => ({ kind: 'error', message });

/** Reads the arguments after `dev-check`; a mistake is an error to print, never a guess. */
export function parseArgs(argv: readonly string[]): Command {
  const [command, ...rest] = argv;
  if (command === 'stop' || command === 'clean' || command === 'comment') {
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
  if (command === 'check-packaged') return parseCheck(rest);
  if (command === 'scan') return parseScan(rest);
  if (command === 'collect') return parseCollect(rest);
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
  let browser = false;
  let origin: Origin = 'app';
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    if (arg === '--perch') perch = true;
    else if (arg === '--sounds') sounds = true;
    else if (arg === '--browser' && app === undefined) browser = true;
    else if (arg === '--origin' && app !== undefined) {
      const value = rest[index + 1];
      if (!ORIGINS.includes(value as Origin)) return error('--origin needs app or file');
      origin = value as Origin;
      index += 1;
    } else if (arg === '--look') {
      const value = rest[index + 1];
      if (value === undefined || value.startsWith('--')) return error('--look needs baby or adult');
      if (!FIXTURE_LOOKS.includes(value as FixtureLook)) return error(`unknown look "${value}"`);
      look = value as FixtureLook;
      index += 1;
    } else return error(`unknown argument "${arg}"`);
  }
  const options = look === undefined ? { perch, sounds } : { look, perch, sounds };
  return app === undefined
    ? { kind: 'start', ...options, ...(browser && { browser }) }
    : { kind: 'start-packaged', app, origin, ...options };
}

function parseScan(rest: readonly string[]): Command {
  const [dir, ...extra] = rest;
  if (dir === undefined || dir.startsWith('--')) return error('scan needs a folder');
  if (extra.length === 0) return { kind: 'scan', dir };
  const [flag, run, ...more] = extra;
  if (flag !== '--run' || more.length > 0) return error('scan takes one folder');
  if (run === undefined || run.startsWith('--')) return error('--run needs a run folder');
  return { kind: 'scan', dir, run };
}

function parseCapture(rest: readonly string[]): Command {
  const [folder, ...flags] = rest;
  if (folder === undefined || folder.startsWith('--')) return error('capture needs a folder');
  let seconds = DEFAULT_SECONDS;
  let everyMs = DEFAULT_EVERY_MS;
  let page: 'comment' | undefined;
  for (let index = 0; index < flags.length; index += 2) {
    const name = flags[index];
    const value = Number(flags[index + 1]);
    if (name === '--page') {
      if (flags[index + 1] !== 'comment') return error('--page needs comment');
      page = 'comment';
      continue;
    }
    if (name !== '--seconds' && name !== '--every') return error(`unknown argument "${name}"`);
    if (flags[index + 1] === undefined || !Number.isFinite(value)) {
      return error(`${name} needs a number`);
    }
    if (name === '--seconds') seconds = value;
    else everyMs = value;
  }
  return { kind: 'capture', folder, seconds, everyMs, ...(page && { page }) };
}

/** The defaults and limits of `check-packaged`. */
export const DEFAULT_CHECK_SECONDS = 10;
export const MAX_CHECK_SECONDS = 600;

function parseCheck(rest: readonly string[]): Command {
  const [folder, ...flags] = rest;
  if (folder === undefined || folder.startsWith('--'))
    return error('check-packaged needs a folder');
  let seconds = DEFAULT_CHECK_SECONDS;
  if (flags.length > 0) {
    const value = Number(flags[1]);
    if (flags[0] !== '--seconds' || flags.length !== 2) {
      return error(`unknown argument "${flags[0]}"`);
    }
    if (!(value > 0 && value <= MAX_CHECK_SECONDS)) {
      return error(`--seconds must be above 0 and at most ${MAX_CHECK_SECONDS}`);
    }
    seconds = value;
  }
  return { kind: 'check-packaged', folder, seconds };
}

function parseCollect(rest: readonly string[]): Command {
  const [folder, outDir, ...flags] = rest;
  if (
    folder === undefined ||
    outDir === undefined ||
    folder.startsWith('--') ||
    outDir.startsWith('--')
  ) {
    return error('collect needs a folder and an output folder');
  }
  const given = new Map<string, string>();
  for (let index = 0; index < flags.length; index += 2) {
    const name = flags[index] as string;
    const value = flags[index + 1];
    if (!['--label', '--check', '--bundle'].includes(name))
      return error(`unknown argument "${name}"`);
    if (value === undefined || value.startsWith('--')) return error(`${name} needs a value`);
    given.set(name, value);
  }
  const label = given.get('--label');
  const check = given.get('--check');
  const bundle = given.get('--bundle');
  if (label === undefined || check === undefined || bundle === undefined) {
    return error('collect needs --label, --check and --bundle');
  }
  if (!FIXTURE_LOOKS.includes(label as FixtureLook)) return error(`unknown look "${label}"`);
  return { kind: 'collect', folder, outDir, label: label as FixtureLook, check, bundle };
}
