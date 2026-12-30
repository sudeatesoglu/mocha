import { describe, expect, it } from 'vitest';
import { migrateSettings } from './migrate-settings.ts';

describe('migrateSettings', () => {
  it('moves the old accessories under look to Baby', () => {
    expect(migrateSettings({ look: { neck: 'redScarf', hat: null }, sounds: true })).toEqual({
      sounds: true,
      accessories: { baby: { neck: 'redScarf', hat: null } },
    });
  });

  it('keeps Baby accessories that are already there, and the other look', () => {
    expect(
      migrateSettings({
        look: { neck: 'redScarf', hat: null },
        accessories: { baby: { neck: null, hat: 'crown' }, adult: { neck: null, hat: null } },
      }),
    ).toEqual({
      accessories: { baby: { neck: null, hat: 'crown' }, adult: { neck: null, hat: null } },
    });
  });

  it('ignores accessories that are not an object', () => {
    expect(migrateSettings({ look: { neck: null }, accessories: 'x' })).toEqual({
      accessories: { baby: { neck: null } },
    });
    expect(migrateSettings({ look: { neck: null }, accessories: [1] })).toEqual({
      accessories: { baby: { neck: null } },
    });
  });

  it('leaves a look name, no look, and anything that is not an object alone', () => {
    for (const value of [{ look: 'adult' }, { sounds: true }, { look: null }, { look: [] }]) {
      expect(migrateSettings(value)).toBe(value);
    }
    for (const value of [null, 'text', 3, [1, 2], undefined]) {
      expect(migrateSettings(value)).toBe(value);
    }
  });
});
