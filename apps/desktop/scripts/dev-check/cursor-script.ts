/** One thing a script does to the fake cursor. */
export type Command =
  | { readonly move: Point }
  | { readonly wait: number }
  | { readonly rest: number }
  | { readonly jitter: { readonly px: number; readonly ms: number } }
  | { readonly idle: number };

/** A cursor position; `of: 'window'` counts it from the top left of Mocha's window. */
export interface Point {
  readonly x: number;
  readonly y: number;
  readonly of?: 'window';
}

/** A change to the fake, at a time (in ms) after the script began. */
export interface Step {
  readonly at: number;
  readonly cursor?: { readonly x: number; readonly y: number };
  readonly idle?: number;
}

/** A script is refused when it would run longer than this. */
export const MAX_SCRIPT_MS = 3_600_000;
/** How often a jitter moves the cursor, and how often a rest counts one more second of idle. */
export const JITTER_EVERY_MS = 300;
export const IDLE_EVERY_MS = 1000;

// Eight small moves around the starting point, each at most one unit long in either direction.
const WOBBLE: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-0.75, 0.5],
  [0, -1],
  [0.5, 0.75],
  [-1, 0],
  [0, 1],
  [0.75, -0.5],
  [0, 0],
];

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

function duration(value: unknown, name: string): number {
  if (!isNumber(value) || value < 0 || value > MAX_SCRIPT_MS) {
    throw new Error(`${name} needs a number of ms from 0 to ${MAX_SCRIPT_MS}`);
  }
  return value;
}

function parseCommand(value: unknown): Command {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('a script step must be an object such as {"move":{"x":1,"y":2}}');
  }
  const entries = Object.entries(value);
  const [first, ...more] = entries;
  if (first === undefined || more.length > 0) {
    throw new Error('a script step has exactly one command');
  }
  const [name, argument] = first;
  switch (name) {
    case 'move': {
      const point = argument as { x?: unknown; y?: unknown; of?: unknown } | null;
      if (
        typeof point !== 'object' ||
        point === null ||
        !isNumber(point.x) ||
        !isNumber(point.y) ||
        (point.of !== undefined && point.of !== 'window')
      ) {
        throw new Error('move needs {"x":number,"y":number} and optionally "of":"window"');
      }
      return {
        move:
          point.of === 'window'
            ? { x: point.x, y: point.y, of: 'window' }
            : { x: point.x, y: point.y },
      };
    }
    case 'wait':
      return { wait: duration(argument, 'wait') };
    case 'rest':
      return { rest: duration(argument, 'rest') };
    case 'idle':
      if (!isNumber(argument) || argument < 0 || argument > MAX_SCRIPT_MS / 1000) {
        throw new Error('idle needs a number of seconds of at least 0');
      }
      return { idle: argument };
    case 'jitter': {
      const shake = argument as { px?: unknown; ms?: unknown } | null;
      if (
        typeof shake !== 'object' ||
        shake === null ||
        !isNumber(shake.px) ||
        shake.px < 0 ||
        shake.px > 100
      ) {
        throw new Error('jitter needs {"px":0 to 100,"ms":number}');
      }
      return { jitter: { px: shake.px, ms: duration(shake.ms, 'jitter ms') } };
    }
    default:
      throw new Error(`unknown script command "${name}"`);
  }
}

/** Reads a script: a JSON list of commands. Anything else is refused, never guessed. */
export function parseScript(text: string): Command[] {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('the script is not JSON');
  }
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error('the script must be a list with at least one command');
  }
  return value.map(parseCommand);
}

/** Whether any step places the cursor relative to Mocha's window, so its bounds are needed. */
export function needsWindow(commands: readonly Command[]): boolean {
  return commands.some((command) => 'move' in command && command.move.of === 'window');
}

/**
 * Turns a script into timed changes to the fake. Idle is what the system reports: it counts up
 * while the cursor rests and falls back to 0 on any move or jitter; `idle` sets it by hand.
 * `origin` is the top left of Mocha's window, used for moves with `of: "window"`.
 */
export function compile(
  commands: readonly Command[],
  origin: { readonly x: number; readonly y: number },
): { steps: Step[]; durationMs: number } {
  const steps: Step[] = [];
  let at = 0;
  let idle = 0;
  let cursor: { x: number; y: number } | undefined;
  for (const command of commands) {
    if ('move' in command) {
      const base = command.move.of === 'window' ? origin : { x: 0, y: 0 };
      cursor = { x: base.x + command.move.x, y: base.y + command.move.y };
      idle = 0;
      steps.push({ at, cursor, idle });
    } else if ('wait' in command) {
      at += command.wait;
    } else if ('rest' in command) {
      for (let passed = IDLE_EVERY_MS; passed <= command.rest; passed += IDLE_EVERY_MS) {
        steps.push({ at: at + passed, idle: idle + passed / 1000 });
      }
      idle += Math.floor(command.rest / IDLE_EVERY_MS);
      at += command.rest;
    } else if ('idle' in command) {
      idle = command.idle;
      steps.push({ at, idle });
    } else {
      if (cursor === undefined) throw new Error('jitter needs a move before it');
      const { x, y } = cursor;
      const { px, ms } = command.jitter;
      let index = 0;
      for (let passed = 0; passed < ms; passed += JITTER_EVERY_MS) {
        const [dx, dy] = WOBBLE[index % WOBBLE.length] as readonly [number, number];
        steps.push({
          at: at + passed,
          cursor: { x: x + Math.round(dx * px), y: y + Math.round(dy * px) },
          idle: 0,
        });
        index += 1;
      }
      steps.push({ at: at + ms, cursor: { x, y }, idle: 0 });
      idle = 0;
      at += ms;
    }
  }
  if (at > MAX_SCRIPT_MS) throw new Error(`the script runs longer than ${MAX_SCRIPT_MS} ms`);
  return { steps, durationMs: at };
}

/** The clock a script is played against; tests give it a fake one. */
export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

/** Plays the steps in time order, then waits out the rest of the script. */
export async function play(
  plan: { steps: readonly Step[]; durationMs: number },
  apply: (step: Step) => Promise<void>,
  clock: Clock,
): Promise<void> {
  const begun = clock.now();
  for (const step of plan.steps) {
    await clock.sleep(Math.max(0, step.at - (clock.now() - begun)));
    await apply(step);
  }
  await clock.sleep(Math.max(0, plan.durationMs - (clock.now() - begun)));
}
