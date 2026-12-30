import { describe, expect, it } from 'vitest';
import { injectScript } from './inject.ts';
import type { Rpc } from './inspector.ts';

function app(bounds: unknown = { x: 1000, y: 200, width: 150, height: 150 }) {
  const expressions: string[] = [];
  const rpc: Rpc = {
    call: async (_method, params) => {
      const expression = String((params as { expression: string }).expression);
      expressions.push(expression);
      return { result: { value: expression.includes('getBounds') ? bounds : true } };
    },
    close: () => undefined,
  };
  let time = 0;
  const clock = {
    now: () => time,
    sleep: async (ms: number) => {
      time += ms;
    },
  };
  return { rpc, expressions, clock, elapsed: () => time };
}

describe('injectScript', () => {
  it('installs the fake, then plays the script on time, and says how long it ran', async () => {
    const { rpc, expressions, clock, elapsed } = app();
    const ms = await injectScript(
      rpc,
      '[{"move":{"x":300,"y":300}},{"wait":2000},{"idle":9}]',
      clock,
    );
    expect(ms).toBe(2000);
    expect(elapsed()).toBe(2000);
    expect(expressions[0]).toContain('globalThis.__fake ??=');
    expect(expressions.slice(1)).toEqual([
      'Object.assign(globalThis.__fake, {"x":300,"y":300,"idle":0})',
      'Object.assign(globalThis.__fake, {"idle":9})',
    ]);
  });

  it('counts window moves from the window, asking for its bounds only then', async () => {
    const { rpc, expressions, clock } = app();
    await injectScript(rpc, '[{"move":{"x":-60,"y":100,"of":"window"}}]', clock);
    expect(expressions.some((e) => e.includes('getBounds'))).toBe(true);
    expect(expressions.at(-1)).toBe('Object.assign(globalThis.__fake, {"x":940,"y":300,"idle":0})');

    const plain = app();
    await injectScript(plain.rpc, '[{"move":{"x":1,"y":1}}]', plain.clock);
    expect(plain.expressions.some((e) => e.includes('getBounds'))).toBe(false);
  });

  it('touches nothing in the app when the script is wrong', async () => {
    const { rpc, expressions, clock } = app();
    await expect(injectScript(rpc, '[{"fly":1}]', clock)).rejects.toThrow('unknown script command');
    expect(expressions).toEqual([]);
  });
});
