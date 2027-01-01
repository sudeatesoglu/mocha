export const MAX_REPEATS = 10;
export const MAX_TEMPERATURE = 2;

export interface Options {
  readonly model: string;
  readonly repeats: number;
  /** For the chat cases; the model's own when left out. */
  readonly temperature?: number;
  readonly out?: string;
}

export const USAGE =
  'usage: pnpm chat-eval --model <name> [--repeats 1..10] [--temperature 0..2] [--out <folder>]';

const OPTIONS = ['--model', '--repeats', '--temperature', '--out'];

/** The command line, or why it cannot be used. */
export function parseArgs(args: readonly string[]): Options | { readonly error: string } {
  const values = new Map<string, string>();
  for (let index = 0; index < args.length; index += 2) {
    const name = args[index] as string;
    const value = args[index + 1];
    if (!OPTIONS.includes(name) || values.has(name)) {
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
  const given = values.get('--temperature');
  // Only plain decimals: Number() would also read "" as 0 and "0x1" as 1.
  if (given !== undefined && !(/^\d+(\.\d+)?$/.test(given) && Number(given) <= MAX_TEMPERATURE)) {
    return { error: `--temperature is a number from 0 to ${MAX_TEMPERATURE}` };
  }
  const out = values.get('--out');
  return {
    model,
    repeats,
    ...(given !== undefined && { temperature: Number(given) }),
    ...(out !== undefined && { out }),
  };
}
