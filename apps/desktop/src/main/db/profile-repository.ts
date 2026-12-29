import type { DatabaseSync } from 'node:sqlite';
import { emptyProfile, type Profile, parseProfile } from '@mocha/core';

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
  const remove = db.prepare('DELETE FROM profile');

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

    /** Forgets the whole profile. */
    clear(): void {
      remove.run();
    },
  };
}

export type ProfileRepository = ReturnType<typeof createProfileRepository>;
