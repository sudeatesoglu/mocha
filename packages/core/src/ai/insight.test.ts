import { describe, expect, it } from 'vitest';
import type { SessionRecord } from '../habits/daily-stats.ts';
import { weekNumbers, workedThisWeek } from './insight.ts';

// Saturday 28 November 2026; the week is Saturday 21 to Friday 27.
const NOW = new Date(2026, 10, 28, 15, 30).getTime();
const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 10, day, hour, minute).getTime();

describe('weekNumbers', () => {
  it('gives the past seven days by name, in whole minutes, oldest first', () => {
    const sessions: SessionRecord[] = [
      { kind: 'work', startedAt: at(24, 9), endedAt: at(24, 10, 20) },
      { kind: 'break', startedAt: at(24, 10, 20), endedAt: at(24, 10, 30) },
      { kind: 'work', startedAt: at(24, 10, 30), endedAt: at(24, 11) },
      // Today is not part of the week.
      { kind: 'work', startedAt: at(28, 9), endedAt: null },
    ];
    const week = weekNumbers(sessions, NOW);

    expect(week.map(({ day }) => day)).toEqual(['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
    expect(week[3]).toEqual({
      day: 'Tue',
      minutesWorked: 110,
      breaksTaken: 1,
      longestWorkWithoutBreakMinutes: 80,
    });
    expect(week.filter(({ minutesWorked }) => minutesWorked > 0)).toHaveLength(1);
  });

  it('carries no session times, only per-day numbers', () => {
    const sessions: SessionRecord[] = [{ kind: 'work', startedAt: at(25, 8), endedAt: at(25, 9) }];

    for (const day of weekNumbers(sessions, NOW)) {
      expect(Object.keys(day).sort()).toEqual([
        'breaksTaken',
        'day',
        'longestWorkWithoutBreakMinutes',
        'minutesWorked',
      ]);
      expect(Object.values(day)).not.toContain(at(25, 8));
    }
  });
});

describe('workedThisWeek', () => {
  it('is false for a week without work, so Mocha says nothing about it', () => {
    expect(workedThisWeek(weekNumbers([], NOW))).toBe(false);
    expect(
      workedThisWeek(
        weekNumbers([{ kind: 'work', startedAt: at(27, 9), endedAt: at(27, 9, 5) }], NOW),
      ),
    ).toBe(true);
  });
});
