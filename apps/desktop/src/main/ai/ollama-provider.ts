import type { Prompt } from '@mocha/core';
import {
  type AiProvider,
  type AiResult,
  ANSWER_TIMEOUT_MS,
  type Fetch,
  fetchProblem,
  lines,
  withTimeout,
} from './ai-provider.ts';

/** Ollama on this computer only: nothing leaves it (ADR-0013). */
export const OLLAMA_URL = 'http://127.0.0.1:11434';
const LIST_TIMEOUT_MS = 3_000;

/**
 * The context asked for with every request. Without it Ollama picks its own
 * (4,096 tokens on a 24 GB Mac) and cuts a longer prompt without an error.
 * One value for all, since Ollama reloads the model when it changes. It holds
 * the largest prompt Mocha builds at two characters a token, plus its answer.
 */
export const OLLAMA_CONTEXT_TOKENS = 8_192;

/** Ollama's own words for why an answer ended; anything else is not logged. */
const DONE_REASONS = ['stop', 'length', 'load', 'unload'];

/** How an answer ended, as a log line: a known word and numbers, never text. */
function ending(event: {
  done_reason?: unknown;
  prompt_eval_count?: unknown;
  eval_count?: unknown;
}) {
  const reason = DONE_REASONS.find((known) => known === event.done_reason) ?? 'unknown';
  const count = (value: unknown) => (Number.isSafeInteger(value) ? String(value) : 'unknown');
  return `[ai] ollama answer ended: reason=${reason} promptTokens=${count(event.prompt_eval_count)} answerTokens=${count(event.eval_count)}`;
}

const messagesOf = (prompt: Prompt) => [
  { role: 'system', content: prompt.system },
  ...prompt.turns.map(({ role, content }) => ({ role, content })),
];

/** The models installed in Ollama, or null when Ollama does not answer. */
export async function ollamaModels(fetchFn: Fetch): Promise<string[] | null> {
  try {
    const response = await fetchFn(`${OLLAMA_URL}/api/tags`, {
      signal: AbortSignal.timeout(LIST_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const { models } = (await response.json()) as { models?: { name?: unknown }[] };
    return (models ?? [])
      .map(({ name }) => name)
      .filter((name): name is string => typeof name === 'string')
      .sort();
  } catch {
    return null;
  }
}

/** Answers with `model` in Ollama, streaming its NDJSON reply. */
export function createOllamaProvider(
  fetchFn: Fetch,
  model: string,
  log: (line: string) => void = console.warn,
): AiProvider {
  return {
    async answer(prompt, options = {}): Promise<AiResult> {
      let response: Response;
      try {
        response = await fetchFn(`${OLLAMA_URL}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            messages: messagesOf(prompt),
            stream: true,
            // Thinking models would spend the whole limit thinking and say
            // nothing; Mocha needs only the answer. Others ignore it.
            think: false,
            options: {
              num_ctx: OLLAMA_CONTEXT_TOKENS,
              num_predict: prompt.maxTokens,
              ...(prompt.temperature !== undefined && { temperature: prompt.temperature }),
            },
          }),
          signal: withTimeout(options.signal, ANSWER_TIMEOUT_MS),
        });
      } catch (error) {
        return { ok: false, problem: fetchProblem(error) };
      }
      if (response.status === 404) return { ok: false, problem: 'no model' };
      if (!response.ok || !response.body) return { ok: false, problem: 'unavailable' };
      let text = '';
      try {
        for await (const line of lines(response.body)) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as {
            message?: { content?: unknown };
            error?: unknown;
            done?: unknown;
            done_reason?: unknown;
            prompt_eval_count?: unknown;
            eval_count?: unknown;
          };
          if (event.error !== undefined) return { ok: false, problem: 'unavailable' };
          const piece = event.message?.content;
          if (typeof piece === 'string' && piece) {
            text += piece;
            options.onText?.(piece);
          }
          if (event.done === true) log(ending(event));
        }
      } catch (error) {
        return {
          ok: false,
          problem: fetchProblem(error) === 'timeout' ? 'timeout' : 'unavailable',
        };
      }
      // An empty answer is no answer: Mocha never shows an empty bubble.
      return text.trim() ? { ok: true, text } : { ok: false, problem: 'unavailable' };
    },
  };
}
