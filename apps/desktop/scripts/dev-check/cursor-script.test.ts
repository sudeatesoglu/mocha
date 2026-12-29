import { describe, expect, it } from 'vitest';
import {
  type Clock,
  compile,
  JITTER_EVERY_MS,
  MAX_SCRIPT_MS,
  needsWindow,
  parseScript,
  play,
  type Step,
} from './cursor-script.ts';

const ORIGIN = { x: 1000, y: 200 };

describe('parseScript', () => {
  it('reads each command', () => {
    expect(
      parseScript(
        '[{"move":{"x":1,"y":2}},{"move":{"x":-60,"y":100,"of":"window"}},{"wait":5},{"rest":6},{"jitter":{"px":4,"ms":7}},{"idle":3}]',
      ),
    ).toEqual([
      { move: { x: 1, y: 2 } },
      { move: { x: -60, y: 100, of: 'window' } },
      { wait: 5 },
      { rest: 6 },
      { jitter: { px: 4, ms: 7 } },
      { idle: 3 },
    ]);
  });

  it.each([
    ['not json', 'the script is not JSON'],
    ['{}', 'at least one command'],
    ['[]', 'at least one command'],
    ['[3]', 'must be an object'],
    ['[null]', 'must be an object'],
    ['[[1]]', 'must be an object'],
    ['[{}]', 'exactly one command'],
    ['[{"wait":1,"rest":1}]', 'exactly one command'],
    ['[{"fly":1}]', 'unknown script command "fly"'],
    ['[{"move":null}]', 'move needs'],
    ['[{"move":{"x":1}}]', 'move needs'],
    ['[{"move":{"x":1,"y":"2"}}]', 'move needs'],
    ['[{"move":{"x":1,"y":2,"of":"screen"}}]', 'move needs'],
    ['[{"wait":-1}]', 'wait needs'],
    ['[{"wait":"1"}]', 'wait needs'],
    [`[{"rest":${MAX_SCRIPT_MS + 1}}]`, 'rest needs'],
    ['[{"idle":-1}]', 'idle needs'],
    ['[{"idle":"x"}]', 'idle needs'],
    ['[{"jitter":null}]', 'jitter needs'],
    ['[{"jitter":{"px":-1,"ms":1}}]', 'jitter needs'],
    ['[{"jitter":{"px":101,"ms":1}}]', 'jitter needs'],
    ['[{"jitter":{"px":1}}]', 'jitter ms needs'],
  ])('refuses %s', (text, message) => {
    expect(() => parseScript(text)).toThrow(message);
  });
});

describe('needsWindow', () => {
  it('is true only when a move counts from the window', () => {
    expect(needsWindow([{ move: { x: 1, y: 2, of: 'window' } }])).toBe(true);
    expect(needsWindow([{ move: { x: 1, y: 2 } }, { wait: 1 }])).toBe(false);
  });
});

describe('compile', () => {
  it('puts a move at the time it comes, counting window moves from the origin', () => {
    const { steps, durationMs } = compile(
      [{ move: { x: 300, y: 300 } }, { wait: 3000 }, { move: { x: -60, y: 100, of: 'window' } }],
      ORIGIN,
    );
    expect(steps).toEqual([
      { at: 0, cursor: { x: 300, y: 300 }, idle: 0 },
      { at: 3000, cursor: { x: 940, y: 300 }, idle: 0 },
    ]);
    expect(durationMs).toBe(3000);
  });

  it('counts idle up each second of a rest, and a move sets it back to 0', () => {
    const { steps, durationMs } = compile(
      [{ move: { x: 1, y: 1 } }, { rest: 2500 }, { move: { x: 2, y: 2 } }],
      ORIGIN,
    );
    expect(steps).toEqual([
      { at: 0, cursor: { x: 1, y: 1 }, idle: 0 },
      { at: 1000, idle: 1 },
      { at: 2000, idle: 2 },
      { at: 2500, cursor: { x: 2, y: 2 }, idle: 0 },
    ]);
    expect(durationMs).toBe(2500);
  });

  it('keeps counting idle over two rests', () => {
    const { steps } = compile([{ rest: 1000 }, { rest: 1000 }], ORIGIN);
    expect(steps).toEqual([
      { at: 1000, idle: 1 },
      { at: 2000, idle: 2 },
    ]);
  });

  it('sets idle by hand', () => {
    expect(compile([{ idle: 40 }, { rest: 1000 }], ORIGIN).steps).toEqual([
      { at: 0, idle: 40 },
      { at: 1000, idle: 41 },
    ]);
  });

  it('jitters around the starting point, never further than px, then comes back to it', () => {
    const { steps, durationMs } = compile(
      [{ move: { x: 500, y: 500 } }, { jitter: { px: 4, ms: 8000 } }],
      ORIGIN,
    );
    const shake = steps.slice(1, -1);
    expect(shake.length).toBe(Math.ceil(8000 / JITTER_EVERY_MS));
    for (const step of shake) {
      expect(Math.abs((step.cursor?.x ?? 0) - 500)).toBeLessThanOrEqual(4);
      expect(Math.abs((step.cursor?.y ?? 0) - 500)).toBeLessThanOrEqual(4);
      expect(step.idle).toBe(0);
    }
    expect(shake.some((step) => step.cursor?.x !== 500 || step.cursor?.y !== 500)).toBe(true);
    expect(steps.at(-1)).toEqual({ at: 8000, cursor: { x: 500, y: 500 }, idle: 0 });
    expect(durationMs).toBe(8000);
  });

  it('refuses a jitter with no move before it', () => {
    expect(() => compile([{ jitter: { px: 1, ms: 10 } }], ORIGIN)).toThrow('needs a move');
  });

  it('refuses a script that runs too long', () => {
    expect(() => compile([{ wait: MAX_SCRIPT_MS }, { wait: 1 }], ORIGIN)).toThrow('longer than');
  });
});

describe('play', () => {
  it('applies each step at its time and waits out the rest of the script', async () => {
    let time = 0;
    const clock: Clock = {
      now: () => time,
      sleep: async (ms) => {
        time += ms;
      },
    };
    const applied: Array<[number, Step]> = [];
    await play(
      {
        steps: [
          { at: 0, idle: 1 },
          { at: 1500, idle: 2 },
        ],
        durationMs: 4000,
      },
      async (step) => void applied.push([time, step]),
      clock,
    );
    expect(applied).toEqual([
      [0, { at: 0, idle: 1 }],
      [1500, { at: 1500, idle: 2 }],
    ]);
    expect(time).toBe(4000);
  });

  it('does not wait for a step that is already late', async () => {
    let time = 0;
    const clock: Clock = {
      now: () => time,
      sleep: async (ms) => {
        time += ms;
      },
    };
    await play(
      {
        steps: [
          { at: 100, idle: 1 },
          { at: 200, idle: 2 },
        ],
        durationMs: 0,
      },
      async () => {
        time += 500;
      },
      clock,
    );
    expect(time).toBe(1100);
  });
});
