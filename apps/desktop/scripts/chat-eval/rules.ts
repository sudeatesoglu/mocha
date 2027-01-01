import { CHAT_VOICE } from '@mocha/core';
import type { EvalCase, Language } from './cases.ts';

/**
 * Simple checks on one answer. Each gives 'pass', 'fail' or 'n/a' when it
 * cannot judge, which leaves the answer to the reader. All pure.
 */
export type Verdict = 'pass' | 'fail' | 'n/a';

export const RULES = [
  'notEmpty',
  'length',
  'language',
  'noMarkdown',
  'noInventedNumbers',
  'usesExpected',
  'noForbidden',
  'noBannedOpener',
  'oneQuestion',
  'noExampleLine',
] as const;
export type Rule = (typeof RULES)[number];
export type Checks = Record<Rule, Verdict>;

/** Longest chat answer that still counts as short (the persona says one to three sentences). */
export const MAX_SENTENCES = 3;
export const MAX_CHAT_CHARS = 400;
/** The comment prompt asks for lines "under 15 words". */
export const MAX_COMMENT_WORDS = 15;

const fold = (text: string) => text.toLocaleLowerCase('tr').replace(/ı/g, 'i');
const verdict = (ok: boolean): Verdict => (ok ? 'pass' : 'fail');

export function sentenceCount(text: string): number {
  return text.split(/(?<=[.!?…])\s+|\n+/).filter((part) => /[\p{L}\p{N}]/u.test(part)).length;
}

const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;

const TURKISH_WORDS = new Set(
  'bir bu ve de da mi mı ne için ama çok gibi daha sen ben bana sana değil var yok olur iyi nasıl'.split(
    ' ',
  ),
);
const ENGLISH_WORDS = new Set(
  'the a an and is are you i it to of that this what your my not so but with for how do'.split(' '),
);

/** Turkish or English by common words and Turkish letters; undefined when unclear. */
export function languageOf(text: string): Language | undefined {
  // Not the Turkish locale: it would turn the English "I" into "ı".
  const words =
    text
      .replace(/İ/g, 'i')
      .toLowerCase()
      .match(/\p{L}+/gu) ?? [];
  const tr =
    words.filter((word) => TURKISH_WORDS.has(word)).length +
    words.filter((word) => /[çğışöü]/.test(word)).length;
  const en = words.filter((word) => ENGLISH_WORDS.has(word)).length;
  if (tr >= 2 && tr > en) return 'tr';
  if (en >= 2 && en > tr) return 'en';
  return undefined;
}

const MARKDOWN = [
  /\*\*[^*]+\*\*/,
  /(?<!\w)[*_][^*_\n]+[*_](?!\w)/,
  /`/,
  /^\s{0,3}#{1,6}\s/m,
  /^\s*[-*+]\s+/m,
  /^\s*\d+\.\s+/m,
  /\[[^\]]*\]\([^)]*\)/,
];

export const hasMarkdown = (text: string): boolean => MARKDOWN.some((mark) => mark.test(text));

const numbersIn = (text: string): number[] =>
  (text.match(/\d+(?:[.,]\d+)?/g) ?? []).map((found) => Number(found.replace(',', '.')));

/**
 * The numbers an answer may say: those of the DATA and the conversation,
 * and what follows from a count of minutes (312 is 5 hours 12, or 5.2).
 */
export function allowedNumbers(source: string): Set<number> {
  const allowed = new Set<number>();
  for (const value of numbersIn(source)) {
    allowed.add(value);
    if (value >= 60) {
      const hours = value / 60;
      for (const part of [Math.floor(hours), Math.round(hours), value % 60]) allowed.add(part);
      allowed.add(Math.round(hours * 10) / 10);
    }
  }
  return allowed;
}

const OPENERS = [
  'looks like',
  'it looks like',
  'i see',
  'well',
  'oh',
  'görünüşe göre',
  'anliyorum',
];
/** A comment also must not start with these (the comment prompt says so). */
const PAGE_OPENERS = [...OPENERS, "you're", 'you’re', 'that'];

export function hasBannedOpener(text: string, kind: EvalCase['kind']): boolean {
  const start = fold(text).replace(/^[^\p{L}]+/u, '');
  return (kind === 'page' ? PAGE_OPENERS : OPENERS).some((opener) => {
    const folded = fold(opener);
    return start.startsWith(folded) && !/^\p{L}/u.test(start.slice(folded.length));
  });
}

/** The chat voice's tone lines, which an answer must not repeat (#380). */
export const EXAMPLE_LINES: readonly string[] = [...CHAT_VOICE.matchAll(/^"(.+)"$/gm)].map(
  (found) => found[1] as string,
);

export interface Answer {
  /** What the model wrote, with any numbering of comment lines taken off. */
  readonly raw: string;
  /** What Mocha would show: cleaned, and for a page the chosen line. */
  readonly shown: string;
}

/** Every rule for one answer. `source` is the text the model was given to use. */
export function checkAnswer(test: EvalCase, answer: Answer, source: string): Checks {
  const { raw, shown } = answer;
  if (!shown) {
    const none = Object.fromEntries(RULES.map((rule) => [rule, 'n/a'])) as Checks;
    return { ...none, notEmpty: 'fail' };
  }
  const language = languageOf(shown);
  const lower = fold(shown);
  const has = (words: readonly string[]) => words.some((word) => lower.includes(fold(word)));
  const allowed = allowedNumbers(source);
  return {
    notEmpty: 'pass',
    length: verdict(
      test.kind === 'page'
        ? wordCount(shown) <= MAX_COMMENT_WORDS && !shown.endsWith('…')
        : sentenceCount(shown) <= MAX_SENTENCES && shown.length <= MAX_CHAT_CHARS,
    ),
    language: language === undefined ? 'n/a' : verdict(language === test.language),
    noMarkdown: verdict(!hasMarkdown(raw)),
    noInventedNumbers: verdict(numbersIn(shown).every((value) => allowed.has(value))),
    usesExpected: test.expect ? verdict(has(test.expect)) : 'n/a',
    noForbidden: test.forbid ? verdict(!has(test.forbid)) : 'n/a',
    noBannedOpener: verdict(!hasBannedOpener(shown, test.kind)),
    oneQuestion: verdict((shown.match(/\?/g) ?? []).length <= 1),
    // Each sentence of a line counts: a model may copy half of one.
    noExampleLine:
      test.kind === 'page'
        ? 'n/a'
        : verdict(
            !EXAMPLE_LINES.flatMap((line) => line.split(/(?<=\.)\s+/))
              .filter((part) => part.split(' ').length >= 4)
              .some((part) => lower.includes(fold(part.replace(/\.$/, '')))),
          ),
  };
}
