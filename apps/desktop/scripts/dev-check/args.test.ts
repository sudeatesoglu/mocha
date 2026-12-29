import { describe, expect, it } from 'vitest';
import { parseArgs } from './args.ts';

describe('parseArgs: start', () => {
  it('starts with nothing set when there are no flags', () => {
    expect(parseArgs(['start'])).toEqual({ kind: 'start', perch: false, sounds: false });
  });

  it('reads --perch alone, and does not take it for a look', () => {
    expect(parseArgs(['start', '--perch'])).toEqual({ kind: 'start', perch: true, sounds: false });
  });

  it('reads --look adult together with --sounds, in any order', () => {
    const expected = { kind: 'start', look: 'adult', perch: false, sounds: true };
    expect(parseArgs(['start', '--look', 'adult', '--sounds'])).toEqual(expected);
    expect(parseArgs(['start', '--sounds', '--look', 'adult'])).toEqual(expected);
  });

  it('reads every flag at once', () => {
    expect(parseArgs(['start', '--look', 'baby', '--perch', '--sounds'])).toEqual({
      kind: 'start',
      look: 'baby',
      perch: true,
      sounds: true,
    });
  });

  it('refuses an unknown look', () => {
    expect(parseArgs(['start', '--look', 'raven'])).toEqual({
      kind: 'error',
      message: 'unknown look "raven"',
    });
  });

  it('refuses --look with no value, or with another flag where the value should be', () => {
    const message = '--look needs baby or adult';
    expect(parseArgs(['start', '--look'])).toEqual({ kind: 'error', message });
    expect(parseArgs(['start', '--look', '--perch'])).toEqual({ kind: 'error', message });
  });

  it('refuses an unknown argument', () => {
    expect(parseArgs(['start', '--loud'])).toEqual({
      kind: 'error',
      message: 'unknown argument "--loud"',
    });
  });
});

describe('parseArgs: stop, clean and the rest', () => {
  it.each(['stop', 'clean'] as const)('%s takes one folder', (command) => {
    expect(parseArgs([command, '/tmp/mocha-check-abc'])).toEqual({
      kind: command,
      folder: '/tmp/mocha-check-abc',
    });
  });

  it.each(['stop', 'clean'])('%s with no folder is an error, also with only a flag', (command) => {
    expect(parseArgs([command])).toEqual({ kind: 'error', message: `${command} needs a folder` });
    expect(parseArgs([command, '--perch'])).toEqual({
      kind: 'error',
      message: `${command} needs a folder`,
    });
  });

  it('refuses more than one folder', () => {
    expect(parseArgs(['stop', 'a', 'b'])).toEqual({
      kind: 'error',
      message: 'stop takes one folder',
    });
  });

  it('refuses no command and an unknown one', () => {
    expect(parseArgs([])).toEqual({ kind: 'error', message: 'no command' });
    expect(parseArgs(['dance'])).toEqual({ kind: 'error', message: 'unknown command "dance"' });
  });
});
