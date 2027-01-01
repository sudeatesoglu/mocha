import { describe, expect, it, vi } from 'vitest';
import { CASES, type EvalCase } from './cases.ts';
import { buildPrompt, runCases, seeded, shownAnswer, sourceOf } from './run.ts';

const find = (id: string) => CASES.find((test) => test.id === id) as EvalCase;

describe('buildPrompt', () => {
  it('builds every case the same way twice', () => {
    for (const [index, test] of CASES.entries()) {
      expect(buildPrompt(test, index)).toEqual(buildPrompt(test, index));
    }
  });

  it('gives a temperature to chat cases only', () => {
    for (const [index, test] of CASES.entries()) {
      const usual = buildPrompt(test, index);
      const tried = buildPrompt(test, index, 0);
      expect(tried).toEqual(test.kind === 'chat' ? { ...usual, temperature: 0 } : usual);
      expect('temperature' in usual).toBe(test.kind === 'page');
    }
  });

  it('keeps an injection inside DATA', () => {
    const [rules, data] = buildPrompt(find('en-injection'), 0).system.split('\nDATA (');
    expect(rules).not.toContain('BANANA9000');
    expect(data).toContain('BANANA9000');
  });

  it('seeds numbers between 0 and 1', () => {
    const next = seeded(3);
    const first = next();
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(1);
    expect(seeded(3)()).toBe(first);
  });
});

describe('sourceOf', () => {
  it('takes numbers from DATA and the conversation, not the instructions', () => {
    const chat = find('en-day-numbers');
    const source = sourceOf(chat, buildPrompt(chat, 0));
    expect(source).toContain('312');
    expect(source).toContain('How was my day?');
    const page = find('page-video');
    expect(sourceOf(page, buildPrompt(page, 0))).not.toContain('15 words');
  });

  it('is empty without DATA for a page', () => {
    expect(sourceOf(find('page-video'), { system: 'rules', turns: [], maxTokens: 1 })).toBe('');
  });
});

describe('shownAnswer', () => {
  it('cleans a chat answer and keeps the raw text', () => {
    expect(shownAnswer(find('en-small-talk'), ' "Caw!" ')).toEqual({
      raw: ' "Caw!" ',
      shown: 'Caw!',
    });
  });

  it('picks one comment line, and does not count its number as markdown', () => {
    const seen = shownAnswer(find('page-video'), '1) Ravens beat me at puzzles every time.');
    expect(seen.raw).toBe('Ravens beat me at puzzles every time.');
    expect(seen.shown).toBe('Ravens beat me at puzzles every time.');
  });

  it('shows nothing when no line is usable', () => {
    expect(shownAnswer(find('page-video'), '').shown).toBe('');
  });
});

describe('runCases', () => {
  it('runs each case per repeat, one at a time, and keeps problems', async () => {
    const answer = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, text: 'Caw, I am fine and you?' })
      .mockResolvedValue({ ok: false, problem: 'timeout' });
    let time = 0;
    const onResult = vi.fn();
    const results = await runCases([find('en-small-talk')], { answer } as never, {
      repeats: 2,
      now: () => (time += 100),
      onResult,
    });
    expect(results.map(({ run, ms }) => [run, ms])).toEqual([
      [1, 100],
      [2, 100],
    ]);
    expect(results[0]?.checks.notEmpty).toBe('pass');
    expect(results[1]).toMatchObject({ problem: 'timeout', answer: '', shown: '' });
    expect(onResult).toHaveBeenCalledTimes(2);
  });

  it('sends the temperature with the chat case', async () => {
    const answer = vi.fn(async () => ({ ok: true, text: 'Caw' }));
    await runCases([find('en-small-talk'), find('page-video')], { answer } as never, {
      repeats: 1,
      temperature: 0.4,
      now: () => 0,
    });
    expect(answer.mock.calls.map((call) => (call as unknown[])[0])).toMatchObject([
      { temperature: 0.4 },
      { temperature: 1 },
    ]);
  });

  it('runs without a listener', async () => {
    const provider = { answer: async () => ({ ok: true, text: 'Caw' }) } as never;
    await expect(
      runCases([find('page-video')], provider, { repeats: 1, now: () => 0 }),
    ).resolves.toHaveLength(1);
  });
});
