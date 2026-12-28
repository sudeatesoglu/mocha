import { describe, expect, it } from 'vitest';
import { chooseLook } from './look-choice.ts';

const BOTH = ['baby', 'adult'] as const;

describe('chooseLook', () => {
  it('changes to another offered look', () => {
    expect(chooseLook({ shown: 'baby', next: 'adult', available: BOTH, flying: false })).toEqual({
      kind: 'change',
      look: 'adult',
    });
  });

  it('does nothing for the look already shown, flying or not', () => {
    for (const flying of [false, true]) {
      expect(chooseLook({ shown: 'baby', next: 'baby', available: BOTH, flying })).toEqual({
        kind: 'same',
        look: 'baby',
      });
    }
  });

  it('refuses a look that is not offered yet', () => {
    expect(
      chooseLook({ shown: 'baby', next: 'adult', available: ['baby'], flying: false }),
    ).toEqual({ kind: 'unavailable', look: 'baby' });
  });

  it('refuses a change while Mocha flies, and keeps the look shown', () => {
    expect(chooseLook({ shown: 'baby', next: 'adult', available: BOTH, flying: true })).toEqual({
      kind: 'busy',
      look: 'baby',
    });
  });
});
