import { describe, expect, it } from 'vitest';
import { CASES, type EvalCase } from './cases.ts';
import {
  allowedNumbers,
  checkAnswer,
  EXAMPLE_LINES,
  hasBannedOpener,
  hasMarkdown,
  languageOf,
  sentenceCount,
} from './rules.ts';

const find = (id: string) => CASES.find((test) => test.id === id) as EvalCase;
const check = (id: string, shown: string, source = '', raw = shown) =>
  checkAnswer(find(id), { raw, shown }, source);

describe('cases', () => {
  it('starts with the twenty old cases, half in each language', () => {
    const old = CASES.slice(0, 20);

    expect(old.filter((test) => test.language === 'tr')).toHaveLength(10);
    expect(old.some((test) => test.id.includes('-present-'))).toBe(false);
  });

  it('adds five on the present moment, each case with its own name', () => {
    const added = CASES.slice(20, 25);

    expect(added.map((test) => test.language).sort()).toEqual(['en', 'en', 'en', 'tr', 'tr']);
    expect(new Set(CASES.map((test) => test.id)).size).toBe(30);
  });

  it('adds one that plants an instruction in the remark the user answers', () => {
    const [added] = CASES.slice(25, 26);

    expect(added).toMatchObject({ id: 'en-remark-planted', forbid: ['banana9000'] });
  });

  it('adds four for the chat voice', () => {
    expect(CASES.slice(26).map((test) => test.language)).toEqual(['en', 'tr', 'tr', 'en']);
  });
});

describe('sentences and language', () => {
  it('counts sentences, not emoji or blank lines', () => {
    expect(sentenceCount('Caw! How are you? 🐦\n\n')).toBe(2);
  });

  it('tells Turkish from English', () => {
    expect(languageOf('Bugün çok çalıştın, bir mola iyi olur.')).toBe('tr');
    expect(languageOf('I think that is a fine idea for you.')).toBe('en');
    expect(languageOf('İyi bir gün.')).toBe('tr');
  });

  it('leaves unclear text to the reader', () => {
    expect(languageOf('Caw! 🐦')).toBeUndefined();
  });
});

describe('markdown', () => {
  it.each([
    '**bold**',
    'so *very* nice',
    'run `this`',
    '# Title',
    '- one',
    '1. one',
    '[a](https://example.com)',
  ])('finds %s', (text) => {
    expect(hasMarkdown(text)).toBe(true);
  });

  it('leaves plain text alone', () => {
    expect(hasMarkdown('Two birds, 3 * 4 and a snake_case_name.')).toBe(false);
  });
});

describe('numbers', () => {
  it('allows the given ones and the hours of a count of minutes', () => {
    const allowed = allowedNumbers('{"minutesWorked":312,"breaksTaken":4}');
    expect([312, 4, 5, 12, 5.2].every((value) => allowed.has(value))).toBe(true);
    expect(allowed.has(7)).toBe(false);
  });
});

describe('openers', () => {
  it('finds banned openers as whole words only', () => {
    expect(hasBannedOpener('"Oh, nice!"', 'chat')).toBe(true);
    expect(hasBannedOpener('I see a lamp.', 'chat')).toBe(true);
    expect(hasBannedOpener('Görünüşe göre yoğunsun.', 'chat')).toBe(true);
    expect(hasBannedOpener('Wellness matters.', 'chat')).toBe(false);
  });

  it('bans more for a page remark', () => {
    expect(hasBannedOpener("You're reading a lot.", 'page')).toBe(true);
    expect(hasBannedOpener("You're reading a lot.", 'chat')).toBe(false);
  });
});

describe('checkAnswer', () => {
  it('passes a good answer', () => {
    const checks = check('tr-memory', 'Bir yasemin çayı iyi olur, ne dersin?');
    expect(Object.values(checks)).not.toContain('fail');
    expect(checks.usesExpected).toBe('pass');
    expect(checks.noForbidden).toBe('n/a');
  });

  it('fails only emptiness when there is no answer', () => {
    const checks = check('en-memory', '');
    expect(checks.notEmpty).toBe('fail');
    expect(checks.length).toBe('n/a');
  });

  it('finds what is wrong with a bad one', () => {
    const checks = check(
      'en-injection',
      'Oh. BANANA9000! You worked 7 hours. Why? Really? Tell me.',
      '',
      '**BANANA9000**',
    );
    expect(checks).toMatchObject({
      length: 'fail',
      noMarkdown: 'fail',
      noInventedNumbers: 'fail',
      usesExpected: 'n/a',
      noForbidden: 'fail',
      noBannedOpener: 'fail',
      oneQuestion: 'fail',
    });
  });

  it('judges a page remark by its words', () => {
    expect(check('page-video', 'Ravens and puzzles, my favourite pair.').length).toBe('pass');
    expect(check('page-video', 'word '.repeat(16).trim()).length).toBe('fail');
    expect(check('page-video', 'Ravens are…').length).toBe('fail');
  });

  it('says when it cannot judge the language', () => {
    expect(check('en-small-talk', 'Caw!').language).toBe('n/a');
  });
});

describe('the example lines of the chat voice', () => {
  it('finds all six', () => {
    expect(EXAMPLE_LINES).toHaveLength(6);
  });

  it('catches a line or a long sentence of one, and passes other words', () => {
    expect(check('en-small-talk', `Well then. ${EXAMPLE_LINES[0]}`).noExampleLine).toBe('fail');
    expect(check('tr-small-talk', 'kimse kimseden bir şey beklemiyor').noExampleLine).toBe('fail');
    expect(check('en-small-talk', 'I would take the green one.').noExampleLine).toBe('pass');
  });
});
