import { DatabaseSync } from 'node:sqlite';
import { emptyProfile, MAX_FORGOTTEN, type Profile } from '@mocha/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { MIGRATIONS, runMigrations } from './migrations.ts';
import { createProfileRepository, type ProfileRepository } from './profile-repository.ts';

const profile: Profile = {
  addressAs: { id: 'a', value: 'Jane', source: 'chat', updatedAt: 5 },
  interests: [{ id: 'i', value: 'Ravens', source: 'chat', updatedAt: 6, pinned: true }],
  currentProjects: [],
  dislikes: [],
};

describe('createProfileRepository', () => {
  let db: DatabaseSync;
  let repository: ProfileRepository;

  beforeEach(() => {
    db = new DatabaseSync(':memory:');
    runMigrations(db, MIGRATIONS);
    repository = createProfileRepository(db);
  });

  it('is empty before the first save', () => {
    expect(repository.get()).toEqual(emptyProfile());
  });

  it('saves and reads the profile, replacing the one before in the same row', () => {
    repository.save(profile, 10);
    expect(repository.get()).toEqual(profile);
    repository.save(emptyProfile(), 20);
    expect(repository.get()).toEqual(emptyProfile());
    expect(db.prepare('SELECT id, updated_at FROM profile').all()).toEqual([
      { id: 1, updated_at: 20 },
    ]);
  });

  it('clears the profile', () => {
    repository.save(profile, 10);
    repository.clear();
    expect(repository.get()).toEqual(emptyProfile());
    expect(db.prepare('SELECT count(*) AS n FROM profile').get()).toEqual({ n: 0 });
  });

  it('stores only what the schema allows, and reads only what is valid', () => {
    const bad = {
      ...profile,
      interests: [...profile.interests, { id: 'x', value: '', source: 'chat', updatedAt: 1 }],
    };
    repository.save(bad as Profile, 1);
    expect(repository.get().interests).toEqual(profile.interests);

    db.prepare('UPDATE profile SET json = ?').run('{"interests":[{"id":"x"}, 3],"addressAs":"no"}');
    expect(repository.get()).toEqual(emptyProfile());
  });

  it('is empty when the row is not JSON', () => {
    db.prepare('INSERT INTO profile (id, json, updated_at) VALUES (1, ?, 0)').run('not json');
    expect(repository.get()).toEqual(emptyProfile());
  });

  describe('the forgotten list', () => {
    it('is empty before anything was deleted', () => {
      expect(repository.forgotten()).toEqual([]);
      repository.save(profile, 1);
      expect(repository.forgotten()).toEqual([]);
    });

    it('keeps what was deleted, normalised, and survives a save of the profile', () => {
      repository.save(profile, 1);
      repository.rememberForgotten('  Loud   Music ', 2);
      repository.rememberForgotten('Ravens', 3);
      repository.save(emptyProfile(), 4);

      expect(repository.forgotten()).toEqual(['loud music', 'ravens']);
      expect(repository.get()).toEqual(emptyProfile());
    });

    it('can hold a deleted value before any profile was saved', () => {
      repository.rememberForgotten('Ravens', 2);
      expect(repository.forgotten()).toEqual(['ravens']);
      expect(repository.get()).toEqual(emptyProfile());
    });

    it('is capped, the oldest entry going first', () => {
      for (let i = 0; i < MAX_FORGOTTEN + 5; i++) repository.rememberForgotten(`value ${i}`, i);
      const list = repository.forgotten();
      expect(list).toHaveLength(MAX_FORGOTTEN);
      expect(list[0]).toBe('value 5');
      expect(list.at(-1)).toBe(`value ${MAX_FORGOTTEN + 4}`);
    });

    it('is emptied with the profile', () => {
      repository.save(profile, 1);
      repository.rememberForgotten('Ravens', 2);
      repository.clear();
      expect(repository.forgotten()).toEqual([]);
      repository.save(profile, 3);
      expect(repository.forgotten()).toEqual([]);
    });

    it('is empty when the column is damaged', () => {
      for (const damaged of ['not json', '{"a":1}', '']) {
        db.prepare('DELETE FROM profile').run();
        db.prepare(
          "INSERT INTO profile (id, json, updated_at, forgotten) VALUES (1, '{}', 0, ?)",
        ).run(damaged);
        expect(repository.forgotten()).toEqual([]);
      }
    });
  });

  describe('the deleted work rhythm', () => {
    it('is not deleted before the user says so', () => {
      expect(repository.rhythmForgotten()).toBe(false);
      repository.save(profile, 1);
      expect(repository.rhythmForgotten()).toBe(false);
    });

    it('stays deleted across saves, and is independent of the forgotten values', () => {
      repository.save(profile, 1);
      repository.forgetRhythm(2);
      repository.save(emptyProfile(), 3);
      expect(repository.rhythmForgotten()).toBe(true);
      expect(repository.forgotten()).toEqual([]);
      repository.rememberForgotten('Ravens', 4);
      expect(repository.rhythmForgotten()).toBe(true);
    });

    it('can be noted before any profile was saved', () => {
      repository.forgetRhythm(2);
      expect(repository.rhythmForgotten()).toBe(true);
      expect(repository.get()).toEqual(emptyProfile());
    });

    it('is reset with the profile', () => {
      repository.forgetRhythm(2);
      repository.clear();
      expect(repository.rhythmForgotten()).toBe(false);
    });
  });
});
