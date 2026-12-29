import { FIXTURE_LOOKS, type FixtureLook } from './fixture.ts';

/** What the command line asks for. */
export type Command =
  | {
      readonly kind: 'start';
      readonly look?: FixtureLook;
      readonly perch: boolean;
      readonly sounds: boolean;
    }
  | { readonly kind: 'stop'; readonly folder: string }
  | { readonly kind: 'clean'; readonly folder: string }
  | { readonly kind: 'error'; readonly message: string };

export const USAGE =
  'usage: pnpm dev-check start [--look baby|adult] [--perch] [--sounds] | stop <folder> | clean <folder>';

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
  if (command !== 'start')
    return error(command === undefined ? 'no command' : `unknown command "${command}"`);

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
  return look === undefined
    ? { kind: 'start', perch, sounds }
    : { kind: 'start', look, perch, sounds };
}
