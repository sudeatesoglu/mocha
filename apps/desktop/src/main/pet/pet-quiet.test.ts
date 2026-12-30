import { describe, expect, it } from 'vitest';
import { createPetQuiet, flightQuiet, stareQuiet } from './pet-quiet.ts';

const calm = { keptQuiet: () => false, dragging: () => false, away: () => false };

describe('createPetQuiet', () => {
  it('is false when nothing asks Mocha to keep still', () => {
    expect(createPetQuiet(calm)()).toBe(false);
  });

  it.each([
    ['the quiet rules', { keptQuiet: () => true }],
    ['a drag', { dragging: () => true }],
    ['the user being away', { away: () => true }],
  ])('is true for %s', (_name, change) => {
    expect(createPetQuiet({ ...calm, ...change })()).toBe(true);
  });

  it('reads every part afresh at each call', () => {
    let dragging = false;
    const quiet = createPetQuiet({ ...calm, dragging: () => dragging });

    expect(quiet()).toBe(false);
    dragging = true;
    expect(quiet()).toBe(true);
  });
});

describe('flightQuiet', () => {
  it('adds Reduce motion to the shared answer', () => {
    expect(
      flightQuiet(
        () => false,
        () => true,
      )(),
    ).toBe(true);
    expect(
      flightQuiet(
        () => false,
        () => false,
      )(),
    ).toBe(false);
    expect(
      flightQuiet(
        () => true,
        () => false,
      )(),
    ).toBe(true);
  });
});

describe('stareQuiet', () => {
  it('stays quiet for a skin that cannot stare', () => {
    expect(
      stareQuiet(
        () => false,
        () => false,
      )(),
    ).toBe(true);
  });

  it('follows the shared answer for a skin that can, and ignores Reduce motion', () => {
    expect(
      stareQuiet(
        () => false,
        () => true,
      )(),
    ).toBe(false);
    expect(
      stareQuiet(
        () => true,
        () => true,
      )(),
    ).toBe(true);
  });
});
