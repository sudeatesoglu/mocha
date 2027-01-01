import type { BreakState } from '../habits/break-machine.ts';

/** What Mocha itself is doing; nothing that comes from browsing. */
export type MochaDoing = 'company' | 'focus' | 'break' | 'paused';

const DOING: Record<MochaDoing, string> = {
  company: 'keeping the user company while they work',
  focus: 'in a focus session with the user',
  break: 'on a break with the user',
  paused: 'paused',
};

/** What Mocha is doing in each phase of the break rules. */
export function doingOf(phase: BreakState['phase']): MochaDoing {
  if (phase === 'focusing') return 'focus';
  if (phase === 'onBreak') return 'break';
  return phase === 'paused' ? 'paused' : 'company';
}

/** The present moment, as the chat may know it (#369). */
export interface Present {
  readonly at: number;
  /** An IANA time zone; the computer's own when left out. */
  readonly timeZone?: string;
  /** When the previous conversation ended; only for the first message of a new one. */
  readonly lastChatAt?: number | undefined;
  readonly doing?: MochaDoing;
  readonly tired?: boolean;
  /** Mocha's own latest bubbles, oldest first; only while the chat may see browsing. */
  readonly saidLately?: readonly string[] | undefined;
}

// Words, not only a clock: small models read them better.
const partOfDay = (hour: number) => {
  if (hour < 5) return 'late night';
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return hour < 22 ? 'evening' : 'late evening';
};

/** "Friday, 23:40, late evening", in the local time. */
export function timeText(at: number, timeZone?: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    ...(timeZone && { timeZone }),
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((found) => found.type === type)?.value as string;
  return `${part('weekday')}, ${part('hour')}:${part('minute')}, ${partOfDay(Number(part('hour')))}`;
}

const count = (amount: number, unit: string) => `${amount} ${unit}${amount === 1 ? '' : 's'} ago`;

/** How long ago, in the largest whole unit. */
export function agoText(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return count(minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? count(hours, 'hour') : count(Math.floor(hours / 24), 'day');
}

/** The DATA entries of the present moment, in order, without Mocha's bubbles. */
export function presentData({ at, timeZone, lastChatAt, doing, tired }: Present) {
  return [
    ['now', timeText(at, timeZone)],
    ...(lastChatAt === undefined ? [] : [['lastChat', agoText(at - lastChatAt)]]),
    ...(doing ? [['youAreDoing', DOING[doing]]] : []),
    ...(tired ? [['youAreTired', true]] : []),
  ] as [string, string | boolean][];
}
