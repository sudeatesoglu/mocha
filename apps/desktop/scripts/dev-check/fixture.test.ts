import { describe, expect, it } from 'vitest';
import { createSettingsStore } from '../../src/main/settings/settings-store.ts';
import { LOOKS } from '../../src/shared/looks.ts';
import { FIXTURE_LOOKS, settingsFixture } from './fixture.ts';

describe('settingsFixture', () => {
  it('has only the settings that were given', () => {
    expect(settingsFixture({})).toEqual({});
    expect(settingsFixture({ look: 'adult', perch: true, sounds: false })).toEqual({
      look: 'adult',
      perch: true,
      sounds: false,
    });
  });

  it('knows the same looks as the app', () => {
    expect([...FIXTURE_LOOKS]).toEqual([...LOOKS]);
  });

  it('refuses a setting it does not offer, such as AI or the browser companion', () => {
    for (const key of ['ai', 'browser', 'claudeKey']) {
      expect(() => settingsFixture({ [key]: true } as never)).toThrow(`no "${key}" setting`);
    }
  });

  it('refuses a look the app does not have', () => {
    expect(() => settingsFixture({ look: 'raven' as never })).toThrow('unknown look "raven"');
  });

  it("is read by the app's own settings loader exactly as written", async () => {
    const fixture = settingsFixture({ look: 'adult', perch: true, sounds: true });
    const store = createSettingsStore(
      'settings.json',
      {
        read: async () => JSON.stringify(fixture),
        write: async () => {},
        rename: async () => {},
      },
      { warn: () => {} },
    );

    expect(await store.load()).toMatchObject(fixture);
  });
});
