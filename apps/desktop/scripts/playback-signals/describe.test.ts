import { describe, expect, it } from 'vitest';
import { describeEvent } from './describe.ts';

const AT = new Date('2027-01-01T12:00:00Z');
const read = (userInfo: unknown) => JSON.parse(describeEvent('made.up.name', userInfo, AT));

describe('describeEvent', () => {
  it('records the time, the name, and each field as a type', () => {
    expect(
      read({
        Name: 'A Made Up Song',
        'Total Time': 1000,
        Compilation: false,
        Artists: ['Nobody'],
        Extra: { a: 1 },
        Missing: null,
      }),
    ).toEqual({
      at: '2027-01-01T12:00:00.000Z',
      name: 'made.up.name',
      userInfo: 'object',
      keys: {
        Artists: 'array',
        Compilation: 'boolean',
        Extra: 'object',
        Missing: 'null',
        Name: 'string',
        'Total Time': 'number',
      },
      genre: 'absent',
    });
  });

  it.each(['Playing', 'Paused', 'Stopped'])('keeps the playback state %s', (state) => {
    expect(read({ 'Player State': state }).playerState).toBe(state);
  });

  it.each(['Rewinding', 'playing', 'A Made Up Song', 3, null])(
    'records any other state as other: %s',
    (state) => {
      expect(read({ 'Player State': state }).playerState).toBe('other');
    },
  );

  it('reads the state from that field alone', () => {
    const line = read({ Name: 'Playing', 'player state': 'Paused' });

    expect(line).not.toHaveProperty('playerState');
    expect(JSON.stringify(line)).not.toContain('Playing');
    expect(JSON.stringify(line)).not.toContain('Paused');
  });

  it('never writes a title or a genre, even one spelled like a state', () => {
    const line = describeEvent(
      'made.up.name',
      { Name: 'Playing', Album: 'Quiet Ravens', Genre: 'Made Up Polka', 'Player State': 'Paused' },
      AT,
    );

    expect(line).not.toContain('Playing');
    expect(line).not.toContain('Quiet Ravens');
    expect(line).not.toContain('Polka');
    expect(JSON.parse(line).genre).toBe('string');
  });

  it.each([
    [undefined, 'undefined'],
    [null, 'null'],
    ['A Made Up Song', 'string'],
    [['A Made Up Song'], 'array'],
  ])('records no fields when there is no dictionary: %s', (userInfo, type) => {
    const line = describeEvent('made.up.name', userInfo, AT);

    expect(line).not.toContain('Song');
    expect(JSON.parse(line)).toMatchObject({ userInfo: type, keys: {}, genre: 'absent' });
  });

  it('takes odd types without throwing, and writes none of them', () => {
    const line = read({
      Big: 10n,
      Call: () => 'A Made Up Song',
      Mark: Symbol('Nobody'),
      Nothing: undefined,
      Genre: 7,
      'Player State': { text: 'A Made Up Song' },
    });

    expect(line.keys).toEqual({
      Big: 'bigint',
      Call: 'function',
      Genre: 'number',
      Mark: 'symbol',
      Nothing: 'undefined',
      'Player State': 'object',
    });
    expect(line).toMatchObject({ playerState: 'other', genre: 'number' });
    expect(JSON.stringify(line)).not.toMatch(/Song|Nobody/);
  });

  it('writes no artist, album or id', () => {
    const line = describeEvent(
      'made.up.name',
      { Artist: 'Nobody Band', Album: 'Quiet Ravens', 'Track ID': 'made-up:track:123' },
      AT,
    );

    expect(line).not.toMatch(/Nobody|Quiet|made-up:track|123/);
  });

  it('cuts a very long field name', () => {
    expect(Object.keys(read({ ['k'.repeat(200)]: 1 }).keys)).toEqual(['k'.repeat(64)]);
  });
});
