/**
 * The looks Mocha can have (#275): Baby (the bundled 48 px raven) and Adult
 * (a 64 px one). Plain data, no imports: the settings window, the overlay,
 * the Tower and main all read it, and a preload may too.
 */
export const LOOKS = ['baby', 'adult'] as const;
export type LookName = (typeof LOOKS)[number];

/**
 * The looks that can be chosen and shown in this build: both ship their art
 * (#270). A look in LOOKS but not here is saved but shown as Baby until its
 * art ships.
 */
export const AVAILABLE_LOOKS: readonly LookName[] = ['baby', 'adult'];

export const LOOK_TITLES: Readonly<Record<LookName, string>> = {
  baby: 'Baby Mocha',
  adult: 'Adult Mocha',
};

/** Pixels per side of one frame of each look's sprite sheet. */
export const LOOK_SPRITE_SIZES: Readonly<Record<LookName, number>> = {
  baby: 48,
  adult: 64,
};

/** Only a name from the list, never anything else (a file, a path, a script). */
export function parseLookName(value: unknown): LookName | undefined {
  return LOOKS.find((look) => look === value);
}

/** The look in a page's query string (`?look=baby`), if it names one. */
export function lookFromSearch(search: string): LookName | undefined {
  return parseLookName(new URLSearchParams(search).get('look'));
}

/** The look to draw: the saved choice, or Baby when there is none or it is not available. */
export function shownLook(saved: LookName | undefined): LookName {
  return saved !== undefined && AVAILABLE_LOOKS.includes(saved) ? saved : 'baby';
}

/**
 * The look of a start with no saved choice: an install that already has
 * settings or a database keeps Baby; a new install gets Adult.
 */
export function initialLook(existing: { hadSettings: boolean; hadDatabase: boolean }): LookName {
  return existing.hadSettings || existing.hadDatabase ? 'baby' : 'adult';
}

/** What the Settings window shows and sends back. */
export interface AppearanceView {
  /** The look shown now. */
  look: LookName;
  /** The looks to offer. */
  available: readonly LookName[];
  /** True when the last change was refused because Mocha was flying. */
  busy: boolean;
}
