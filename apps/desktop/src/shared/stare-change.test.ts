import type { StareKind } from '@mocha/core';
import { describe, expect, it } from 'vitest';
import { parseStareChange, STARE_KINDS } from './stare-change.ts';

describe('parseStareChange', () => {
  it('accepts each kind, and the end, with or without instant', () => {
    for (const kind of ['stare', 'startle', 'end'] as const) {
      expect(parseStareChange({ kind })).toEqual({ kind });
      expect(parseStareChange({ kind, instant: true })).toEqual({ kind, instant: true });
      expect(parseStareChange({ kind, instant: false })).toEqual({ kind, instant: false });
    }
  });

  it('drops anything that is not an object', () => {
    for (const value of [undefined, null, 'stare', 7, true, []]) {
      expect(parseStareChange(value)).toBeUndefined();
    }
  });

  it('drops an unknown or missing kind', () => {
    expect(parseStareChange({})).toBeUndefined();
    expect(parseStareChange({ kind: 'gape' })).toBeUndefined();
    expect(parseStareChange({ kind: 7 })).toBeUndefined();
    expect(parseStareChange({ instant: true })).toBeUndefined();
  });

  it('drops an instant that is not a boolean', () => {
    expect(parseStareChange({ kind: 'stare', instant: 'yes' })).toBeUndefined();
    expect(parseStareChange({ kind: 'stare', instant: 1 })).toBeUndefined();
    expect(parseStareChange({ kind: 'stare', instant: null })).toBeUndefined();
  });

  it('keeps only the known fields', () => {
    expect(parseStareChange({ kind: 'stare', extra: 1 })).toEqual({ kind: 'stare' });
  });
});

describe('STARE_KINDS', () => {
  it('is the same list as core, which the preload cannot import as a value', () => {
    // A Record over core's StareKind fails to compile when core adds or drops a kind.
    const core: Record<StareKind, true> = { stare: true, startle: true };
    expect([...STARE_KINDS].sort()).toEqual(Object.keys(core).sort());
  });
});
