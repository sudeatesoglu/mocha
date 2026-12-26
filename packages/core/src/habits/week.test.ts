import { describe, expect, it } from 'vitest';
import type { SessionRecord } from './daily-stats.ts';
import { nextDayName, pastWeek, pastWeekSpan, WEEK_DAYS, weekStart, weekStats } from './week.ts';

const MINUTE = 60_000;
// Saturday 28 November 2026, mid-afternoon.
const NOW = new Date(2026, 10, 28, 15, 30).getTime();

describe('pastWeek', () => {
  it('is the seven whole days before today, oldest first', () => {
    const week = pastWeek(NOW);

    expect(week).toHaveLength(WEEK_DAYS);
    expect(week.map(({ name }) => name)).toEqual(['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
    expect(week[0]?.start).toBe(new Date(2026, 10, 21).getTime());
    expect(week[6]?.end).toBe(new Date(2026, 10, 28).getTime());
  });

  it('runs midnight to midnight across a daylight saving change', () => {
    // Clocks change in Europe on Sunday 29 March 2026.
    const week = pastWeek(new Date(2026, 2, 31, 12).getTime());

    expect(week[5]?.name).toBe('Sun');
    for (const [index, { start, end }] of week.entries()) {
      expect(new Date(start).getHours()).toBe(0);
      expect(end).toBe(week[index + 1]?.start ?? new Date(2026, 2, 31).getTime());
    }
  });
});

describe('nextDayName', () => {
  it('names the day after, wrapping from Saturday to Sunday', () => {
    expect(nextDayName('Tue')).toBe('Wed');
    expect(nextDayName('Sat')).toBe('Sun');
  });

  it('knows nothing of a label that is no day name', () => {
    expect(nextDayName('today')).toBeUndefined();
  });
});

describe('pastWeekSpan', () => {
  it('runs from the first day of the past week to today', () => {
    const week = pastWeek(NOW);

    expect(pastWeekSpan(NOW)).toEqual({ start: week[0]?.start, end: week[6]?.end });
  });
});

describe('weekStart', () => {
  it('is the local Monday at midnight of the week', () => {
    const monday = new Date(2026, 10, 23).getTime();

    expect(weekStart(NOW)).toBe(monday);
    expect(weekStart(monday)).toBe(monday);
    expect(weekStart(monday - 1)).toBe(new Date(2026, 10, 16).getTime());
  });

  it('starts on the Monday before a Sunday', () => {
    expect(weekStart(new Date(2026, 10, 29, 22).getTime())).toBe(new Date(2026, 10, 23).getTime());
  });
});

describe('weekStats', () => {
  it('sums up each day from sessions that cover the whole week', () => {
    const week = pastWeek(NOW);
    const tuesday = week[3]?.start as number;
    const sessions: SessionRecord[] = [
      { kind: 'work', startedAt: tuesday + 9 * 60 * MINUTE, endedAt: tuesday + 10 * 60 * MINUTE },
      { kind: 'break', startedAt: tuesday + 10 * 60 * MINUTE, endedAt: tuesday + 610 * MINUTE },
      // Across midnight into Wednesday.
      { kind: 'work', startedAt: tuesday + 23 * 60 * MINUTE, endedAt: tuesday + 25 * 60 * MINUTE },
    ];
    const stats = weekStats(sessions, week, NOW);

    expect(stats.map(({ day }) => day.name)).toEqual(week.map(({ name }) => name));
    expect(stats[3]?.stats).toEqual({
      activeMs: 120 * MINUTE,
      breaks: 1,
      longestStretchMs: 60 * MINUTE,
    });
    expect(stats[4]?.stats).toEqual({
      activeMs: 60 * MINUTE,
      breaks: 0,
      longestStretchMs: 60 * MINUTE,
    });
    expect(stats[0]?.stats).toEqual({ activeMs: 0, breaks: 0, longestStretchMs: 0 });
  });
});
