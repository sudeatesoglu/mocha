import { describe, expect, it } from 'vitest';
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
