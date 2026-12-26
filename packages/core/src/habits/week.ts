import { localDay } from '../time/local-day.ts';
import { type DailyStats, dailyStats, type SessionRecord } from './daily-stats.ts';

/** The days a weekly insight looks back on. */
export const WEEK_DAYS = 7;

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/** The name of the day after the one called `name`, or undefined when `name` is no day name. */
export function nextDayName(name: string): string | undefined {
  const index = (DAY_NAMES as readonly string[]).indexOf(name);
  return index < 0 ? undefined : DAY_NAMES[(index + 1) % DAY_NAMES.length];
}

/** A local calendar day, [start, end) in ms, with its short English name. */
export interface WeekDay {
  readonly start: number;
  readonly end: number;
  readonly name: (typeof DAY_NAMES)[number];
}

/**
 * The seven local days before the day of `now`, oldest first. Only whole
 * days: today is still going on, so it would look like a short day.
 */
export function pastWeek(now: number): WeekDay[] {
  const today = new Date(now);
  return Array.from({ length: WEEK_DAYS }, (_, index) => {
    const date = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() - WEEK_DAYS + index,
    );
    return { ...localDay(date.getTime()), name: DAY_NAMES[date.getDay()] as WeekDay['name'] };
  });
}

/** The past week as one span, [start, end) in ms, to read its sessions. */
export function pastWeekSpan(now: number): { start: number; end: number } {
  const today = new Date(now);
  return {
    start: new Date(today.getFullYear(), today.getMonth(), today.getDate() - WEEK_DAYS).getTime(),
    end: localDay(now).start,
  };
}

/**
 * The local Monday, at midnight, of the week containing `timestamp`. Mocha
 * writes one insight per such week.
 */
export function weekStart(timestamp: number): number {
  const date = new Date(timestamp);
  const sinceMonday = (date.getDay() + 6) % WEEK_DAYS;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - sinceMonday).getTime();
}

/** Each of `days` summed up from `sessions`, which may cover all of them. */
export function weekStats(
  sessions: readonly SessionRecord[],
  days: readonly WeekDay[],
  now: number,
): { day: WeekDay; stats: DailyStats }[] {
  return days.map((day) => ({ day, stats: dailyStats(sessions, day, now) }));
}
