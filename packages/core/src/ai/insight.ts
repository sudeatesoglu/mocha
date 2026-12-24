import type { SessionRecord } from '../habits/daily-stats.ts';
import { pastWeek, weekStats } from '../habits/week.ts';
import { type DayNumbers, dayNumbers } from './prompt.ts';

/** Longest weekly insight Mocha keeps: a few sentences. */
export const MAX_INSIGHT_CHARS = 500;

/**
 * The past seven days as the weekly insight's model sees them (ADR-0013):
 * per day, in whole minutes, oldest first. Never single sessions' times.
 */
export function weekNumbers(sessions: readonly SessionRecord[], now: number): DayNumbers[] {
  return weekStats(sessions, pastWeek(now), now).map(({ day, stats }) =>
    dayNumbers(day.name, stats),
  );
}

/** Whether there is anything to say: a week without work gets no insight. */
export function workedThisWeek(week: readonly DayNumbers[]): boolean {
  return week.some(({ minutesWorked }) => minutesWorked > 0);
}
