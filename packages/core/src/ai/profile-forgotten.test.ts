import { describe, expect, it } from 'vitest';
import {
  addForgotten,
  dropForgotten,
  MAX_FORGOTTEN,
  normaliseForgotten,
  parseForgotten,
} from './profile-forgotten.ts';

describe('normaliseForgotten', () => {
  it('lowercases, trims and collapses spaces', () => {
    expect(normaliseForgotten('  Loud   MUSIC\t now ')).toBe('loud music now');
    expect(normaliseForgotten('İstanbul')).toBe('istanbul');
    expect(normaliseForgotten('   ')).toBe('');
  });
});

describe('addForgotten', () => {
  it('adds the newest at the end, normalised', () => {
    expect(addForgotten(['ravens'], '  Loud  Music ')).toEqual(['ravens', 'loud music']);
  });

  it('keeps a value once, moved to the end', () => {
    expect(addForgotten(['a', 'ravens', 'b'], 'RAVENS')).toEqual(['a', 'b', 'ravens']);
  });

  it('ignores an empty value', () => {
    expect(addForgotten(['a'], '  ')).toEqual(['a']);
  });

  it('is capped, and the oldest entry goes first', () => {
    const full = Array.from({ length: MAX_FORGOTTEN }, (_, i) => `value ${i}`);
    const next = addForgotten(full, 'newest');
    expect(next).toHaveLength(MAX_FORGOTTEN);
    expect(next[0]).toBe('value 1');
    expect(next.at(-1)).toBe('newest');
    expect(next).not.toContain('value 0');
  });

  it('does not change the list it was given', () => {
    const list = ['a'];
    addForgotten(list, 'b');
    expect(list).toEqual(['a']);
  });
});

describe('parseForgotten', () => {
  it('reads a list, dropping what is not a string and repeats', () => {
    expect(parseForgotten(['Ravens', 3, null, ' ravens ', '', 'Tea'])).toEqual(['ravens', 'tea']);
  });

  it('is empty for anything that is not a list, and caps a long one', () => {
    for (const raw of [undefined, null, 'x', 4, { a: 1 }]) expect(parseForgotten(raw)).toEqual([]);
    const many = Array.from({ length: MAX_FORGOTTEN + 10 }, (_, i) => `v${i}`);
    expect(parseForgotten(many)).toEqual(many.slice(-MAX_FORGOTTEN));
  });
});

describe('dropForgotten', () => {
  const update = {
    addressAs: 'Jane',
    interests: ['Ravens', 'Pixel art'],
    currentProjects: ['A desktop pet'],
    dislikes: ['Loud music'],
    workRhythm: 'Usually works about 45 min before a break',
  };

  it('is the same update when nothing was forgotten', () => {
    expect(dropForgotten(update, [])).toBe(update);
  });

  it('drops a forgotten value in any case, with any spaces', () => {
    expect(dropForgotten(update, ['ravens', 'loud music'])).toEqual({
      addressAs: 'Jane',
      interests: ['Pixel art'],
      currentProjects: ['A desktop pet'],
      workRhythm: update.workRhythm,
    });
    expect(
      dropForgotten({ interests: ['  RAVENS ', 'Pixel   art'] }, ['ravens', 'pixel art']),
    ).toEqual({});
  });

  it('drops a value with all the topic words of a forgotten one', () => {
    expect(
      dropForgotten({ interests: ['Watching ravens', 'Loves ravens', 'Ravens and crows', 'Tea'] }, [
        'ravens',
      ]),
    ).toEqual({ interests: ['Tea'] });
    expect(
      dropForgotten({ currentProjects: ['Loves the pixel-art app'] }, ['pixel-art app']),
    ).toEqual({});
  });

  it('drops "Ravens" after "Loves ravens" was deleted', () => {
    expect(dropForgotten({ interests: ['Ravens', 'Tea'] }, ['loves ravens'])).toEqual({
      interests: ['Tea'],
    });
  });

  it('lets through a value that has only some of the words', () => {
    expect(dropForgotten({ interests: ['Rust', 'Game engines'] }, ['rust game engine'])).toEqual({
      interests: ['Rust', 'Game engines'],
    });
  });

  it('compares a value the filter would refuse as it is', () => {
    expect(dropForgotten({ interests: ['ab', 'cd'] }, ['ab'])).toEqual({ interests: ['cd'] });
  });

  it('copes with an update that has no lists', () => {
    expect(dropForgotten({ addressAs: 'Jane' }, ['ravens'])).toEqual({ addressAs: 'Jane' });
    expect(dropForgotten({}, ['ravens'])).toEqual({});
  });

  it('drops the address when it was forgotten', () => {
    expect(dropForgotten({ addressAs: 'JANE', interests: ['Tea'] }, ['jane'])).toEqual({
      interests: ['Tea'],
    });
  });

  it('matches a value as Mocha would keep it, not only as typed', () => {
    expect(dropForgotten({ interests: ['loud music.', 'Tea'] }, ['loud music'])).toEqual({
      interests: ['Tea'],
    });
  });

  it('leaves other values and the rest of the update alone, and does not change its input', () => {
    const before = JSON.stringify(update);
    expect(dropForgotten(update, ['something else'])).toEqual(update);
    dropForgotten(update, ['ravens']);
    expect(JSON.stringify(update)).toBe(before);
  });
});
