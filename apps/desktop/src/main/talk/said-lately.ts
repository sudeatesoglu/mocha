import { RECENT_COMMENTS } from '@mocha/core';

/** A comment older than this is not "lately" any more. */
export const SAID_LATELY_MS = 30 * 60_000;

/**
 * Mocha's own latest comments, so the next one neither repeats them nor
 * forgets them (#233). Kept in memory only, never stored: they are about
 * what the user browses (ADR-0013).
 */
export function createSaidLately(now: () => number) {
  let said: { text: string; at: number }[] = [];
  return {
    add(text: string): void {
      said = [...said, { text, at: now() }].slice(-RECENT_COMMENTS);
    },
    /** Oldest first, only those from the last half hour. */
    list(): string[] {
      const since = now() - SAID_LATELY_MS;
      return said.filter(({ at }) => at > since).map(({ text }) => text);
    },
    clear(): void {
      said = [];
    },
  };
}
