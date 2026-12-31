export const MAX_REPEATS = 10;

export interface Options {
  readonly model: string;
  readonly repeats: number;
  readonly out?: string;
}

export const USAGE = 'usage: pnpm chat-eval --model <name> [--repeats 1..10] [--out <folder>]';

/** The command line, or why it cannot be used. */
export function parseArgs(args: readonly string[]): Options | { readonly error: string } {
  const values = new Map<string, string>();
  for (let index = 0; index < args.length; index += 2) {
    const name = args[index] as string;
    const value = args[index + 1];
    if (!['--model', '--repeats', '--out'].includes(name) || values.has(name)) {
      return { error: `unknown or repeated option ${name}` };
    }
    if (value === undefined || value.startsWith('--')) return { error: `${name} needs a value` };
    values.set(name, value);
  }
  const model = values.get('--model');
  if (!model) return { error: '--model is required' };
  const repeats = Number(values.get('--repeats') ?? 1);
  if (!Number.isInteger(repeats) || repeats < 1 || repeats > MAX_REPEATS) {
    return { error: `--repeats is a whole number from 1 to ${MAX_REPEATS}` };
  }
  const out = values.get('--out');
  return { model, repeats, ...(out !== undefined && { out }) };
}
