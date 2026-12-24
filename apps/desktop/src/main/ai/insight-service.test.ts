import { DatabaseSync } from 'node:sqlite';
import { type Prompt, weekStart } from '@mocha/core';
import { describe, expect, it, vi } from 'vitest';
import type { AiProblem } from '../../shared/ai.ts';
import { createMemoryRepository } from '../db/memory-repository.ts';
import { MIGRATIONS, runMigrations } from '../db/migrations.ts';
import { createSessionRepository } from '../db/session-repository.ts';
import type { AiProvider, AiResult } from './ai-provider.ts';
import { createInsightService, INSIGHT_RETRY_MS } from './insight-service.ts';

// Saturday 28 November 2026; the past week is Saturday 21 to Friday 27.
const NOW = new Date(2026, 10, 28, 15, 30).getTime();
const at = (day: number, hour: number) => new Date(2026, 10, day, hour).getTime();
const dataOf = (prompt: Prompt) =>
  JSON.parse(prompt.system.slice(prompt.system.lastIndexOf('\n') + 1));

function setup() {
  const db = new DatabaseSync(':memory:');
  runMigrations(db, MIGRATIONS);
  const memory = createMemoryRepository(db);
  const sessions = createSessionRepository(db);
  const world = {
    enabled: true,
    now: NOW,
    answers: [] as AiResult[],
    problem: undefined as AiProblem | undefined,
    aiOff: false,
  };
  const prompts: Prompt[] = [];
  const provider: AiProvider = {
    answer: vi.fn(async (prompt: Prompt): Promise<AiResult> => {
      prompts.push(prompt);
      return world.answers.shift() ?? { ok: true, text: 'A steady week. Shall we rest on Sunday?' };
    }),
  };
  const logger = { warn: vi.fn() };
  const insights = createInsightService({
    memory,
    sessions,
    enabled: () => world.enabled,
    provider: () => (world.aiOff ? undefined : (world.problem ?? provider)),
    now: () => world.now,
    logger,
  });
  const work = (day: number, from: number, to: number) => {
    const id = sessions.start('work', at(day, from));
    sessions.end(id, at(day, to));
  };
  return { db, memory, sessions, world, prompts, provider, logger, insights, work };
}

describe('the weekly insight', () => {
  it('is written from the past week per day, and kept', async () => {
    const s = setup();
    s.work(24, 9, 12);
    s.work(28, 9, 12); // today: not part of the week

    const reply = await s.insights.write();

    expect(reply).toEqual({
      ok: true,
      view: {
        available: true,
        insight: { text: 'A steady week. Shall we rest on Sunday?', writtenAt: NOW },
      },
    });
    const { week } = dataOf(s.prompts[0] as Prompt);
    expect(week.map(({ day }: { day: string }) => day)).toEqual([
      'Sat',
      'Sun',
      'Mon',
      'Tue',
      'Wed',
      'Thu',
      'Fri',
    ]);
    expect(week[3]).toMatchObject({ day: 'Tue', minutesWorked: 180 });
    expect(s.memory.insight()?.weekStart).toBe(weekStart(NOW));
  });

  it('is plain text, a few sentences at most', async () => {
    const s = setup();
    s.work(24, 9, 12);
    s.world.answers.push({ ok: true, text: `**Nice** <b>week</b>. ${'caw '.repeat(200)}` });

    const reply = await s.insights.write();

    const text = reply.ok ? (reply.view.insight?.text ?? '') : '';
    expect(text).toMatch(/^Nice week\. caw/);
    expect(text.length).toBeLessThanOrEqual(500);
  });

  it('is not written for a week without work, without asking the model', async () => {
    const s = setup();

    expect(await s.insights.write()).toEqual({ ok: false, problem: 'quiet' });
    expect(s.provider.answer).not.toHaveBeenCalled();
  });

  it('is not written while it is off, and says why the model failed', async () => {
    const s = setup();
    s.work(24, 9, 12);
    s.world.enabled = false;
    expect(await s.insights.write()).toEqual({ ok: false, problem: 'off' });
    s.world.enabled = true;
    s.world.aiOff = true;
    expect(await s.insights.write()).toEqual({ ok: false, problem: 'off' });
    s.world.aiOff = false;
    s.world.problem = 'not running';
    expect(await s.insights.write()).toEqual({ ok: false, problem: 'not running' });
    s.world.problem = undefined;
    s.world.answers.push({ ok: false, problem: 'timeout' }, { ok: true, text: '  ' });
    expect(await s.insights.write()).toEqual({ ok: false, problem: 'timeout' });
    expect(await s.insights.write()).toEqual({ ok: false, problem: 'unavailable' });

    expect(s.memory.insight()).toBeUndefined();
  });

  it('writes one at a time', async () => {
    const s = setup();
    s.work(24, 9, 12);

    const [first, second] = await Promise.all([s.insights.write(), s.insights.write()]);

    expect(first).toEqual(second);
    expect(s.provider.answer).toHaveBeenCalledTimes(1);
    await s.insights.write();
    expect(s.provider.answer).toHaveBeenCalledTimes(2);
  });

  it('gives up quietly when the database fails', async () => {
    const s = setup();
    s.work(24, 9, 12);
    vi.spyOn(s.memory, 'saveInsight').mockImplementation(() => {
      throw new Error('disk full');
    });
    expect(await s.insights.write()).toEqual({ ok: false, problem: 'unavailable' });
    vi.spyOn(s.sessions, 'overlapping').mockImplementation(() => {
      throw new Error('locked');
    });
    expect(await s.insights.write()).toEqual({ ok: false, problem: 'unavailable' });

    expect(s.logger.warn).toHaveBeenCalledTimes(2);
  });
});

describe('due', () => {
  it('is due once a week, while it is on', async () => {
    const s = setup();
    s.work(24, 9, 12);
    expect(s.insights.due()).toBe(true);

    await s.insights.write();
    expect(s.insights.due()).toBe(false);
    // Monday, a new week.
    s.world.now = at(30, 9);
    expect(s.insights.due()).toBe(true);
    s.world.enabled = false;
    expect(s.insights.due()).toBe(false);
  });

  it('waits an hour after a try, and is not due while one is being written', async () => {
    const s = setup();
    s.work(24, 9, 12);
    s.world.problem = 'not running';
    await s.insights.write();

    s.world.now += INSIGHT_RETRY_MS - 1;
    expect(s.insights.due()).toBe(false);
    s.world.now += 1;
    expect(s.insights.due()).toBe(true);
    s.world.problem = undefined;
    const writing = s.insights.write();
    s.world.now += INSIGHT_RETRY_MS;
    expect(s.insights.due()).toBe(false);
    await writing;
  });
});

describe('view', () => {
  it('shows whether Mocha may write one, and the latest', async () => {
    const s = setup();
    expect(s.insights.view()).toEqual({ available: true });

    s.memory.saveInsight(weekStart(NOW), 'A calm week.', NOW - 1);
    s.world.enabled = false;
    expect(s.insights.view()).toEqual({
      available: false,
      insight: { text: 'A calm week.', writtenAt: NOW - 1 },
    });
  });
});
