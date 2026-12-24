import { describe, expect, it } from 'vitest';
import { INSIGHT_NEWS, INSIGHT_PROBLEM_TEXTS, insightDate } from './chat.ts';

describe('insightDate', () => {
  it('says the day it was written, and which days it is about', () => {
    expect(insightDate(new Date(2026, 10, 30, 9, 15).getTime())).toBe(
      'Written on Monday 30 November, about the seven days before.',
    );
  });
});

describe('the insight texts', () => {
  it('say how to turn it on, and why there is nothing for a week off', () => {
    expect(INSIGHT_PROBLEM_TEXTS.off).toMatch(/“A weekly insight” in Settings/);
    expect(INSIGHT_PROBLEM_TEXTS.quiet).toMatch(/no work in the last seven days/);
    expect(INSIGHT_NEWS).toMatch(/in the Tower/);
  });
});
