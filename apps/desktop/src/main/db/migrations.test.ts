import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { MIGRATIONS, type Migration, runMigrations } from './migrations.ts';

const version = (db: DatabaseSync) => db.prepare('PRAGMA user_version').get()?.['user_version'];
const tables = (db: DatabaseSync) =>
  db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all();

const CREATE_A: Migration = { version: 1, sql: 'CREATE TABLE a (id INTEGER)' };
const CREATE_B: Migration = { version: 2, sql: 'CREATE TABLE b (id INTEGER)' };

describe('runMigrations', () => {
  it('applies pending migrations in order and records the version', () => {
    const db = new DatabaseSync(':memory:');

    runMigrations(db, [CREATE_A, CREATE_B]);

    expect(version(db)).toBe(2);
    expect(tables(db)).toEqual([{ name: 'a' }, { name: 'b' }]);
  });

  it('runs only what is new', () => {
    const db = new DatabaseSync(':memory:');
    runMigrations(db, [CREATE_A]);

    runMigrations(db, [CREATE_A, CREATE_B]);
    runMigrations(db, [CREATE_A, CREATE_B]); // running again changes nothing

    expect(version(db)).toBe(2);
  });

  it('rolls a failing migration back completely and keeps earlier ones', () => {
    const db = new DatabaseSync(':memory:');
    const broken: Migration = {
      version: 2,
      sql: 'CREATE TABLE half_done (id INTEGER); CREATE TABLE a (id INTEGER);', // a exists
    };

    expect(() => runMigrations(db, [CREATE_A, broken])).toThrow();

    expect(version(db)).toBe(1);
    expect(tables(db)).toEqual([{ name: 'a' }]);
  });

  it('refuses a database written by a newer version', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA user_version = 5');

    expect(() => runMigrations(db, [CREATE_A])).toThrow('newer than this app');
    expect(tables(db)).toEqual([]);
  });

  it('rejects versions that are not consecutive', () => {
    const db = new DatabaseSync(':memory:');

    expect(() => runMigrations(db, [{ version: 2, sql: '' }])).toThrow('has version 2');
  });

  it('applies the real migrations to an empty database', () => {
    const db = new DatabaseSync(':memory:');

    runMigrations(db, MIGRATIONS);

    expect(version(db)).toBe(MIGRATIONS.length);
    expect(tables(db)).toContainEqual({ name: 'sessions' });
    expect(tables(db)).toContainEqual({ name: 'finds' });
    expect(tables(db)).toContainEqual({ name: 'find_meter' });
  });

  it('upgrades a version 5 database and keeps its conversations', () => {
    const db = new DatabaseSync(':memory:');
    runMigrations(db, MIGRATIONS.slice(0, 5));
    db.exec(`
      INSERT INTO conversations (id, started_at, last_message_at, summary) VALUES (1, 10, 20, 'About Rust.');
      INSERT INTO messages (conversation_id, role, text, created_at) VALUES (1, 'user', 'hi', 10);
    `);
    expect(version(db)).toBe(5);

    runMigrations(db, MIGRATIONS);

    expect(version(db)).toBe(MIGRATIONS.length);
    expect(db.prepare('SELECT id, summary, ended_at FROM conversations').all()).toEqual([
      { id: 1, summary: 'About Rust.', ended_at: null },
    ]);
    expect(db.prepare('SELECT text FROM messages').all()).toEqual([{ text: 'hi' }]);
  });

  it('adds a profile table of one row, in version 7', () => {
    const db = new DatabaseSync(':memory:');
    runMigrations(db, MIGRATIONS.slice(0, 6));
    expect(tables(db)).not.toContainEqual({ name: 'profile' });

    runMigrations(db, MIGRATIONS.slice(0, 7));

    expect(version(db)).toBe(7);
    expect(tables(db)).toContainEqual({ name: 'profile' });
    db.exec("INSERT INTO profile (id, json, updated_at) VALUES (1, '{}', 0)");
    expect(() =>
      db.exec("INSERT INTO profile (id, json, updated_at) VALUES (2, '{}', 0)"),
    ).toThrow();
    expect(() =>
      db.exec("INSERT INTO profile (id, json, updated_at) VALUES (1, '{}', 0)"),
    ).toThrow();
  });

  it('adds what was deleted from the profile to its row, in version 8', () => {
    const db = new DatabaseSync(':memory:');
    runMigrations(db, MIGRATIONS.slice(0, 7));
    db.exec('INSERT INTO profile (id, json, updated_at) VALUES (1, \'{"interests":[]}\', 5)');

    runMigrations(db, MIGRATIONS.slice(0, 8));

    expect(version(db)).toBe(8);
    expect(
      db.prepare('SELECT json, forgotten, rhythm_forgotten AS rhythm FROM profile').all(),
    ).toEqual([{ json: '{"interests":[]}', forgotten: null, rhythm: 0 }]);
    expect(() => db.exec('UPDATE profile SET rhythm_forgotten = 2')).toThrow();
  });

  it('adds when a memory was offered, in version 9, and keeps the memories', () => {
    const db = new DatabaseSync(':memory:');
    runMigrations(db, MIGRATIONS.slice(0, 8));
    db.exec(
      "INSERT INTO memories (text, pinned, created_at, last_used_at, uses) VALUES ('Likes tea', 0, 1, 2, 3), ('Is learning Rust', 1, 4, NULL, 0)",
    );

    runMigrations(db, MIGRATIONS.slice(0, 9));

    expect(version(db)).toBe(9);
    expect(
      db.prepare('SELECT text, pinned, uses, offered_at AS offered FROM memories').all(),
    ).toEqual([
      { text: 'Likes tea', pinned: 0, uses: 3, offered: null },
      { text: 'Is learning Rust', pinned: 1, uses: 0, offered: null },
    ]);
  });
});
