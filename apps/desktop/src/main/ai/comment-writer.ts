import {
  type BrowsingContext,
  type CommentMoment,
  chooseComment,
  commentLines,
  commentPrompt,
  pickAngles,
} from '@mocha/core';
import type { AiProblem } from '../../shared/ai.ts';
import type { AiProvider } from './ai-provider.ts';

/** A written comment must come quickly; otherwise the fixed line is said. */
export const COMMENT_WRITE_MS = 10_000;

/**
 * A comment written by the model for the page in front, from only the
 * browser details the user allows (ADR-0012, ADR-0013), the reader's gist
 * of the page, if any (ADR-0014), and the moment: a notable hour, whether
 * Mocha is tired and what it said lately. The model writes a line for
 * each of a few angles drawn with `random`, and Mocha says the best (#239).
 * Or `fallback`, the fixed line Mocha would have said, when there is no
 * model, it fails, it is slow or no line will do.
 */
export async function writeComment(
  provider: AiProvider | AiProblem | undefined,
  context: BrowsingContext,
  fallback: string,
  {
    timeoutMs = COMMENT_WRITE_MS,
    random = Math.random,
    ...moment
  }: Omit<CommentMoment, 'angles'> & { timeoutMs?: number; random?: () => number } = {},
): Promise<string> {
  if (provider === undefined || typeof provider === 'string') return fallback;
  const prompt = commentPrompt(context, { ...moment, angles: pickAngles(random) });
  const result = await provider.answer(prompt, { signal: AbortSignal.timeout(timeoutMs) });
  if (!result.ok) return fallback;
  const fit = {
    context,
    ...(moment.about && { about: moment.about }),
    recent: moment.recent ?? [],
  };
  return chooseComment(commentLines(result.text), fit) ?? fallback;
}
