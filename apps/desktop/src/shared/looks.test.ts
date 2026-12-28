import { describe, expect, it } from 'vitest';
import {
  AVAILABLE_LOOKS,
  initialLook,
  LOOK_SPRITE_SIZES,
  LOOK_TITLES,
  LOOKS,
  lookFromSearch,
  parseLookName,
  shownLook,
} from './looks.ts';
import { overlaySize, SPRITE_SIZE } from './overlay.ts';

describe('looks', () => {
  it('lists baby and adult, each with a title and a sprite size', () => {
    expect(LOOKS).toEqual(['baby', 'adult']);
    expect(Object.keys(LOOK_TITLES)).toEqual([...LOOKS]);
    expect(LOOK_SPRITE_SIZES).toEqual({ baby: 48, adult: 64 });
    expect(LOOK_SPRITE_SIZES.baby).toBe(SPRITE_SIZE); // the placeholder is drawn at Baby's size
    expect(overlaySize(LOOK_SPRITE_SIZES.baby)).toBe(144);
    expect(overlaySize(LOOK_SPRITE_SIZES.adult)).toBe(192);
  });

  it('offers only looks that are in the list', () => {
    expect(AVAILABLE_LOOKS.every((look) => LOOKS.includes(look))).toBe(true);
  });
});

describe('parseLookName', () => {
  it('accepts the names and nothing else', () => {
    expect(parseLookName('baby')).toBe('baby');
    expect(parseLookName('adult')).toBe('adult');
    for (const bad of ['', 'Baby', '../adult', 'baby/../x', null, undefined, 3, {}]) {
      expect(parseLookName(bad)).toBeUndefined();
    }
  });
});

describe('lookFromSearch', () => {
  it('reads the look from a query string', () => {
    expect(lookFromSearch('?look=baby')).toBe('baby');
    expect(lookFromSearch('?x=1&look=adult')).toBe('adult');
  });

  it('gives nothing for a missing, empty or unknown look', () => {
    for (const search of ['', '?', '?look=', '?look=../adult', '?look=Baby', '?other=baby']) {
      expect(lookFromSearch(search)).toBeUndefined();
    }
  });
});

describe('shownLook', () => {
  it('shows an available choice', () => {
    expect(shownLook('baby')).toBe('baby');
  });

  it('falls back to baby when there is no choice or it is not available', () => {
    expect(shownLook(undefined)).toBe('baby');
    // Adult is saved by a new install but cannot be shown until it ships.
    expect(AVAILABLE_LOOKS.includes('adult')).toBe(false);
    expect(shownLook('adult')).toBe('baby');
  });
});

describe('initialLook', () => {
  it.each([
    [{ hadSettings: false, hadDatabase: false }, 'adult'],
    [{ hadSettings: true, hadDatabase: false }, 'baby'],
    [{ hadSettings: false, hadDatabase: true }, 'baby'],
    [{ hadSettings: true, hadDatabase: true }, 'baby'],
  ] as const)('%j gives %s', (existing, expected) => {
    expect(initialLook(existing)).toBe(expected);
  });
});
