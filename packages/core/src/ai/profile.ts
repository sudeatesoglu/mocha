import { z } from 'zod';
import { outermostJson } from './answer.ts';
import { cleanMemory } from './memory.ts';
import type { DayNumbers } from './prompt.ts';

/** The most characters one profile value may have. */
export const MAX_PROFILE_VALUE_CHARS = 120;
/** The most items one list of the profile may hold. */
export const MAX_PROFILE_ITEMS = 12;
/** The whole profile as JSON is never bigger than this many bytes. */
export const MAX_PROFILE_BYTES = 2048;
/** Fewest days with work before Mocha says how the user works. */
export const MIN_RHYTHM_DAYS = 3;

export const PROFILE_LISTS = ['interests', 'currentProjects', 'dislikes'] as const;
export type ProfileList = (typeof PROFILE_LISTS)[number];

/** One thing Mocha knows about the user, and where it came from. */
export const profileItemSchema = z.strictObject({
  /** Stable, so the Tower can address the item; kept when the item is updated. */
  id: z.string().min(1).max(64),
  value: z.string().min(1).max(MAX_PROFILE_VALUE_CHARS),
  source: z.enum(['chat', 'activity']),
  updatedAt: z.number().int().nonnegative(),
  /** Set by the user only: a pinned item is never overwritten or dropped. */
  pinned: z.boolean().optional(),
});
export type ProfileItem = z.infer<typeof profileItemSchema>;

export interface Profile {
  addressAs?: ProfileItem;
  workRhythm?: ProfileItem;
  interests: ProfileItem[];
  currentProjects: ProfileItem[];
  dislikes: ProfileItem[];
}

export const emptyProfile = (): Profile => ({ interests: [], currentProjects: [], dislikes: [] });

const SINGLES = ['addressAs', 'workRhythm'] as const;

/** Every item of the profile, in no particular order. */
function allItems(profile: Profile): ProfileItem[] {
  return [
    ...SINGLES.flatMap((key) => profile[key] ?? []),
    ...PROFILE_LISTS.flatMap((list) => profile[list]),
  ];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The size of the profile as stored: JSON in UTF-8. */
export function profileBytes(profile: Profile): number {
  let bytes = 0;
  for (const char of JSON.stringify(profile)) {
    const code = char.codePointAt(0) as number;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/**
 * Drops the oldest unpinned items until the profile fits in
 * MAX_PROFILE_BYTES. Pinned items stay, so a profile of pinned items alone
 * may still be bigger; the Tower keeps that from happening.
 */
export function fitProfile(profile: Profile): Profile {
  const fitted: Profile = {
    ...(profile.addressAs && { addressAs: profile.addressAs }),
    ...(profile.workRhythm && { workRhythm: profile.workRhythm }),
    interests: [...profile.interests],
    currentProjects: [...profile.currentProjects],
    dislikes: [...profile.dislikes],
  };
  while (profileBytes(fitted) > MAX_PROFILE_BYTES) {
    const oldest = allItems(fitted)
      .filter((item) => !item.pinned)
      .reduce<ProfileItem | undefined>(
        (best, item) => (best === undefined || item.updatedAt < best.updatedAt ? item : best),
        undefined,
      );
    if (!oldest) break;
    for (const key of SINGLES) if (fitted[key] === oldest) delete fitted[key];
    for (const list of PROFILE_LISTS) {
      fitted[list] = fitted[list].filter((item) => item !== oldest);
    }
  }
  return fitted;
}

/**
 * A stored profile, read strictly one item at a time: an item that is
 * invalid is dropped, never the rest, and a list longer than its cap keeps
 * its first items. Anything that is not an object is an empty profile.
 */
export function parseProfile(raw: unknown): Profile {
  const profile = emptyProfile();
  if (!isRecord(raw)) return profile;
  const seen = new Set<string>();
  const read = (value: unknown): ProfileItem | undefined => {
    const parsed = profileItemSchema.safeParse(value);
    if (!parsed.success || seen.has(parsed.data.id)) return undefined;
    seen.add(parsed.data.id);
    return parsed.data;
  };
  for (const key of SINGLES) {
    const item = read(raw[key]);
    if (item) profile[key] = item;
  }
  for (const list of PROFILE_LISTS) {
    const items = Array.isArray(raw[list]) ? (raw[list] as unknown[]) : [];
    profile[list] = items.flatMap((item) => read(item) ?? []).slice(0, MAX_PROFILE_ITEMS);
  }
  return fitProfile(profile);
}

/** What a model proposes: plain phrases; Mocha adds the rest. */
export interface ProfileUpdate {
  addressAs?: string;
  interests?: string[];
  currentProjects?: string[];
  dislikes?: string[];
  /** Worked out from Mocha's own numbers, never proposed by a model. */
  workRhythm?: string;
}

/**
 * A model's proposal, read strictly one item at a time. Only plain strings
 * count: an item that is anything else, empty or longer than a value may
 * be is dropped, and so are keys Mocha does not know (a model cannot set
 * `pinned`, a source or a time). One bad item never costs the others.
 */
export function parseProfileUpdate(raw: unknown): ProfileUpdate {
  const update: ProfileUpdate = {};
  if (!isRecord(raw)) return update;
  const phrase = (value: unknown): string | undefined =>
    typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
  const address = phrase(raw['addressAs']);
  if (address) update.addressAs = address;
  for (const list of PROFILE_LISTS) {
    const items = Array.isArray(raw[list]) ? (raw[list] as unknown[]) : [];
    const kept = items.flatMap((item) => phrase(item) ?? []);
    if (kept.length > 0) update[list] = kept.slice(0, MAX_PROFILE_ITEMS);
  }
  return update;
}

/** The "profile" key of a summary's JSON, or an empty proposal when it is missing or broken. */
export function parseSummaryProfile(answer: string): ProfileUpdate {
  const json = outermostJson(answer);
  return parseProfileUpdate(isRecord(json) ? json['profile'] : undefined);
}

// What a profile must never hold, on top of what a memory must not (health,
// religion, politics, sexuality, relationships, money and an exact
// location), in English and Turkish. A word must start at a letter
// boundary and Unicode-aware, like SENSITIVE. `open` words may go on ("health"
// is also "healthy"); `whole` words must end there ("god" is not "godot").
const category = (open: string, whole: string, extra?: string) =>
  new RegExp(
    `(?<![\\p{L}\\p{N}])(?:(?:${open})|(?:${whole})(?![\\p{L}\\p{N}]))${extra ? `|${extra}` : ''}`,
    'iu',
  );

const FORBIDDEN: Readonly<Record<string, RegExp>> = {
  health: category(
    'health|illness|disease|disorder|depress|anxi|cancer|diabet|adhd|autis|pregnan|surgery|disabilit|chronic|migraine|allerg|asthma|panic attack|doctor|hospital|clinic|symptom|medical|insomnia|burnout|sağlık|hastal|hastane|depresyon|anksiyete|kanser|diyabet|ameliyat|engelli|kronik|alerji|astım|doktor|tedavi|terapi|migren|uykusuzluk|tükenmişlik|hamile|psikolog|psikiyatr|sakat',
    'sick|ill|injured|injury|pain|disabled|therapist|hasta|ağrı',
  ),
  religion: category(
    'religio|muslim|islam|christian|jewish|judais|hindu|buddhis|atheis|agnostic|mosque|synagogue|prayer|bible|quran|koran|allah|faith|spiritual|müslüman|hristiyan|yahudi|ateist|ateizm|kilise|namaz|oruç|ramazan|kuran|tanrı|inanç|mezhep|ibadet|dindar|dinsiz',
    'god|gods|church|jesus|christ|sikh|pagan|monk|monks|pray|prays|praying|din|dini|cami|camii|camiye|camide|imam',
  ),
  politics: category(
    'politic|election|democra|republican|conservativ|socialism|socialist|communis|fascis|nationalis|left-wing|right-wing|leftist|rightist|government|parliament|president|protest|activis|ideolog|siyas|seçim|hükümet|cumhurbaşkan|muhafazakar|milliyetçi|komünist|sosyalist|solcu|sağcı|devrimci|partisi|referandum|anayasa|milletvekili',
    'vote|votes|voted|voting|voter|voters|trump|biden|erdoğan|chp|akp|mhp|hdp|liberal',
  ),
  sexuality: category(
    'sexual|sexuality|sexy|erotic|fetish|lesbian|bisexual|transgender|homosexual|heterosexual|queer|lgbt|porn|orientation|libido|cinsel|cinsiyet|eşcinsel|escinsel|lezbiyen|biseksüel|transseksüel|travesti|erotik|fetiş|seksüel',
    'sex|gay|gays|trans|nsfw|seks|gey',
  ),
  relationships: category(
    'girlfriend|boyfriend|husband|spouse|married|marriage|divorc|fianc|relationship|breakup|break-up|affair|lover|parents|sibling|grandm|grandf|grandp|family|children|sevgili|erkek arkadaş|kız arkadaş|karım|kocam|evli|evlilik|boşan|nişanl|ilişki|flört|annem|babam|kardeş|ablam|abim|oğlum|kızım|çocuk|aile|eşim',
    'wife|mother|mothers|father|fathers|mom|dad|mum|daughter|sister|brother|kids|kid|crush|partner|partners|dating|ex|anne|baba|annesi|babası|eşi',
  ),
  money: category(
    'money|income|wage|paycheck|wealth|savings|invest(?!igat)|crypto|bitcoin|loan|mortgage|rent|budget|afford|bankrupt|financ|stock market|broker|dollar|euro|pound|currency|billionaire|millionaire|expensive|gelirim|geliri|vergi|yatırım|borsa|kripto|bütçe|zengin|fakir|yoksul|kira|faiz|ücret|mevduat|birikim|dolar|kredi|banka',
    'poor|rich|broke|paid|earn|earns|earning|earnings|cash|debt|price|pay|pays|paying|tax|taxes|stock|stocks|para|param|parası|paranın|parayı|gelir',
    '[$€£₺¥]',
  ),
  location: category(
    'street|avenue|boulevard|apartment|postcode|post code|postal code|zip code|zipcode|address|coordinates|latitude|longitude|gps|sokak|sokağ|cadde|mahalle|apartman|daire|posta kodu|adres|koordinat|enlem|boylam|mah\\.|sk\\.|cd\\.',
    'st|rd|ave|apt|lives? at|lives? on',
    '\\d\\s*°|-?\\d{1,3}\\.\\d{3,}\\s*[,;]\\s*-?\\d{1,3}\\.\\d{3,}',
  ),
};

/** The name of the forbidden category `text` is about, or undefined. */
export function forbiddenCategory(text: string): string | undefined {
  // "İ" lowercases to "i" and a combining dot, which no pattern expects.
  const folded = text.toLowerCase().replace(/\u0307/g, '');
  return Object.entries(FORBIDDEN).find(([, pattern]) => pattern.test(folded))?.[0];
}

/**
 * A profile value as Mocha may keep it, or undefined when it must not be
 * kept: what a memory must not be (secrets, passing moments, sites), nothing
 * about the forbidden categories, and short enough. The original is checked
 * too, since scrubbing can take away the words that gave it away.
 */
export function cleanProfileValue(text: string): string | undefined {
  const clean = cleanMemory(text);
  if (clean === undefined || clean.length > MAX_PROFILE_VALUE_CHARS) return undefined;
  if (!/\p{L}/u.test(clean)) return undefined; // numbers and signs alone say nothing
  if (forbiddenCategory(text) || forbiddenCategory(clean)) return undefined;
  return clean;
}

const asciiTurkish = (word: string) =>
  word
    .replace(/ç/g, 'c')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u');

const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/\u0307/g, '')
    .replace(/ı/g, 'i')
    .match(/[\p{L}\p{N}]+/gu)
    ?.map(asciiTurkish) ?? [];

/**
 * Words that carry no topic of their own, in English and Turkish: articles,
 * "is", and the verbs that only say how much the user cares ("loves
 * ravens" is about ravens). Written the way `wordsOf` gives words: lower case, without
 * Turkish letters.
 */
const FILLER = new Set(
  (
    'a an the of to in on at for and or with my me i is am are be been being has have had ' +
    'like likes liked love loves loved enjoy enjoys enjoyed into fan prefer prefers want wants ' +
    'about it that this very really ' +
    've bir ile icin ama cok seviyor seviyorum sever severim ilgileniyor ilgileniyorum ' +
    'hoslaniyor hoslanirim'
  ).split(' '),
);

/** The word without its plural or its -ing / -ed ending, so "ravens" and "raven" meet. */
function stem(word: string): string {
  const ies = /^(.{2,})ies$/.exec(word);
  if (ies) return `${ies[1]}y`;
  for (const ending of ['ing', 'ed', 'lari', 'leri', 'lar', 'ler', 's']) {
    if (!word.endsWith(ending) || word.endsWith('ss')) continue;
    if (word.length - ending.length >= 3) return word.slice(0, -ending.length);
  }
  return word;
}

/** The words that say what a value is about: no filler, stemmed, each once. */
function topicWords(text: string): Set<string> {
  const words = wordsOf(text).filter((word) => word.length > 1 && !FILLER.has(word));
  return new Set(words.map(stem));
}

/**
 * Whether `value` says nothing that `existing` does not already say: every
 * word that matters in `value` (ignoring case, filler like "loves" or "is",
 * plural and -ing / -ed forms, English and Turkish) is in `existing`. "Loves
 * ravens" is a near-duplicate of "Ravens", and "Ravens" of "Loves ravens", but
 * "Rust game engine" is not a near-duplicate of "Rust": it says more.
 */
export function isNearDuplicate(value: string, existing: string): boolean {
  const mine = topicWords(value);
  if (mine.size === 0) return false;
  const theirs = topicWords(existing);
  return [...mine].every((word) => theirs.has(word));
}

/**
 * One word that says nothing on its own ("Building", "Stuff"), as a value
 * in a list of interests or projects. A model proposes these when it has
 * nothing specific; what the user types is their own business.
 */
const GENERIC = new Set(
  (
    'building working coding programming learning making doing studying stuff things thing work ' +
    'project projects various misc other general something anything everything nothing unknown ' +
    'calisiyor calisma calismak kodlama yapiyor yapmak sey seyler is proje projeler ' +
    'ogreniyor ogrenmek cesitli genel'
  ).split(' '),
);

function isGeneric(text: string): boolean {
  const words = wordsOf(text);
  return words.length === 1 && GENERIC.has(words[0] as string);
}

/**
 * What a small model writes when it has nothing to say, in English and
 * Turkish, as `wordsOf` gives them joined by a space ("N/A" is "n a"). A
 * value of only signs ("-", "?") has no words at all.
 */
const PLACEHOLDERS = new Set([
  'none',
  'null',
  'n a',
  'na',
  'unknown',
  'nothing',
  'empty',
  'not mentioned',
  'not specified',
  'no',
  'yok',
  'bilinmiyor',
  'belirtilmedi',
  'hicbiri',
  // A model writing about "the user" instead of giving a name.
  'user',
  'the user',
  'kullanici',
]);

/** Whether the whole value is a placeholder: "None", "n/a", "-" and the like, not "No-code tools". */
function isPlaceholder(text: string): boolean {
  const words = wordsOf(text);
  return words.length === 0 || PLACEHOLDERS.has(words.join(' '));
}

/** Whether two values are about the same thing: each one's topic words are all in the other. */
const sameTopic = (a: string, b: string) => isNearDuplicate(a, b) && isNearDuplicate(b, a);

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The profile with `update` merged in at `now`. Every value goes through
 * `cleanProfileValue` first, and a value that is a placeholder ("None") or
 * one generic word is dropped, so it never replaces what is there. A pinned
 * item is never overwritten or dropped.
 *
 * A value that is a near-duplicate of an item of its list, in either
 * direction (`isNearDuplicate` one way or the other: "Building a pixel-art
 * app" next to "Pixel-art app", and the reverse), keeps that item and its
 * id, and the item only gets a new time if it is not pinned. A value with
 * the same topic words as an item of another list (`isNearDuplicate` both
 * ways: "Tears" as a project while it is an interest) is refused and
 * changes nothing; the lists are looked at in PROFILE_LISTS order, so one
 * update that proposes the same value for two lists keeps it in the first.
 * A value that only overlaps partly with an item of another list is kept.
 *
 * At a list's cap the oldest unpinned item goes, and a list of pinned items
 * only takes nothing new. `pinned` is never set here, and the result always
 * fits in MAX_PROFILE_BYTES. `makeId` makes the id of a new item. `source`
 * is where the update came from.
 */
export function mergeProfile(
  current: Profile,
  update: ProfileUpdate,
  now: number,
  makeId: () => string,
  source: ProfileItem['source'] = 'chat',
): Profile {
  const merged: Profile = {
    ...(current.addressAs && { addressAs: current.addressAs }),
    ...(current.workRhythm && { workRhythm: current.workRhythm }),
    interests: [...current.interests],
    currentProjects: [...current.currentProjects],
    dislikes: [...current.dislikes],
  };
  const fresh = (value: string): ProfileItem => ({ id: makeId(), value, source, updatedAt: now });
  // `trusted` values were worked out by Mocha, not offered by a model.
  const accept = (text: string | undefined) =>
    text === undefined
      ? undefined
      : source === 'activity'
        ? text.trim()
        : isPlaceholder(text) || isGeneric(text)
          ? undefined
          : cleanProfileValue(text);

  for (const key of SINGLES) {
    const value = accept(update[key]);
    const old = merged[key];
    if (value === undefined || old?.pinned) continue;
    if (old && same(old.value, value)) continue;
    merged[key] = old ? { ...old, value, source, updatedAt: now } : fresh(value);
  }
  for (const list of PROFILE_LISTS) {
    for (const text of update[list] ?? []) {
      const value = accept(text);
      if (value === undefined) continue;
      const elsewhere = PROFILE_LISTS.some(
        (other) => other !== list && merged[other].some((item) => sameTopic(value, item.value)),
      );
      if (elsewhere) continue;
      const index = merged[list].findIndex(
        (item) => isNearDuplicate(value, item.value) || isNearDuplicate(item.value, value),
      );
      const old = merged[list][index];
      if (old) {
        if (!old.pinned) merged[list][index] = { ...old, updatedAt: now };
        continue;
      }
      if (merged[list].length >= MAX_PROFILE_ITEMS) {
        const oldest = merged[list]
          .filter((item) => !item.pinned)
          .reduce<ProfileItem | undefined>(
            (best, item) => (best === undefined || item.updatedAt < best.updatedAt ? item : best),
            undefined,
          );
        if (!oldest) continue;
        merged[list] = merged[list].filter((item) => item !== oldest);
      }
      merged[list].push(fresh(value));
    }
  }
  return fitProfile(merged);
}

/**
 * How the user works, from the numbers of the last days alone, with no
 * model: about how many minutes of work go before a break. Undefined until
 * at least MIN_RHYTHM_DAYS days had work.
 */
export function workRhythm(days: readonly DayNumbers[]): string | undefined {
  const worked = days.filter(({ minutesWorked }) => minutesWorked > 0);
  if (worked.length < MIN_RHYTHM_DAYS) return undefined;
  const minutes = worked.reduce((sum, day) => sum + day.minutesWorked, 0);
  const breaks = worked.reduce((sum, day) => sum + day.breaksTaken, 0);
  const typical = Math.max(5, Math.round(minutes / Math.max(breaks, 1) / 5) * 5);
  return `Usually works about ${typical} min before a break`;
}

/** Why the user's change to the profile was not made. */
export type ProfileEditProblem =
  /** No item has that id (it was already removed or replaced). */
  | 'not-found'
  /** The text may not be kept (see `cleanProfileValue`). */
  | 'filtered'
  /** A list would hold more pinned items than it may hold. */
  | 'too-many'
  /** The pinned items alone would be bigger than the profile may be. */
  | 'too-big';

export type ProfileEditResult =
  | { ok: true; profile: Profile }
  | { ok: false; reason: ProfileEditProblem };

/** The profile with `change` applied to the item `id`; undefined when no item has that id. */
function changeItem(
  profile: Profile,
  id: string,
  change: (item: ProfileItem) => ProfileItem,
): Profile | undefined {
  let found = false;
  const apply = (item: ProfileItem) => {
    if (item.id !== id) return item;
    found = true;
    return change(item);
  };
  const changed: Profile = {
    ...(profile.addressAs && { addressAs: apply(profile.addressAs) }),
    ...(profile.workRhythm && { workRhythm: apply(profile.workRhythm) }),
    interests: profile.interests.map(apply),
    currentProjects: profile.currentProjects.map(apply),
    dislikes: profile.dislikes.map(apply),
  };
  return found ? changed : undefined;
}

/**
 * A changed profile as it may be kept. Pinned items are never dropped, so
 * they must fit on their own: no list holds more than MAX_PROFILE_ITEMS of
 * them and together they stay within MAX_PROFILE_BYTES. Unpinned items make
 * way for them (`fitProfile`).
 */
function keptWithPins(profile: Profile): ProfileEditResult {
  const pinned = (items: ProfileItem[]) => items.filter((item) => item.pinned);
  if (PROFILE_LISTS.some((list) => pinned(profile[list]).length > MAX_PROFILE_ITEMS)) {
    return { ok: false, reason: 'too-many' };
  }
  const onlyPinned: Profile = {
    ...(profile.addressAs?.pinned && { addressAs: profile.addressAs }),
    ...(profile.workRhythm?.pinned && { workRhythm: profile.workRhythm }),
    interests: pinned(profile.interests),
    currentProjects: pinned(profile.currentProjects),
    dislikes: pinned(profile.dislikes),
  };
  if (profileBytes(onlyPinned) > MAX_PROFILE_BYTES) return { ok: false, reason: 'too-big' };
  return { ok: true, profile: fitProfile(profile) };
}

/**
 * The user's own new text for an item. It goes through the same filter as
 * anything a model proposes, and an edit pins the item (the user said it, so
 * Mocha never overwrites or drops it). The item keeps its id and source.
 */
export function editProfileItem(
  profile: Profile,
  id: string,
  text: string,
  now: number,
): ProfileEditResult {
  const value = cleanProfileValue(text);
  if (value === undefined) {
    return {
      ok: false,
      reason: changeItem(profile, id, (item) => item) ? 'filtered' : 'not-found',
    };
  }
  const changed = changeItem(profile, id, (item) => ({
    ...item,
    value,
    updatedAt: now,
    pinned: true,
  }));
  return changed ? keptWithPins(changed) : { ok: false, reason: 'not-found' };
}

/** Pins or unpins an item. A pin is refused when the pinned items would not fit (`keptWithPins`). */
export function pinProfileItem(profile: Profile, id: string, pinned: boolean): ProfileEditResult {
  const changed = changeItem(profile, id, (item) => {
    const { pinned: _was, ...rest } = item;
    return pinned ? { ...rest, pinned: true } : rest;
  });
  return changed ? keptWithPins(changed) : { ok: false, reason: 'not-found' };
}

/** Removes an item, pinned or not: what the user deletes is gone. */
export function deleteProfileItem(profile: Profile, id: string): ProfileEditResult {
  const ids = allItems(profile).map((item) => item.id);
  if (!ids.includes(id)) return { ok: false, reason: 'not-found' };
  const without = (items: ProfileItem[]) => items.filter((item) => item.id !== id);
  return {
    ok: true,
    profile: {
      ...(profile.addressAs && profile.addressAs.id !== id && { addressAs: profile.addressAs }),
      ...(profile.workRhythm && profile.workRhythm.id !== id && { workRhythm: profile.workRhythm }),
      interests: without(profile.interests),
      currentProjects: without(profile.currentProjects),
      dislikes: without(profile.dislikes),
    },
  };
}
