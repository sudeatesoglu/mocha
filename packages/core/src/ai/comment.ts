import type { BrowsingContext } from '../browsing/context.ts';
import { cleanAnswer } from './answer.ts';
import { MAX_COMMENT_CHARS } from './prompt.ts';

// A line that only tells the user what they are doing: "Looks like…",
// "You're shopping…", "I see…", or a bare "Shopping for…" (#233).
const CAPTION = [
  /^(oh,?\s*|hey,?\s*)?(it\s+)?(looks|seems)\s+like\b/i,
  /^(oh,?\s*|hey[^,!]*[,!]\s*)?(you're|you’re|you are)\s+\w+ing\b/i,
  /^(oh,?\s*)?(i see|i spy|look (at|who)|oh,? look)\b/i,
  /^(oh,?\s*)?(shopping|reading|listening|watching|browsing|looking|scrolling|visiting|diving|vibing)\b/i,
];

// Words small models reach for when they have nothing to say (#239).
const BLAND =
  /\b(quite|certainly|definitely|indeed|truly|absolutely|vibes?|fancy|fabulous|sophisticated|masterpiece|scandal\w*|dashing|noble|interesting)\b/i;

// Mocha suggests breaks at other times, never in a comment.
const BREAK_TALK = /\b(break|rest|nap|sleep|coffee|pause)\b/i;

// Too common to make a line specific to a page.
const COMMON = new Set(
  'that this with your from what have just about into page site home will they them their there'.split(
    ' ',
  ),
);

/** A line's words worth comparing: four letters or more, lowercase. */
function words(text: string): string[] {
  return (text.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter((word) => !COMMON.has(word));
}

/** Whether two words are the same, or close: "zombie" and "zombies". */
function alike(a: string, b: string): boolean {
  return a === b || (a.length >= 5 && b.length >= 5 && a.slice(0, 5) === b.slice(0, 5));
}

/**
 * The lines a comment's model wrote, one per angle: numbers, quotes and
 * markup taken off, each cleaned like any answer, without a lead-in like
 * "Here are three lines:". A line cut short ends in "…".
 */
export function commentLines(text: string): string[] {
  return text
    .split('\n')
    .map((line) =>
      cleanAnswer(line.replace(/^\s*\d+\s*[).:-]\s*/, ''), {
        maxChars: MAX_COMMENT_CHARS,
        singleLine: true,
      }),
    )
    .filter((line) => line && !line.endsWith(':'));
}

/** What a comment is about, and what Mocha said lately. */
export interface CommentFit {
  readonly context: BrowsingContext;
  readonly about?: { topic: string; gist: string };
  readonly recent?: readonly string[];
}

/** How good a line is as a comment, or undefined when it must not be said. */
function scoreLine(line: string, { context, about, recent = [] }: CommentFit): number | undefined {
  if (CAPTION.some((caption) => caption.test(line)) || line.endsWith('…')) return undefined;
  const own = words(line);
  const details = words(
    [context.title, context.site?.replaceAll('.', ' '), about?.topic, about?.gist].join(' '),
  );
  const said = recent.flatMap(words);
  let score = 0;
  if (own.some((word) => details.some((detail) => alike(word, detail)))) score += 2;
  if (BLAND.test(line)) score -= 2;
  if (BREAK_TALK.test(line)) score -= 3;
  score -= 2 * own.filter((word) => said.some((old) => alike(word, old))).length;
  return score;
}

/**
 * The line Mocha says, of those its model wrote (#239): never a caption or
 * a cut line; the more it names from the page and the less it repeats what
 * Mocha said lately or sounds bland, the better. The first wins a tie.
 * Undefined when no line will do.
 */
export function chooseComment(lines: readonly string[], fit: CommentFit): string | undefined {
  let best: { line: string; score: number } | undefined;
  for (const line of lines) {
    const score = scoreLine(line, fit);
    if (score !== undefined && (best === undefined || score > best.score)) best = { line, score };
  }
  return best?.line;
}
