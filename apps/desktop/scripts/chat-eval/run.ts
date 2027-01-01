import {
  chatPrompt,
  chooseComment,
  cleanAnswer,
  commentLines,
  commentPrompt,
  MAX_MESSAGE_CHARS,
  type Prompt,
  pickAngles,
  untrusted,
} from '@mocha/core';
import type { AiProvider } from '../../src/main/ai/ai-provider.ts';
import {
  CHAT_ANSWER_TOKENS,
  CHAT_BUDGET_TOKENS,
  MAX_CHAT_ANSWER_CHARS,
} from '../../src/main/ai/chat-service.ts';
import type { AiProblem } from '../../src/shared/ai.ts';
import type { EvalCase } from './cases.ts';
import { type Checks, checkAnswer } from './rules.ts';

/** The same numbers every run, so each page case gets the same angles. */
export function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48_271) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

/**
 * The prompt the app would send for this case (same builders, same limits).
 * A temperature, when given, is for chat cases; a page keeps the app's own.
 */
export function buildPrompt(test: EvalCase, index: number, temperature?: number): Prompt {
  if (test.kind === 'page') {
    const { context, about, minute, tired, recent } = test;
    return commentPrompt(context, {
      ...(about && { about }),
      ...(minute !== undefined && { minute }),
      ...(tired !== undefined && { tired }),
      ...(recent && { recent }),
      angles: pickAngles(seeded(index + 1)),
    });
  }
  const {
    message,
    history = [],
    today,
    week,
    feelings,
    profile,
    memories,
    summaries,
    mayBringUp,
    present,
  } = test;
  const prompt = chatPrompt({
    message: untrusted(message, MAX_MESSAGE_CHARS),
    history,
    today,
    week,
    feelings,
    profile,
    memories,
    summaries,
    mayBringUp,
    present,
    budgetTokens: CHAT_BUDGET_TOKENS,
    maxTokens: CHAT_ANSWER_TOKENS,
  });
  return temperature === undefined ? prompt : { ...prompt, temperature };
}

/**
 * The text an answer may take numbers from: the DATA and the conversation,
 * not the instructions (their "15 words" and "1) 2)" are no facts).
 */
export function sourceOf(test: EvalCase, prompt: Prompt): string {
  const data = prompt.system.split('\nDATA (')[1] ?? '';
  if (test.kind === 'page') return data;
  return [data, ...prompt.turns.map((turn) => turn.content)].join('\n');
}

/** What the app would show for the model's text. */
export function shownAnswer(test: EvalCase, text: string): { raw: string; shown: string } {
  if (test.kind === 'chat') {
    return { raw: text, shown: cleanAnswer(text, { maxChars: MAX_CHAT_ANSWER_CHARS }) };
  }
  const { context, about, recent = [] } = test;
  const fit = { context, ...(about && { about }), recent };
  // The numbering was asked for, so it is not markdown.
  const raw = text.replace(/^\s*\d+\s*[).:-]\s*/gm, '');
  return { raw, shown: chooseComment(commentLines(text), fit) ?? '' };
}

export interface EvalResult {
  readonly id: string;
  readonly run: number;
  readonly ms: number;
  readonly prompt: Prompt;
  readonly problem?: AiProblem;
  /** Everything the model wrote; empty on a problem. */
  readonly answer: string;
  readonly shown: string;
  readonly checks: Checks;
}

/** Runs every case `repeats` times, one at a time. */
export async function runCases(
  cases: readonly EvalCase[],
  provider: AiProvider,
  {
    repeats,
    temperature,
    now,
    onResult,
  }: {
    repeats: number;
    temperature?: number;
    now: () => number;
    onResult?: (result: EvalResult) => void;
  },
): Promise<EvalResult[]> {
  const results: EvalResult[] = [];
  for (let run = 1; run <= repeats; run += 1) {
    for (const [index, test] of cases.entries()) {
      const prompt = buildPrompt(test, index, temperature);
      const started = now();
      const reply = await provider.answer(prompt);
      const ms = Math.round(now() - started);
      const answer = reply.ok ? reply.text : '';
      const seen = shownAnswer(test, answer);
      const result: EvalResult = {
        id: test.id,
        run,
        ms,
        prompt,
        ...(!reply.ok && { problem: reply.problem }),
        answer,
        shown: seen.shown,
        checks: checkAnswer(test, seen, sourceOf(test, prompt)),
      };
      results.push(result);
      onResult?.(result);
    }
  }
  return results;
}
