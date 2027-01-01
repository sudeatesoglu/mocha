import { describe, expect, it, vi } from 'vitest';
import { createSaidLately, SAID_LATELY_MS } from './said-lately.ts';

describe('createSaidLately', () => {
  it('keeps the last few comments, oldest first', () => {
    const lately = createSaidLately(() => 0);
    for (const text of ['One.', 'Two.', 'Three.', 'Four.']) lately.add(text);

    expect(lately.list()).toEqual(['Two.', 'Three.', 'Four.']);
  });

  it('forgets comments older than half an hour, and all of them when cleared', () => {
    let now = 0;
    const lately = createSaidLately(() => now);
    lately.add('Old.');
    now = SAID_LATELY_MS - 1;
    lately.add('New.');
    expect(lately.list()).toEqual(['Old.', 'New.']);

    now = SAID_LATELY_MS;
    expect(lately.list()).toEqual(['New.']);
    lately.clear();
    expect(lately.list()).toEqual([]);
  });
});

describe('a line still being written', () => {
  it('is added when nothing was forgotten meanwhile', () => {
    const said = createSaidLately(() => 0);

    said.later()('Caw.');

    expect(said.list()).toEqual(['Caw.']);
  });

  it('is dropped when Mocha forgot in the meantime', () => {
    const said = createSaidLately(() => 0);
    const remember = said.later();

    said.clear();
    remember('Caw.');

    expect(said.list()).toEqual([]);
  });
});

describe('a line to answer', () => {
  function setup() {
    const world = { now: 0 };
    const said = createSaidLately(() => world.now);
    const changed = vi.fn();
    const forgot = vi.fn();
    said.onChange(changed);
    said.onForgot(forgot);
    return { said, world, changed, forgot };
  }

  it('is the newest one, and pending once chosen', () => {
    const { said, changed } = setup();
    expect(said.canAnswer()).toBe(false);
    expect(said.choose()).toBe(false);

    said.add('One.');
    said.add('Two.');
    expect(changed).toHaveBeenCalledTimes(2);
    expect(said.pending()).toBeUndefined();

    expect(said.choose()).toBe(true);
    expect(said.pending()).toBe('Two.');
  });

  it('stays the chosen one when Mocha says something else', () => {
    const { said } = setup();
    said.add('One.');
    said.choose();

    said.add('Two.');

    expect(said.pending()).toBe('One.');
  });

  it('is not offered again once answered', () => {
    const { said, changed, forgot } = setup();
    said.add('Old.');
    said.add('New.');
    said.choose();

    said.answered('New.');

    expect(said.pending()).toBeUndefined();
    expect(said.canAnswer()).toBe(false);
    expect(said.list()).toEqual(['Old.', 'New.']);
    expect(changed).toHaveBeenCalledTimes(3);
    expect(forgot).not.toHaveBeenCalled();
  });

  it('is left alone by an answer to another line', () => {
    const { said } = setup();
    said.answered('Never said.');
    said.add('One.');
    said.choose();

    said.answered('Two.');

    expect(said.pending()).toBe('One.');
  });

  it('is there for half an hour after it was said', () => {
    const { said, world } = setup();
    said.add('Caw.');
    world.now = SAID_LATELY_MS - 1;
    said.choose();
    expect(said.pending()).toBe('Caw.');

    world.now = SAID_LATELY_MS;

    expect(said.pending()).toBeUndefined();
    expect(said.canAnswer()).toBe(false);
  });

  it.each(['expire', 'pending'] as const)(
    'is let go and reported once when %s finds it too old',
    (how) => {
      const { said, world, forgot } = setup();
      said.add('Caw.');
      said.choose();
      world.now = SAID_LATELY_MS - 1;
      said[how]();
      expect(forgot).not.toHaveBeenCalled();

      world.now = SAID_LATELY_MS;
      said[how]();
      said[how]();

      expect(forgot).toHaveBeenCalledOnce();
    },
  );

  it.each(['drop', 'clear'] as const)('is let go on %s, and reported once', (how) => {
    const { said, forgot } = setup();
    said.add('Caw.');
    said.choose();

    said[how]();
    said[how]();

    expect(said.pending()).toBeUndefined();
    expect(forgot).toHaveBeenCalledOnce();
  });

  it('reports nothing when none was chosen', () => {
    const { said, forgot } = setup();
    said.add('Caw.');

    said.clear();

    expect(forgot).not.toHaveBeenCalled();
    expect(said.canAnswer()).toBe(false);
  });
});

describe('a named line to answer', () => {
  it('can be chosen while it is held, fresh and unanswered', () => {
    let now = 0;
    const said = createSaidLately(() => now);
    const one = said.add('One.');
    said.add('Two.');

    expect(said.choose(one)).toBe(true);
    expect(said.pending()).toBe('One.');

    said.answered('One.');
    expect(said.canAnswer(one)).toBe(false);

    const three = said.add('Three.');
    now = SAID_LATELY_MS;
    expect(said.choose(three)).toBe(false);
  });

  it('is gone once forgotten, or pushed out by newer ones', () => {
    const said = createSaidLately(() => 0);
    const first = said.add('First.');
    for (const text of ['Second.', 'Third.', 'Fourth.']) said.add(text);
    expect(said.canAnswer(first)).toBe(false);

    const last = said.add('Last.');
    said.clear();
    expect(said.choose(last)).toBe(false);
  });

  it('is what a line written later hands back, unless forgotten meanwhile', () => {
    const said = createSaidLately(() => 0);
    expect(said.canAnswer(said.later()('Written.'))).toBe(true);

    const late = said.later();
    said.clear();
    expect(late('Too late.')).toBeUndefined();
  });
});
