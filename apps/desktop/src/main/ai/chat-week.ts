import { type DayNumbers, pastWeekSpan, weekNumbers, workedThisWeek } from '@mocha/core';
import type { SessionRepository } from '../db/session-repository.ts';
import type { AiSettings } from './ai-settings.ts';

/** Whether the chat may see last week's numbers: AI on, chat on and this switch on. */
export const chatSeesWeek = ({ provider, features }: AiSettings): boolean =>
  provider !== 'off' && features.chat && features.chatWeek;

/**
 * Reads the past seven days' numbers for one chat message (ADR-0013), at the
 * moment it is called, so the switch works on the next message. The sessions
 * are not read at all unless the chat may see the week. Numbers only,
 * oldest first; undefined for a week without work (not seven zeros) or when
 * the database cannot be read.
 */
export function createChatWeek(
  ai: () => AiSettings,
  sessions: Pick<SessionRepository, 'overlapping'>,
  logger: { warn(message: string, details?: unknown): void },
): (now: number) => DayNumbers[] | undefined {
  return (now) => {
    if (!chatSeesWeek(ai())) return undefined;
    const span = pastWeekSpan(now);
    try {
      const week = weekNumbers(sessions.overlapping(span.start, span.end), now);
      return workedThisWeek(week) ? week : undefined;
    } catch (error) {
      logger.warn('[chat] could not read the week’s sessions', error);
      return undefined;
    }
  };
}
