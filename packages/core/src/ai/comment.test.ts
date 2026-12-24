import { describe, expect, it } from 'vitest';
import { chooseComment, commentLines } from './comment.ts';

describe('commentLines', () => {
  it('takes the numbers, quotes and markup off each line', () => {
    expect(
      commentLines('1) "Zombies again?"\n\n2. **Day 100**, and still no snacks.\n3: Caw!\n4 - Hm.'),
    ).toEqual(['Zombies again?', 'Day 100, and still no snacks.', 'Caw!', 'Hm.']);
  });

  it('cuts a long line with "…", so it can be told apart', () => {
    expect(commentLines(`1) ${'zombie '.repeat(20)}`)[0]).toMatch(/^zombie zombie .*…$/);
  });

  it('leaves out a lead-in', () => {
    expect(commentLines('Here are three lines:\n1) Caw!')).toEqual(['Caw!']);
  });

  it('keeps nothing of an empty answer', () => {
    expect(commentLines('\n  \n')).toEqual([]);
  });
});

describe('chooseComment', () => {
  const zombies = { context: { kind: 'video' as const, title: 'I Survived 100 Days of Zombies' } };

  it('prefers a line that names something from the page', () => {
    expect(
      chooseComment(['What a day for a bird!', 'Did the zombies ever eat your snacks?'], zombies),
    ).toBe('Did the zombies ever eat your snacks?');
  });

  it('uses the site and what the page is about as details too', () => {
    const fit = {
      context: { kind: 'reading' as const, site: 'en.wikipedia.org' },
      about: { topic: 'Octopuses', gist: 'Octopuses have three hearts.' },
    };
    expect(chooseComment(['I like that.', 'Three hearts? Show-offs.'], fit)).toBe(
      'Three hearts? Show-offs.',
    );
    expect(chooseComment(['I like that.', 'Wikipedia knows everything, huh?'], fit)).toBe(
      'Wikipedia knows everything, huh?',
    );
  });

  it('never says a caption or a cut line', () => {
    expect(
      chooseComment(
        ['Looks like zombies!', "You're watching zombies.", 'I see zombies.', 'Watching zombies…'],
        zombies,
      ),
    ).toBeUndefined();
    expect(chooseComment(['Zombies, but make it…', 'Caw.'], zombies)).toBe('Caw.');
  });

  it('avoids bland words, break talk and what Mocha said lately', () => {
    expect(chooseComment(['Zombies are quite something.', 'Zombie brains, yum!'], zombies)).toBe(
      'Zombie brains, yum!',
    );
    expect(chooseComment(['Zombies need a coffee.', 'Zombie brains, yum!'], zombies)).toBe(
      'Zombie brains, yum!',
    );
    expect(
      chooseComment(['Zombies again, survivor?', 'Who feeds the zombies?'], {
        ...zombies,
        recent: ['Survived? Barely.'],
      }),
    ).toBe('Who feeds the zombies?');
  });

  it('takes the first of equally good lines, and nothing from no lines', () => {
    expect(chooseComment(['Caw.', 'Hm.'], { context: {} })).toBe('Caw.');
    expect(chooseComment([], { context: {} })).toBeUndefined();
  });
});
