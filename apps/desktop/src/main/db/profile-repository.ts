import type { DatabaseSync } from 'node:sqlite';
import {
  addForgotten,
  emptyProfile,
  type Profile,
  parseForgotten,
  parseProfile,
} from '@mocha/core';

/**
 * What Mocha learned about the user, as one JSON row in mocha.db. The shape
 * and its limits belong to @mocha/core: what is read here goes through
 * `parseProfile`, so a damaged row never gives the chat more than valid
 * items. Values always go through bound parameters.
 */
export function createProfileRepository(db: DatabaseSync) {
  const select = db.prepare('SELECT json FROM profile WHERE id = 1');
  const upsert = db.prepare(`
    INSERT INTO profile (id, json, updated_at) VALUES (1, ?, ?)
    ON CONFLICT (id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at
  `);
  const selectForgotten = db.prepare('SELECT forgotten FROM profile WHERE id = 1');
  // Without a row yet, an empty profile is made to hold the list.
  const upsertForgotten = db.prepare(`
    INSERT INTO profile (id, json, updated_at, forgotten) VALUES (1, '{}', ?, ?)
    ON CONFLICT (id) DO UPDATE SET forgotten = excluded.forgotten
  `);
  const selectRhythm = db.prepare('SELECT rhythm_forgotten AS forgotten FROM profile WHERE id = 1');
  const upsertRhythm = db.prepare(`
    INSERT INTO profile (id, json, updated_at, rhythm_forgotten) VALUES (1, '{}', ?, 1)
    ON CONFLICT (id) DO UPDATE SET rhythm_forgotten = 1
  `);
  const remove = db.prepare('DELETE FROM profile');
  const readForgotten = (): string[] => {
    const row = selectForgotten.get() as { forgotten: string | null } | undefined;
    if (!row?.forgotten) return [];
    try {
      return parseForgotten(JSON.parse(row.forgotten));
    } catch {
      return [];
    }
  };

  return {
    /** The saved profile; an empty one before the first save or when the row is damaged. */
    get(): Profile {
      const row = select.get() as { json: string } | undefined;
      if (!row) return emptyProfile();
      try {
        return parseProfile(JSON.parse(row.json));
      } catch {
        return emptyProfile();
      }
    },

    /** Saves the profile, cut to what is valid and fits, replacing the old one. */
    save(profile: Profile, now: number): void {
      upsert.run(JSON.stringify(parseProfile(profile)), now);
    },

    /**
     * The values the user deleted, normalised, oldest first. For the merge
     * only: it never goes to a model or to the Tower.
     */
    forgotten: readForgotten,

    /** Adds a deleted value to the forgotten list (capped, the oldest goes first). */
    rememberForgotten(value: string, now: number): void {
      upsertForgotten.run(now, JSON.stringify(addForgotten(readForgotten(), value)));
    },

    /** Whether the user deleted the work rhythm, so Mocha does not work it out again. */
    rhythmForgotten(): boolean {
      return (selectRhythm.get() as { forgotten: number } | undefined)?.forgotten === 1;
    },

    /** Notes that the user deleted the work rhythm. */
    forgetRhythm(now: number): void {
      upsertRhythm.run(now);
    },

    /** Forgets the whole profile, and what was deleted from it. */
    clear(): void {
      remove.run();
    },
  };
}

export type ProfileRepository = ReturnType<typeof createProfileRepository>;
