import { describe, expect, it, vi } from 'vitest';
import { CLAUDE_MAX_TOKENS, CLAUDE_URL, createClaudeProvider } from './claude-provider.ts';

const KEY = 'sk-ant-test-0123456789abcdefghij';
const PROMPT = {
  system: 'You are Mocha.',
  turns: [{ role: 'user' as const, content: 'hi' }],
  maxTokens: 50,
};
const sse = (...events: object[]) =>
  new Response(
    events
      .map(
        (event) => `event: ${(event as { type: string }).type}\ndata: ${JSON.stringify(event)}\n\n`,
      )
      .join(''),
  );

describe('createClaudeProvider', () => {
  it.each([
    ['claude-haiku-5-5', { output_config: { effort: 'low' }, thinking: { type: 'disabled' } }],
    // Sonnet 5.6 answers 400 to `thinking: disabled`, so it is left out.
    ['claude-sonnet-5-6', { output_config: { effort: 'low' } }],
  ] as const)('asks %s for what it accepts', async (model, settings) => {
    const fetch = vi.fn(async () =>
      sse({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'Caw' } }),
    );

    await createClaudeProvider(fetch, KEY, model).answer(PROMPT);

    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({
      model,
      max_tokens: CLAUDE_MAX_TOKENS,
      ...settings,
      system: 'You are Mocha.',
      messages: [{ role: 'user', content: 'hi' }],
      stream: true,
    });
  });

  it.each([
    [
      'the API says',
      { input_tokens: 20 },
      'max_tokens',
      { output_tokens: 7 },
      'reason=max_tokens promptTokens=20 answerTokens=7',
    ],
    [
      'it says something unexpected',
      { input_tokens: 'secret' },
      'hi, secret',
      undefined,
      'reason=unknown promptTokens=unknown answerTokens=unknown',
    ],
  ])('logs only a known word and numbers, whatever %s', async (_, usage, reason, end, line) => {
    const fetch = async () =>
      sse(
        { type: 'message_start', message: { usage } },
        { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'hmm' } },
        { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Caw' } },
        { type: 'message_delta', delta: { stop_reason: reason }, usage: end },
      );
    const log = vi.fn();

    const result = await createClaudeProvider(fetch, KEY, 'claude-sonnet-5-6', log).answer(PROMPT);

    // Thinking is never part of the answer.
    expect(result).toEqual({ ok: true, text: 'Caw' });
    expect(log.mock.calls).toEqual([[`[ai] claude answer ended: ${line}`]]);
  });

  it('sends the key to Anthropic only, and streams the answer', async () => {
    const fetch = vi.fn(async () =>
      sse(
        { type: 'message_start' },
        { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Caw' } },
        { type: 'content_block_delta', delta: { type: 'text_delta', text: ', hi!' } },
        { type: 'message_stop' },
      ),
    );
    const pieces: string[] = [];

    const result = await createClaudeProvider(fetch, KEY, 'claude-haiku-5-5').answer(PROMPT, {
      onText: (piece) => pieces.push(piece),
    });

    expect(result).toEqual({ ok: true, text: 'Caw, hi!' });
    expect(pieces).toEqual(['Caw', ', hi!']);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(CLAUDE_URL);
    expect(init.headers).toMatchObject({ 'x-api-key': KEY, 'anthropic-version': '2023-06-01' });
  });

  it.each([
    ['the key is refused', 401, 'wrong key'],
    ['the key may not do this', 403, 'wrong key'],
    ['the model does not exist', 404, 'no model'],
    ['there are too many requests', 429, 'busy'],
    ['it is overloaded', 529, 'busy'],
    ['it fails', 500, 'unavailable'],
  ] as const)('says why when %s', async (_, status, problem) => {
    const fetch = async () => new Response('{}', { status });

    expect(await createClaudeProvider(fetch, KEY, 'claude-haiku-5-5').answer(PROMPT)).toEqual({
      ok: false,
      problem,
    });
  });

  it.each([
    ['nothing answers', async () => Promise.reject(new TypeError('offline')), 'unavailable'],
    [
      'it times out',
      async () => Promise.reject(new DOMException('slow', 'TimeoutError')),
      'timeout',
    ],
    [
      'it is overloaded mid-way',
      async () => sse({ type: 'error', error: { type: 'overloaded_error' } }),
      'busy',
    ],
    [
      'it fails mid-way',
      async () => sse({ type: 'error', error: { type: 'api_error' } }),
      'unavailable',
    ],
    ['it sends garbage', async () => new Response('data: {oops\n'), 'unavailable'],
    [
      'it says nothing',
      async () => sse({ type: 'message_start' }, { type: 'message_stop' }),
      'unavailable',
    ],
  ] as const)('says why when %s', async (_, fetch, problem) => {
    expect(await createClaudeProvider(fetch, KEY, 'claude-haiku-5-5').answer(PROMPT)).toEqual({
      ok: false,
      problem,
    });
  });

  it('reports a timeout while streaming as a timeout', async () => {
    const fetch = async () =>
      new Response(
        new ReadableStream({
          pull() {
            throw new DOMException('slow', 'TimeoutError');
          },
        }),
      );

    expect(await createClaudeProvider(fetch, KEY, 'claude-haiku-5-5').answer(PROMPT)).toEqual({
      ok: false,
      problem: 'timeout',
    });
  });

  it('stops the request when the caller stops it', async () => {
    let sent: AbortSignal | undefined;
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      sent = init.signal as AbortSignal;
      return new Promise<Response>((_resolve, reject) =>
        sent?.addEventListener('abort', () => reject(sent?.reason)),
      );
    });
    const stopper = new AbortController();
    const answer = createClaudeProvider(fetch, KEY, 'claude-haiku-5-5').answer(PROMPT, {
      signal: stopper.signal,
    });
    await vi.waitFor(() => expect(sent).toBeDefined());

    stopper.abort();

    expect((await answer).ok).toBe(false);
    expect(sent?.aborted).toBe(true);
  });
});
