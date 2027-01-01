import { RECENT_COMMENTS } from '@mocha/core';

/** A comment older than this is not "lately" any more. */
export const SAID_LATELY_MS = 30 * 60_000;

/** One remark as it is held; what a comment bubble keeps to answer its own. */
export interface SaidLine {
  readonly text: string;
  readonly at: number;
  answered: boolean;
}

/**
 * Mocha's own latest comments, so the next one neither repeats them nor
 * forgets them (#233), and so the chat knows them when it may see browsing
 * (#369). Kept in memory only: they are about what the user browses
 * (ADR-0013). Only a line the user answers is saved, by the chat (#376).
 *
 * One can be answered (#376), the newest from the Tower or a bubble's own
 * on a click: choosing it makes it pending, so the chat opens with it. Everything that forgets what was said forgets a
 * pending line too.
 */
export function createSaidLately(now: () => number) {
  let said: SaidLine[] = [];
  let cleared = 0;
  let chosen: SaidLine | undefined;
  let changed = () => {};
  let forgot = () => {};
  const fresh = ({ at }: { at: number }) => at > now() - SAID_LATELY_MS;
  const add = (text: string): SaidLine => {
    const line = { text, at: now(), answered: false };
    said = [...said, line].slice(-RECENT_COMMENTS);
    changed();
    return line;
  };
  /** Whether `line` is still held, less than half an hour old and not yet answered. */
  const canAnswer = (line = said.at(-1)): boolean =>
    line !== undefined && said.includes(line) && fresh(line) && !line.answered;
  const drop = (): void => {
    if (!chosen) return;
    chosen = undefined;
    forgot();
  };
  /** Lets a chosen line go once it is too old to answer, so it leaves the chat too. */
  const expire = (): void => {
    if (chosen && !fresh(chosen)) drop();
  };
  return {
    add,
    expire,
    /** Whether the line, or else the newest, is still there to be answered. */
    canAnswer,
    /** Makes that line pending; false when it cannot be answered. */
    choose(line = said.at(-1)): boolean {
      if (!canAnswer(line)) return false;
      chosen = line;
      return true;
    },
    /** The line the user is about to answer, for half an hour after it was said. */
    pending(): string | undefined {
      expire();
      return chosen?.text;
    },
    /** The answer came: the line is not pending, nor offered again. */
    answered(text: string): void {
      if (chosen?.text !== text) return;
      chosen.answered = true;
      chosen = undefined;
      changed();
    },
    /** The user moved on: a pending line is let go. */
    drop,
    /** Called when a line is added, answered or forgotten. */
    onChange(listener: () => void): void {
      changed = listener;
    },
    /** Called when a pending line is let go without an answer. */
    onForgot(listener: () => void): void {
      forgot = listener;
    },
    /**
     * For a line still being written: adds it only if nothing was forgotten
     * in the meantime, since it was made from what may now be off limits.
     */
    later(): (text: string) => SaidLine | undefined {
      const from = cleared;
      return (text) => (from === cleared ? add(text) : undefined);
    },
    /** Oldest first, only those from the last half hour. */
    list(): string[] {
      return said.filter(fresh).map(({ text }) => text);
    },
    clear(): void {
      cleared++;
      said = [];
      changed();
      drop();
    },
  };
}
