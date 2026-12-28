import { describe, expect, it } from 'vitest';
import { lookNote, lookOptions } from './look-options.ts';

describe('lookOptions', () => {
  it('offers only the available looks, with the shown one checked', () => {
    expect(lookOptions({ look: 'baby', available: ['baby'], busy: false })).toEqual([
      { value: 'baby', label: 'Baby Mocha', checked: true },
    ]);
  });

  it('lists every available look in order when there are two', () => {
    expect(lookOptions({ look: 'adult', available: ['baby', 'adult'], busy: false })).toEqual([
      { value: 'baby', label: 'Baby Mocha', checked: false },
      { value: 'adult', label: 'Adult Mocha', checked: true },
    ]);
  });

  it('never shows a look that is not available, even if it is the saved one', () => {
    const options = lookOptions({ look: 'baby', available: ['baby'], busy: false });

    expect(options.map((option) => option.value)).not.toContain('adult');
  });
});

describe('lookNote', () => {
  it('says so when Mocha is flying', () => {
    expect(lookNote({ look: 'baby', available: ['baby', 'adult'], busy: true })).toContain(
      'flying',
    );
  });

  it('says more looks are coming while there is one', () => {
    expect(lookNote({ look: 'baby', available: ['baby'], busy: false })).toContain('on their way');
  });

  it('points to the Tower for the hat and scarf once there is a choice', () => {
    expect(lookNote({ look: 'baby', available: ['baby', 'adult'], busy: false })).toContain(
      'Tower',
    );
  });
});
