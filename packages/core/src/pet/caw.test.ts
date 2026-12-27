import { describe, expect, it } from 'vitest';
import { type CawState, COOLDOWN_MS, createCawGate, DWELL_MS } from './caw.ts';

const FREE: CawState = {
  soundsOn: true,
  quiet: false,
  flying: false,
  paused: false,
  bubble: false,
};

function gateAt(start = 1_000) {
  let time = start;
  const gate = createCawGate({ now: () => time });
  return {
    gate,
    advance(ms: number) {
      time += ms;
    },
  };
}

describe('createCawGate', () => {
  it('names the dwell and the cooldown', () => {
    expect(DWELL_MS).toBe(300);
    expect(COOLDOWN_MS).toBe(20_000);
  });

  it('allows the first caw', () => {
    expect(gateAt().gate.request(FREE)).toBe(true);
  });

  it.each([
    ['sounds are off', { soundsOn: false }],
    ['Mocha keeps quiet', { quiet: true }],
    ['Mocha is flying', { flying: true }],
    ['Mocha is paused', { paused: true }],
    ['a comment bubble is up', { bubble: true }],
  ] satisfies [string, Partial<CawState>][])('refuses when %s', (_name, change) => {
    expect(gateAt().gate.request({ ...FREE, ...change })).toBe(false);
  });

  it('refuses a second caw within the cooldown, and allows it at exactly the cooldown', () => {
    const { gate, advance } = gateAt();
    gate.request(FREE);

    advance(COOLDOWN_MS - 1);
    expect(gate.request(FREE)).toBe(false);

    advance(1);
    expect(gate.request(FREE)).toBe(true);
  });

  it('starts the cooldown again from an allowed caw', () => {
    const { gate, advance } = gateAt();
    gate.request(FREE);
    advance(COOLDOWN_MS);
    gate.request(FREE);

    advance(COOLDOWN_MS - 1);

    expect(gate.request(FREE)).toBe(false);
  });

  it('does not start the cooldown for a refused request', () => {
    const { gate, advance } = gateAt();
    expect(gate.request({ ...FREE, quiet: true })).toBe(false);

    advance(1);

    expect(gate.request(FREE)).toBe(true);
  });
});
