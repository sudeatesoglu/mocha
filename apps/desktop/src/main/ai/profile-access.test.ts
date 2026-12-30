import { DatabaseSync } from 'node:sqlite';
import { MAX_PROFILE_BYTES, type Profile, profileBytes } from '@mocha/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { MIGRATIONS, runMigrations } from '../db/migrations.ts';
import { createProfileRepository } from '../db/profile-repository.ts';
import { createProfileAccess } from './profile-access.ts';

const FIXTURE: Profile = {
  addressAs: { id: 'a1', value: 'Jane', source: 'chat', updatedAt: 1 },
  workRhythm: {
    id: 'w1',
    value: 'Usually works about 50 min before a break',
    source: 'activity',
    updatedAt: 2,
  },
  interests: [
    { id: 'i1', value: 'Ravens', source: 'chat', updatedAt: 3, pinned: true },
    { id: 'i2', value: 'Rust', source: 'chat', updatedAt: 4 },
  ],
  currentProjects: [{ id: 'p1', value: 'A weekend game', source: 'chat', updatedAt: 5 }],
  dislikes: [],
};

describe('createProfileAccess', () => {
  let db: DatabaseSync;
  let building: boolean;
  const repository = () => createProfileRepository(db);
  const access = () =>
    createProfileAccess({
      profile: repository(),
      building: () => building,
      now: () => 99,
    });

  beforeEach(() => {
    db = new DatabaseSync(':memory:');
    runMigrations(db, MIGRATIONS);
    repository().save(FIXTURE, 1);
    building = true;
  });

  it('shows the profile and whether it is being built', () => {
    const view = access().view();
    expect(view.addressAs).toEqual({ id: 'a1', value: 'Jane', source: 'chat', pinned: false });
    expect(view.interests.map((item) => [item.value, item.pinned])).toEqual([
      ['Ravens', true],
      ['Rust', false],
    ]);
    expect(view.workRhythm?.source).toBe('activity');
    expect(view.building).toBe(true);
    building = false;
    expect(access().view().building).toBe(false);
  });

  it('shows an empty profile when nothing was saved', () => {
    repository().clear();
    expect(access().view()).toMatchObject({ interests: [], currentProjects: [], dislikes: [] });
    expect(access().view().addressAs).toBeUndefined();
  });

  it('edits an item, pins it and saves it', () => {
    const reply = access().edit('i2', 'Rust and Zig');
    expect(reply.ok && reply.view.interests[1]).toMatchObject({
      value: 'Rust and Zig',
      pinned: true,
    });
    expect(repository().get().interests[1]).toMatchObject({
      value: 'Rust and Zig',
      pinned: true,
      updatedAt: 99,
    });
  });

  it('refuses a text the filter refuses, and saves nothing', () => {
    expect(access().edit('i2', 'Treated for depression')).toEqual({
      ok: false,
      reason: 'filtered',
    });
    expect(access().edit('nope', 'Rust')).toEqual({ ok: false, reason: 'not-found' });
    expect(repository().get()).toEqual(FIXTURE);
  });

  it('pins, unpins and deletes', () => {
    expect(access().pin('p1', true)).toMatchObject({ ok: true });
    expect(repository().get().currentProjects[0]?.pinned).toBe(true);
    expect(access().pin('i1', false)).toMatchObject({ ok: true });
    expect(repository().get().interests[0]?.pinned).toBeUndefined();
    const gone = access().remove('a1');
    expect(gone.ok && gone.view.addressAs).toBeUndefined();
    expect(access().remove('a1')).toEqual({ ok: false, reason: 'not-found' });
    expect(repository().get().addressAs).toBeUndefined();
  });

  it('remembers a deleted value, but not an edit, and keeps the list out of the view', () => {
    expect(access().edit('i2', 'Golang')).toMatchObject({ ok: true });
    expect(repository().forgotten()).toEqual([]);
    access().remove('i2');
    access().remove('a1');
    access().remove('nope');
    expect(repository().forgotten()).toEqual(['golang', 'jane']);
    const shown = JSON.stringify(access().view());
    expect(shown).not.toMatch(/forgotten/i);
    expect(shown).not.toContain('jane');
  });

  it('remembers a deleted work rhythm as such, not as a value', () => {
    expect(access().remove('w1')).toMatchObject({ ok: true });
    expect(repository().rhythmForgotten()).toBe(true);
    expect(repository().forgotten()).toEqual([]);
    expect(access().view().workRhythm).toBeUndefined();
    access().clear();
    expect(repository().rhythmForgotten()).toBe(false);
  });

  it('forgets the list with Clear profile', () => {
    access().remove('i2');
    access().clear();
    expect(repository().forgotten()).toEqual([]);
  });

  it('refuses a pin that would not fit and saves nothing', () => {
    const item = (n: number, length: number, pinned: boolean) => ({
      id: `b${n}`,
      value: `${n}${'x'.repeat(length - 1)}`,
      source: 'chat' as const,
      updatedAt: n,
      ...(pinned && { pinned }),
    });
    const build = (length: number): Profile => ({
      interests: Array.from({ length: 10 }, (_, n) => item(n, 120, true)),
      currentProjects: [item(10, length, false)],
      dislikes: [],
    });
    // The last item is as long as the profile still fits with it unpinned.
    let length = 1;
    while (length < 120 && profileBytes(build(length + 1)) <= MAX_PROFILE_BYTES) length += 1;
    repository().save(build(length), 1);
    const before = repository().get();
    expect(before.currentProjects).toHaveLength(1);
    expect(access().pin('b10', true)).toEqual({ ok: false, reason: 'too-big' });
    expect(repository().get()).toEqual(before);
  });

  it('clears the profile', () => {
    const view = access().clear();
    expect(view.interests).toEqual([]);
    expect(repository().get().addressAs).toBeUndefined();
  });

  it('shows an empty profile and changes nothing when there is no database', () => {
    const none = createProfileAccess({
      profile: undefined,
      building: () => false,
      now: () => 1,
    });
    expect(none.view()).toMatchObject({ interests: [], building: false });
    expect(none.edit('a', 'x')).toEqual({ ok: false, reason: 'not-found' });
    expect(none.clear()).toMatchObject({ interests: [] });
  });
});
