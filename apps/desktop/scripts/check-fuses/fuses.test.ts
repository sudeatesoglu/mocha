import { describe, expect, it } from 'vitest';
import { checkFuses, MUST_BE_OFF } from './fuses.ts';

const NAMES = {
  RunAsNode: 0,
  EnableCookieEncryption: 1,
  GrantFileProtocolExtraPrivileges: 7,
  0: 'RunAsNode',
};
const CONFIG = {
  runAsNode: false,
  enableCookieEncryption: true,
  grantFileProtocolExtraPrivileges: false,
};
const WIRE = { version: '1', 0: 48, 1: 49, 7: 48 };

describe('checkFuses', () => {
  it('passes when every fuse reads as the config says, and logs each one', () => {
    expect(checkFuses(WIRE, CONFIG, NAMES)).toEqual([
      'RunAsNode is Disabled',
      'EnableCookieEncryption is Enabled',
      'GrantFileProtocolExtraPrivileges is Disabled',
    ]);
  });

  it('fails when the file protocol fuse is on in the binary', () => {
    expect(() => checkFuses({ ...WIRE, 7: 49 }, CONFIG, NAMES)).toThrow(
      'GrantFileProtocolExtraPrivileges is Enabled, expected Disabled',
    );
  });

  it('requires that fuse to be off even when the config does not list it, or lists it on', () => {
    const { grantFileProtocolExtraPrivileges: _, ...without } = CONFIG;
    expect(checkFuses(WIRE, without, NAMES)).toContain(
      'GrantFileProtocolExtraPrivileges is Disabled',
    );
    expect(() => checkFuses({ ...WIRE, 7: 49 }, without, NAMES)).toThrow('expected Disabled');
    expect(() => checkFuses(WIRE, { ...CONFIG, [MUST_BE_OFF]: true }, NAMES)).not.toThrow();
  });

  it('keeps every other fuse as the config sets it', () => {
    expect(() => checkFuses({ ...WIRE, 0: 49 }, CONFIG, NAMES)).toThrow(
      'RunAsNode is Enabled, expected Disabled',
    );
    expect(() => checkFuses({ ...WIRE, 1: 48 }, CONFIG, NAMES)).toThrow(
      'EnableCookieEncryption is Disabled, expected Enabled',
    );
  });

  it('names every mismatch at once, and a state that is neither on nor off', () => {
    expect(() => checkFuses({ ...WIRE, 0: 49, 1: 114, 7: 144 }, CONFIG, NAMES)).toThrow(
      /RunAsNode is Enabled.*EnableCookieEncryption is state 114.*GrantFileProtocolExtraPrivileges is state 144/,
    );
  });

  it('refuses a fuse this version does not know, or a value that is not on or off', () => {
    expect(() => checkFuses(WIRE, { ...CONFIG, madeUp: true }, NAMES)).toThrow(
      'MadeUp: not a fuse',
    );
    expect(() => checkFuses(WIRE, { ...CONFIG, runAsNode: 'no' }, NAMES)).toThrow(
      'RunAsNode: not a fuse',
    );
  });

  it.each([null, 'x', [], undefined])('refuses a config that is %j', (config) => {
    expect(() => checkFuses(WIRE, config, NAMES)).toThrow('no electronFuses');
  });
});
