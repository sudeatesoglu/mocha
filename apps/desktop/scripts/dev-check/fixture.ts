import type { RunPairing } from './comment.ts';

/** The looks the app has (`shared/looks.ts` LOOKS; a test keeps the two lists equal). */
export const FIXTURE_LOOKS = ['baby', 'adult'] as const;
export type FixtureLook = (typeof FIXTURE_LOOKS)[number];

export interface FixtureOptions {
  readonly look?: FixtureLook;
  /** Whether Mocha now and then flies to a new perch. */
  readonly perch?: boolean;
  /** Whether Mocha makes sounds. */
  readonly sounds?: boolean;
  /** Turns the browser companion on, paired for this run only (comment.ts). */
  readonly browser?: RunPairing;
}

const KNOWN = new Set(['look', 'perch', 'sounds', 'browser']);

/** The companion may tell Mocha about a page and let it comment; nothing else. */
const companion = ({ port, token }: RunPairing) => ({
  allowed: true,
  port,
  token,
  capabilities: {
    kind: true,
    site: true,
    title: true,
    talk: true,
    nudge: false,
    browserActivity: false,
    pageActivity: false,
    pageContent: false,
  },
});

/**
 * The settings a throwaway run starts with. Only these can be set: no AI and no keychain key.
 * A fresh folder would otherwise choose its own look.
 */
export function settingsFixture(options: FixtureOptions): Record<string, unknown> {
  for (const key of Object.keys(options)) {
    if (!KNOWN.has(key)) throw new Error(`the fixture has no "${key}" setting`);
  }
  const { look, perch, sounds, browser } = options;
  if (look !== undefined && !FIXTURE_LOOKS.includes(look)) {
    throw new Error(`unknown look "${String(look)}"`);
  }
  return {
    ...(look === undefined ? {} : { look }),
    ...(perch === undefined ? {} : { perch }),
    ...(sounds === undefined ? {} : { sounds }),
    ...(browser === undefined ? {} : { browser: companion(browser) }),
  };
}
