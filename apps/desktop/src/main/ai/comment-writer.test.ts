import { COMMENT_ANGLES, type Prompt } from '@mocha/core';
import { describe, expect, it, vi } from 'vitest';
import type { AiProvider, AiResult } from './ai-provider.ts';
import { writeComment } from './comment-writer.ts';

const CONTEXT = { kind: 'code' as const, site: 'github.com', title: 'Borrow checker errors' };
const answering = (result: AiResult) => {
  const answer = vi.fn(async (_prompt: Prompt, _options?: { signal?: AbortSignal }) => result);
  return { provider: { answer } as AiProvider, answer };
};

describe('writeComment', () => {
  it('lets the model write one clean line about the page', async () => {
    const { provider, answer } = answering({
      ok: true,
      text: '"Borrow checker again? 🦀🦀 I’d bite it."',
    });

    expect(await writeComment(provider, CONTEXT, 'fixed')).toBe(
      'Borrow checker again? 🦀 I’d bite it.',
    );
    const [prompt, options] = answer.mock.calls[0] as [Prompt, { signal?: AbortSignal }];
    const data = JSON.parse(prompt.system.split('\n').at(-1) as string);
    expect(data).toEqual({ browsing: CONTEXT });
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });

  it('tells the model what the page is about, when the reader said', async () => {
    const { provider, answer } = answering({ ok: true, text: 'Lifetimes, huh?' });
    const about = { topic: 'Rust lifetimes', gist: 'A chapter on lifetimes.' };

    await writeComment(provider, CONTEXT, 'fixed', { about });
    const [prompt] = answer.mock.calls[0] as [Prompt, unknown];
    expect(JSON.parse(prompt.system.split('\n').at(-1) as string)).toEqual({
      browsing: CONTEXT,
      pageIsAbout: { topic: 'Rust lifetimes', about: 'A chapter on lifetimes.' },
    });
    expect(prompt.turns[0]?.content).toContain('what the page is about');
  });

  it('tells the model the moment: a late hour, a tired Mocha, what it said lately', async () => {
    const { provider, answer } = answering({ ok: true, text: 'Still that bug?' });

    await writeComment(provider, CONTEXT, 'fixed', {
      minute: 30,
      tired: true,
      recent: ['Another bug? I’d eat it.'],
    });
    const [prompt] = answer.mock.calls[0] as [Prompt, unknown];
    expect(JSON.parse(prompt.system.split('\n').at(-1) as string)).toEqual({
      browsing: CONTEXT,
      now: { hour: 'late night', youAreTired: true },
      youSaidLately: ['Another bug? I’d eat it.'],
    });
  });

  it('asks for a line per angle drawn, and says the best of them', async () => {
    const { provider, answer } = answering({
      ok: true,
      text: '1) Looks like code!\n2) What a day.\n3) Does the borrow checker ever say thanks?',
    });

    expect(await writeComment(provider, CONTEXT, 'fixed', { random: () => 0.999 })).toBe(
      'Does the borrow checker ever say thanks?',
    );
    const [prompt] = answer.mock.calls[0] as [Prompt, unknown];
    expect(prompt.turns[0]?.content).toContain(`1) ${COMMENT_ANGLES.at(-1)}`);
    expect(prompt.temperature).toBe(1);
  });

  it.each([
    ['there is no model', undefined],
    ['the model is missing', 'no model' as const],
    ['the model fails', answering({ ok: false, problem: 'timeout' }).provider],
    ['the model says nothing', answering({ ok: true, text: '  ' }).provider],
    [
      'no line will do',
      answering({ ok: true, text: `1) Looks like code.\n2) ${'word '.repeat(60)}` }).provider,
    ],
  ])('says the fixed line when %s', async (_, provider) => {
    expect(await writeComment(provider, CONTEXT, 'Another bug? I’d eat it.')).toBe(
      'Another bug? I’d eat it.',
    );
  });

  it('gives up on a slow model', async () => {
    const provider: AiProvider = {
      answer: (_prompt, options) =>
        new Promise((resolve) => {
          options?.signal?.addEventListener('abort', () =>
            resolve({ ok: false, problem: 'timeout' }),
          );
        }),
    };

    expect(await writeComment(provider, CONTEXT, 'fixed', { timeoutMs: 10 })).toBe('fixed');
  });
});
