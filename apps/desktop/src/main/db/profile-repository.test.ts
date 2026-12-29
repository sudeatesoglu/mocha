import { DatabaseSync } from 'node:sqlite';
import { emptyProfile, type Profile } from '@mocha/core';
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
});
