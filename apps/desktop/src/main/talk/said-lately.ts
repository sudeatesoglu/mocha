import { RECENT_COMMENTS } from '@mocha/core';

/** A comment older than this is not "lately" any more. */
export const SAID_LATELY_MS = 30 * 60_000;

/**
 * Mocha's own latest comments, so the next one neither repeats them nor
 * forgets them (#233), and so the chat knows them when it may see browsing
 * (#369). Kept in memory only: they are about what the user browses
 * (ADR-0013). Only a line the user answers is saved, by the chat (#376).
 *
 * The newest one can be answered (#376): choosing it makes it pending, so
 * the chat opens with it. Everything that forgets what was said forgets a
 * pending line too.
 */
export function createSaidLately(now: () => number) {
  let said: { text: string; at: number; answered: boolean }[] = [];
  let cleared = 0;
  let chosen: (typeof said)[number] | undefined;
  let changed = () => {};
  let forgot = () => {};
  const fresh = ({ at }: { at: number }) => at > now() - SAID_LATELY_MS;
  const add = (text: string): void => {
    said = [...said, { text, at: now(), answered: false }].slice(-RECENT_COMMENTS);
    changed();
  };
  const canAnswer = (): boolean => {
    const last = said.at(-1);
    return last !== undefined && fresh(last) && !last.answered;
  };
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
    /** Whether the newest line is still there to be answered. */
    canAnswer,
    /** Makes the newest line pending; false when there is none to answer. */
    choose(): boolean {
      if (!canAnswer()) return false;
      chosen = said.at(-1);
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
    later(): (text: string) => void {
      const from = cleared;
      return (text) => {
        if (from === cleared) add(text);
      };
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
