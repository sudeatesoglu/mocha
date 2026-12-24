import {
  cleanAnswer,
  insightPrompt,
  MAX_INSIGHT_CHARS,
  pastWeekSpan,
  weekNumbers,
  weekStart,
  workedThisWeek,
} from '@mocha/core';
import type { AiProblem } from '../../shared/ai.ts';
import type { InsightReply, InsightView } from '../../shared/chat.ts';
import type { MemoryRepository } from '../db/memory-repository.ts';
import type { SessionRepository } from '../db/session-repository.ts';
import type { AiProvider } from './ai-provider.ts';

/** A failed weekly insight is tried again after this long, not sooner. */
export const INSIGHT_RETRY_MS = 60 * 60_000;

export interface InsightDeps {
  memory: Pick<MemoryRepository, 'insight' | 'saveInsight'>;
  sessions: Pick<SessionRepository, 'overlapping'>;
  /** Whether the user lets Mocha write one (AI on, "A weekly insight" on). */
  enabled(): boolean;
  /** The model to ask, why there is none, or undefined while AI is off. */
  provider(): AiProvider | AiProblem | undefined;
  now(): number;
  logger: { warn(message: string, details?: unknown): void };
}

/**
 * Mocha's weekly insight (ADR-0013): a few words about the past seven days,
 * written by the model from the numbers per day only, once a week or when
 * the user asks. Only the latest one is kept, until the next replaces it.
 */
export function createInsightService(deps: InsightDeps) {
  let writing: Promise<InsightReply> | undefined;
  let triedAt = Number.NEGATIVE_INFINITY;

  const view = (): InsightView => {
    const latest = deps.memory.insight();
    return {
      available: deps.enabled(),
      ...(latest && { insight: { text: latest.text, writtenAt: latest.createdAt } }),
    };
  };

  async function writeNow(): Promise<InsightReply> {
    const provider = deps.enabled() ? deps.provider() : undefined;
    if (provider === undefined) return { ok: false, problem: 'off' };
    if (typeof provider === 'string') return { ok: false, problem: provider };
    const now = deps.now();
    const span = pastWeekSpan(now);
    let week: ReturnType<typeof weekNumbers>;
    try {
      week = weekNumbers(deps.sessions.overlapping(span.start, span.end), now);
    } catch (error) {
      deps.logger.warn('[insight] could not read the week’s sessions', error);
      return { ok: false, problem: 'unavailable' };
    }
    if (!workedThisWeek(week)) return { ok: false, problem: 'quiet' };
    const result = await provider.answer(insightPrompt(week));
    if (!result.ok) return result;
    const text = cleanAnswer(result.text, { maxChars: MAX_INSIGHT_CHARS });
    if (!text) return { ok: false, problem: 'unavailable' };
    try {
      deps.memory.saveInsight(weekStart(now), text, deps.now());
    } catch (error) {
      deps.logger.warn('[insight] could not keep the insight', error);
      return { ok: false, problem: 'unavailable' };
    }
    return { ok: true, view: view() };
  }

  return {
    view,
    /** Writes one now, for the past seven days; one at a time. */
    write(): Promise<InsightReply> {
      triedAt = deps.now();
      writing ??= writeNow().finally(() => {
        writing = undefined;
      });
      return writing;
    },
    /**
     * Whether to write this week's insight now: it is on, not written yet,
     * and not tried within the last hour (the model may be away).
     */
    due(): boolean {
      const now = deps.now();
      if (!deps.enabled() || writing || now - triedAt < INSIGHT_RETRY_MS) return false;
      const latest = deps.memory.insight();
      return latest === undefined || latest.weekStart < weekStart(now);
    },
  };
}

export type InsightService = ReturnType<typeof createInsightService>;
