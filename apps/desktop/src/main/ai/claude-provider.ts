import type { Prompt } from '@mocha/core';
import type { ClaudeModel } from '../../shared/ai.ts';
import {
  type AiProblem,
  type AiProvider,
  type AiResult,
  ANSWER_TIMEOUT_MS,
  type Fetch,
  fetchProblem,
  lines,
  withTimeout,
} from './ai-provider.ts';

/** Anthropic's API, used only with the user's own key (ADR-0013). */
export const CLAUDE_URL = 'https://api.anthropic.com/v1/messages';

/**
 * Room for one answer. Thinking counts toward it, so it is well above what a
 * prompt asks of a local model; the prompt and the cleaning keep answers short.
 */
export const CLAUDE_MAX_TOKENS = 1_500;

/** What each model accepts: Sonnet 5.6 refuses to have thinking turned off. */
const REQUEST: Record<ClaudeModel, object> = {
  'claude-haiku-5-5': { output_config: { effort: 'low' }, thinking: { type: 'disabled' } },
  'claude-sonnet-5-6': { output_config: { effort: 'low' } },
};

/** The API's own words for why an answer ended; anything else is not logged. */
const STOP_REASONS = [
  'end_turn',
  'max_tokens',
  'stop_sequence',
  'tool_use',
  'pause_turn',
  'refusal',
  'model_context_window_exceeded',
];

/** How an answer ended, as a log line: a known word and numbers, never text. */
function ending(reason: unknown, promptTokens: unknown, answerTokens: unknown) {
  const known = STOP_REASONS.find((word) => word === reason) ?? 'unknown';
  const count = (value: unknown) => (Number.isSafeInteger(value) ? String(value) : 'unknown');
  return `[ai] claude answer ended: reason=${known} promptTokens=${count(promptTokens)} answerTokens=${count(answerTokens)}`;
}

function problemFor(status: number): AiProblem {
  if (status === 401 || status === 403) return 'wrong key';
  if (status === 404) return 'no model';
  if (status === 429 || status === 529) return 'busy';
  return 'unavailable';
}

/** Answers with Claude, streaming its server-sent events. */
export function createClaudeProvider(
  fetchFn: Fetch,
  key: string,
  model: ClaudeModel,
  log: (line: string) => void = console.warn,
): AiProvider {
  return {
    async answer(prompt: Prompt, options = {}): Promise<AiResult> {
      let response: Response;
      try {
        response = await fetchFn(CLAUDE_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': key,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model,
            max_tokens: CLAUDE_MAX_TOKENS,
            ...REQUEST[model],
            // No temperature: Claude's default, 1, is what comments ask for.
            system: prompt.system,
            messages: prompt.turns.map(({ role, content }) => ({ role, content })),
            stream: true,
          }),
          signal: withTimeout(options.signal, ANSWER_TIMEOUT_MS),
        });
      } catch (error) {
        // Nothing answers: offline, as far as the user can tell.
        const problem = fetchProblem(error);
        return { ok: false, problem: problem === 'timeout' ? 'timeout' : 'unavailable' };
      }
      if (!response.ok || !response.body) {
        return { ok: false, problem: problemFor(response.status) };
      }
      let text = '';
      let promptTokens: unknown;
      try {
        for await (const line of lines(response.body)) {
          if (!line.startsWith('data:')) continue;
          const event = JSON.parse(line.slice(5)) as {
            type?: string;
            delta?: { type?: string; text?: unknown; stop_reason?: unknown };
            message?: { usage?: { input_tokens?: unknown } };
            usage?: { output_tokens?: unknown };
            error?: { type?: string };
          };
          if (event.type === 'error') {
            return {
              ok: false,
              problem: event.error?.type === 'overloaded_error' ? 'busy' : 'unavailable',
            };
          }
          if (event.type === 'message_start') promptTokens = event.message?.usage?.input_tokens;
          if (event.type === 'message_delta') {
            log(ending(event.delta?.stop_reason, promptTokens, event.usage?.output_tokens));
          }
          const piece = event.delta?.text;
          if (event.type === 'content_block_delta' && typeof piece === 'string') {
            text += piece;
            options.onText?.(piece);
          }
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
