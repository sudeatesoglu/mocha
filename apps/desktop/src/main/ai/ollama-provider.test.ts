import { chatPrompt, type Prompt, READ_CHUNK_CHARS, readPagePrompt } from '@mocha/core';
import { describe, expect, it, vi } from 'vitest';
import { CHAT_ANSWER_TOKENS, CHAT_BUDGET_TOKENS } from './chat-service.ts';
import {
  createOllamaProvider,
  OLLAMA_CONTEXT_TOKENS,
  OLLAMA_URL,
  ollamaModels,
} from './ollama-provider.ts';

const PROMPT = {
  system: 'You are Mocha.',
  turns: [{ role: 'user' as const, content: 'hi' }],
  maxTokens: 50,
};
const ndjson = (...events: object[]) =>
  new Response(
    new ReadableStream({
      start(controller) {
        const text = events.map((event) => JSON.stringify(event)).join('\n');
        const middle = Math.floor(text.length / 2);
        controller.enqueue(new TextEncoder().encode(text.slice(0, middle)));
        controller.enqueue(new TextEncoder().encode(`${text.slice(middle)}\n\n`));
        controller.close();
      },
    }),
  );

describe('ollamaModels', () => {
  it('lists the installed models, sorted, from Ollama on this computer', async () => {
    const fetch = vi.fn(async () =>
      Response.json({ models: [{ name: 'mistral:7b' }, { name: 'llama3.2' }, { size: 1 }] }),
    );

    expect(await ollamaModels(fetch)).toEqual(['llama3.2', 'mistral:7b']);
    expect(fetch).toHaveBeenCalledWith(`${OLLAMA_URL}/api/tags`, expect.anything());
  });

  it('is null when Ollama does not answer, or answers oddly', async () => {
    expect(await ollamaModels(async () => Promise.reject(new TypeError('refused')))).toBeNull();
    expect(await ollamaModels(async () => new Response('', { status: 500 }))).toBeNull();
    expect(await ollamaModels(async () => Response.json({}))).toEqual([]);
  });
});

describe('createOllamaProvider', () => {
  it('sends the persona and the turns, and streams the answer piece by piece', async () => {
    const fetch = vi.fn(async () =>
      ndjson(
        { message: { content: 'Caw' } },
        { message: { content: '! Hello.' } },
        { message: { content: '' }, done: true },
      ),
    );
    const pieces: string[] = [];

    const result = await createOllamaProvider(fetch, 'mistral:7b').answer(PROMPT, {
      onText: (piece) => pieces.push(piece),
    });

    expect(result).toEqual({ ok: true, text: 'Caw! Hello.' });
    expect(pieces).toEqual(['Caw', '! Hello.']);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${OLLAMA_URL}/api/chat`);
    expect(JSON.parse(init.body as string)).toEqual({
      model: 'mistral:7b',
      messages: [
        { role: 'system', content: 'You are Mocha.' },
        { role: 'user', content: 'hi' },
      ],
      stream: true,
      think: false,
      options: { num_ctx: OLLAMA_CONTEXT_TOKENS, num_predict: 50 },
    });
  });

  it('passes on the temperature a prompt asks for', async () => {
    const fetch = vi.fn(async () => ndjson({ message: { content: 'Caw.' } }, { done: true }));

    await createOllamaProvider(fetch, 'm').answer({ ...PROMPT, temperature: 1 });
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string).options).toEqual({
      num_ctx: OLLAMA_CONTEXT_TOKENS,
      num_predict: 50,
      temperature: 1,
    });
  });

  it.each([
    ['nothing answers', async () => Promise.reject(new TypeError('refused')), 'not running'],
    [
      'it times out',
      async () => Promise.reject(new DOMException('slow', 'TimeoutError')),
      'timeout',
    ],
    ['the model is missing', async () => new Response('{}', { status: 404 }), 'no model'],
    ['it fails', async () => new Response('', { status: 500 }), 'unavailable'],
    ['it reports an error mid-way', async () => ndjson({ error: 'out of memory' }), 'unavailable'],
    ['it sends garbage', async () => new Response('not json\n'), 'unavailable'],
    [
      'it says nothing',
      async () => ndjson({ message: { content: ' ' } }, { done: true }),
      'unavailable',
    ],
  ] as const)('says why when %s', async (_, fetch, problem) => {
    expect(await createOllamaProvider(fetch, 'm').answer(PROMPT)).toEqual({ ok: false, problem });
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

    expect(await createOllamaProvider(fetch, 'm').answer(PROMPT)).toEqual({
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
    const answer = createOllamaProvider(fetch, 'm').answer(PROMPT, { signal: stopper.signal });
    await vi.waitFor(() => expect(sent).toBeDefined());

    stopper.abort();

    expect((await answer).ok).toBe(false);
    expect(sent?.aborted).toBe(true);
  });
});

describe('the context size', () => {
  // Measured Turkish ran near three characters a token; two leaves room.
  const tokens = ({ system, turns, maxTokens }: Prompt) =>
    Math.ceil([system, ...turns.map(({ content }) => content)].join('').length / 2) + maxTokens;
  const turkish = (length: number) =>
    'Öğrendiklerimizi çalışırken düşünüyorum. '.repeat(200).slice(0, length);

  it('holds the largest chat prompt and its answer', () => {
    const prompt = chatPrompt({
      message: turkish(2_000),
      history: Array.from({ length: 20 }, () => ({ role: 'user' as const, content: turkish(400) })),
      memories: Array.from({ length: 8 }, () => turkish(200)),
      summaries: [turkish(600), turkish(600), turkish(600)],
      budgetTokens: CHAT_BUDGET_TOKENS,
      maxTokens: CHAT_ANSWER_TOKENS,
    });

    expect(tokens(prompt)).toBeLessThanOrEqual(OLLAMA_CONTEXT_TOKENS);
  });

  it('holds a chunk of a page and its answer', () => {
    const prompt = readPagePrompt({}, turkish(READ_CHUNK_CHARS));

    expect(tokens(prompt)).toBeLessThanOrEqual(OLLAMA_CONTEXT_TOKENS);
  });
});

describe('how an answer ended', () => {
  const answer = async (last: object) => {
    const log = vi.fn();
    const fetch = async () => ndjson({ message: { content: 'Secret answer.' } }, last);
    const result = await createOllamaProvider(fetch, 'm', log).answer(PROMPT);
    return { result, lines: log.mock.calls.map(([line]) => line as string) };
  };

  it('is logged as the reason and the token counts', async () => {
    const { lines } = await answer({
      done: true,
      done_reason: 'length',
      prompt_eval_count: 812,
      eval_count: 50,
    });

    expect(lines).toEqual([
      '[ai] ollama answer ended: reason=length promptTokens=812 answerTokens=50',
    ]);
  });

  it.each([
    ['missing', { done: true }],
    ['odd', { done: true, done_reason: 'hi', prompt_eval_count: 'hi', eval_count: { text: 'hi' } }],
  ])('keeps the answer and logs no text when the fields are %s', async (_name, last) => {
    const { result, lines } = await answer(last);

    expect(result).toEqual({ ok: true, text: 'Secret answer.' });
    expect(lines).toEqual([
      '[ai] ollama answer ended: reason=unknown promptTokens=unknown answerTokens=unknown',
    ]);
  });
});
