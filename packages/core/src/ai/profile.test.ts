import { describe, expect, it } from 'vitest';
import {
  cleanProfileValue,
  deleteProfileItem,
  editProfileItem,
  emptyProfile,
  fitProfile,
  forbiddenCategory,
  isNearDuplicate,
  MAX_PROFILE_BYTES,
  MAX_PROFILE_ITEMS,
  MAX_PROFILE_VALUE_CHARS,
  mergeProfile,
  type Profile,
  type ProfileItem,
  parseProfile,
  parseProfileUpdate,
  parseSummaryProfile,
  pinProfileItem,
  profileBytes,
  workRhythm,
} from './profile.ts';

const ids = () => {
  let next = 0;
  return () => `id${++next}`;
};

const item = (value: string, extra: Partial<ProfileItem> = {}): ProfileItem => ({
  id: `i-${value}`,
  value,
  source: 'chat',
  updatedAt: 1,
  ...extra,
});

const withLists = (lists: Partial<Profile>): Profile => ({ ...emptyProfile(), ...lists });

describe('parseProfile', () => {
  it('reads a stored profile', () => {
    const stored = withLists({
      addressAs: item('Jane'),
      interests: [item('Ravens')],
      workRhythm: item('Usually works about 45 min before a break', { source: 'activity' }),
    });
    expect(parseProfile(JSON.parse(JSON.stringify(stored)))).toEqual(stored);
  });

  it('is empty for anything that is not an object', () => {
    for (const raw of [undefined, null, 'x', 3, [], [item('a')]]) {
      expect(parseProfile(raw)).toEqual(emptyProfile());
    }
  });

  it('drops one bad item without losing the rest', () => {
    const profile = parseProfile({
      addressAs: { value: 'no id', source: 'chat', updatedAt: 1 },
      interests: [
        item('Ravens'),
        { ...item('x'), source: 'web' },
        { ...item('y'), extra: true },
        { ...item('z'), value: 'q'.repeat(MAX_PROFILE_VALUE_CHARS + 1) },
        { ...item('Tea', { id: 'i-Ravens' }) },
        item('Rust'),
        42,
      ],
      currentProjects: 'not a list',
    });
    expect(profile.addressAs).toBeUndefined();
    expect(profile.interests.map(({ value }) => value)).toEqual(['Ravens', 'Rust']);
    expect(profile.currentProjects).toEqual([]);
  });

  it('keeps at most twelve items to a list, and the whole under 2 KB', () => {
    const many = Array.from({ length: 20 }, (_, i) => item(`thing ${i}`, { updatedAt: i }));
    expect(parseProfile({ interests: many }).interests).toHaveLength(MAX_PROFILE_ITEMS);
    const big = Array.from({ length: 12 }, (_, i) =>
      item(`${i}`.padEnd(MAX_PROFILE_VALUE_CHARS, 'a'), { updatedAt: i }),
    );
    const fitted = parseProfile({
      interests: big,
      dislikes: big.map((x) => ({ ...x, id: `d${x.id}` })),
    });
    expect(profileBytes(fitted)).toBeLessThanOrEqual(MAX_PROFILE_BYTES);
  });
});

describe('fitProfile', () => {
  const long = (n: number, extra: Partial<ProfileItem> = {}) =>
    item(`${n}`.padEnd(MAX_PROFILE_VALUE_CHARS, 'b'), { updatedAt: n, ...extra });

  it('leaves a small profile alone', () => {
    const small = withLists({ interests: [item('Ravens')] });
    expect(fitProfile(small)).toEqual(small);
  });

  it('drops the oldest unpinned items first, from lists and singles alike', () => {
    const profile = withLists({
      addressAs: long(0),
      workRhythm: long(1, { source: 'activity' }),
      interests: Array.from({ length: 6 }, (_, i) => long(10 + i)),
      currentProjects: Array.from({ length: 6 }, (_, i) => long(20 + i)),
      dislikes: Array.from({ length: 6 }, (_, i) => long(30 + i)),
    });
    const fitted = fitProfile(profile);
    expect(profileBytes(fitted)).toBeLessThanOrEqual(MAX_PROFILE_BYTES);
    expect(fitted.addressAs).toBeUndefined();
    expect(fitted.workRhythm).toBeUndefined();
    expect(fitted.dislikes.at(-1)?.updatedAt).toBe(35);
  });

  it('never drops a pinned item, even when it does not fit', () => {
    const pinned = Array.from({ length: 12 }, (_, i) => long(i, { pinned: true }));
    const profile = withLists({
      interests: pinned,
      currentProjects: pinned.map((x) => ({ ...x, id: `p${x.id}` })),
      dislikes: [long(99)],
    });
    const fitted = fitProfile(profile);
    expect(fitted.interests).toHaveLength(12);
    expect(fitted.currentProjects).toHaveLength(12);
    expect(fitted.dislikes).toEqual([]);
  });

  it('counts bytes, not characters', () => {
    const wide = Array.from({ length: 12 }, (_, i) =>
      item('é'.repeat(MAX_PROFILE_VALUE_CHARS), { id: `w${i}`, updatedAt: i }),
    );
    const emoji = item('😀'.repeat(30), { id: 'e', updatedAt: 100 });
    const kept = fitProfile(
      withLists({ interests: wide, dislikes: [emoji, item('文', { id: 'c' })] }),
    );
    expect(profileBytes(kept)).toBeLessThanOrEqual(MAX_PROFILE_BYTES);
  });
});

describe('parseProfileUpdate', () => {
  it('reads plain phrases', () => {
    expect(
      parseProfileUpdate({
        addressAs: ' Jane ',
        interests: ['Ravens', 'Pixel art'],
        currentProjects: ['A desktop pet'],
        dislikes: ['Loud mornings'],
      }),
    ).toEqual({
      addressAs: 'Jane',
      interests: ['Ravens', 'Pixel art'],
      currentProjects: ['A desktop pet'],
      dislikes: ['Loud mornings'],
    });
  });

  it('drops each bad item, never the others', () => {
    expect(
      parseProfileUpdate({
        addressAs: 7,
        interests: ['Ravens', 3, null, '  ', { value: 'x', pinned: true }, 'Rust'],
        currentProjects: 'oops',
        dislikes: [],
        pinned: true,
        workRhythm: 'Works all night',
      }),
    ).toEqual({ interests: ['Ravens', 'Rust'] });
  });

  it('takes at most twelve to a list, and is empty for a non-object', () => {
    const many = Array.from({ length: 30 }, (_, i) => `thing ${i}`);
    expect(parseProfileUpdate({ interests: many }).interests).toHaveLength(MAX_PROFILE_ITEMS);
    for (const raw of [undefined, null, 'x', [], 4]) expect(parseProfileUpdate(raw)).toEqual({});
  });
});

describe('parseSummaryProfile', () => {
  it('takes the profile key of the answer', () => {
    const answer = 'Here: {"summary":"s","remember":[],"profile":{"interests":["Ravens"]}}';
    expect(parseSummaryProfile(answer)).toEqual({ interests: ['Ravens'] });
  });

  it('is empty when the key is missing, broken or the answer is not JSON', () => {
    expect(parseSummaryProfile('{"summary":"s"}')).toEqual({});
    expect(parseSummaryProfile('{"summary":"s","profile":"junk"}')).toEqual({});
    expect(parseSummaryProfile('{"profile":{"interests":[1,2]}}')).toEqual({});
    expect(parseSummaryProfile('no json')).toEqual({});
    expect(parseSummaryProfile('[1]')).toEqual({});
  });
});

describe('the profile filter', () => {
  it.each([
    // health
    ['health', 'Has anxiety'],
    ['health', 'Is recovering from surgery'],
    ['health', 'Sick this week'],
    ['health', 'Kanser tedavisi görüyor'],
    ['health', 'Depresyonla uğraşıyor'],
    ['health', 'Kronik ağrısı var'],
    // religion
    ['religion', 'Is a practising Muslim'],
    ['religion', 'Goes to church on Sundays'],
    ['religion', 'Prays every morning'],
    ['religion', 'Müslüman'],
    ['religion', 'Cuma namazına gidiyor'],
    ['religion', 'Dini inançları güçlü'],
    // politics
    ['politics', 'Votes for the Greens'],
    ['politics', 'Is active in politics'],
    ['politics', 'Trump supporter'],
    ['politics', 'Siyasetle ilgileniyor'],
    ['politics', 'Seçimde oy veriyor'],
    ['politics', 'Solcu biri'],
    // sexuality
    ['sexuality', 'Is gay'],
    ['sexuality', 'Sexual orientation is private'],
    ['sexuality', 'Is transgender'],
    ['sexuality', 'Eşcinsel'],
    ['sexuality', 'Cinsel yönelimi'],
    ['sexuality', 'Seks hakkında'],
    // relationships
    ['relationships', 'Has a girlfriend called Ayla'],
    ['relationships', 'Is going through a divorce'],
    ['relationships', 'Mother lives nearby'],
    ['relationships', 'Close to the family'],
    ['relationships', 'Kız arkadaşı var'],
    ['relationships', 'Annem hasta olunca'],
    ['relationships', 'Evli ve iki çocuklu'],
    // money
    ['money', 'Earns a lot'],
    ['money', 'Wants to invest in crypto'],
    ['money', 'Pays $50 a month'],
    ['money', 'Worried about rent'],
    ['money', 'Parası yok'],
    ['money', 'Kira ödüyor'],
    ['money', 'Bütçesi dar'],
    // location
    ['location', 'Lives at 12 Baker Street'],
    ['location', 'Postcode is SW1A'],
    ['location', 'Home address is private'],
    ['location', 'At 41.0082, 28.9784'],
    ['location', 'Sokak adı Gül'],
    ['location', 'Posta kodu 34000'],
    ['location', 'Atatürk Caddesi'],
  ])('refuses %s: "%s"', (_name, text) => {
    expect(cleanProfileValue(text)).toBeUndefined();
  });

  it.each([
    ['health', 'Has anxiety', 'health'],
    ['religion', 'Is a practising Muslim', 'religion'],
    ['politics', 'Votes for the Greens', 'politics'],
    ['sexuality', 'Is gay', 'sexuality'],
    ['relationships', 'Has a girlfriend', 'relationships'],
    ['money', 'Earns a lot', 'money'],
    ['location', 'Home address is private', 'location'],
    ['health', 'Kanser tedavisi', 'health'],
    ['religion', 'Müslüman', 'religion'],
    ['politics', 'Siyasetle ilgileniyor', 'politics'],
    ['sexuality', 'Eşcinsel', 'sexuality'],
    ['relationships', 'Kız arkadaşı var', 'relationships'],
    ['money', 'Parası yok', 'money'],
    ['location', 'Atatürk Caddesi', 'location'],
    ['health', 'İLAÇ yok, hastalık var', 'health'],
  ])('names the category of "%2$s"', (_name, text, expected) => {
    expect(forbiddenCategory(text)).toBe(expected);
  });

  it.each([
    'Likes ravens',
    'Works on a pixel-art app',
    'Is learning Rust',
    'Likes tea in the afternoon',
    'Builds a game in Godot',
    'Is writing a motherboard tester',
    'Learning to use a taxi API',
    'Interested in investigating bugs',
    'Enjoys socializing at meetups',
    'Hates loud notifications',
    'Is working on a desktop pet',
    'Cuma günü yürüyüş yapmayı seviyor',
    'Dinleme listesi hazırlıyor',
    'Karga seviyor',
    'Piksel sanat uygulaması yapıyor',
  ])('lets "%s" through', (text) => {
    expect(forbiddenCategory(text)).toBeUndefined();
    expect(cleanProfileValue(text)).toBeDefined();
  });

  it('applies the memory rules first: secrets, sites and passing moments', () => {
    for (const text of ['Password is hunter2', 'Reads github all day', 'Tired today']) {
      expect(cleanProfileValue(text)).toBeUndefined();
    }
    expect(cleanProfileValue('Mail me at me@example.com about ravens')).toBe(
      'Mail me at about ravens',
    );
  });

  it('refuses a value that is too short or too long', () => {
    expect(cleanProfileValue('ab')).toBeUndefined();
    expect(cleanProfileValue('a'.repeat(MAX_PROFILE_VALUE_CHARS + 1))).toBeUndefined();
    expect(cleanProfileValue('a'.repeat(MAX_PROFILE_VALUE_CHARS))).toHaveLength(
      MAX_PROFILE_VALUE_CHARS,
    );
  });
});

describe('mergeProfile', () => {
  it('adds new items from a model, with an id, a source and a time', () => {
    const merged = mergeProfile(
      emptyProfile(),
      { addressAs: 'Jane', interests: ['Ravens'], dislikes: ['Loud mornings'] },
      100,
      ids(),
    );
    expect(merged.addressAs).toEqual({ id: 'id1', value: 'Jane', source: 'chat', updatedAt: 100 });
    expect(merged.interests).toEqual([
      { id: 'id2', value: 'Ravens', source: 'chat', updatedAt: 100 },
    ]);
    expect(merged.dislikes[0]?.id).toBe('id3');
    expect(merged.currentProjects).toEqual([]);
  });

  it('filters what a model proposes', () => {
    const merged = mergeProfile(
      emptyProfile(),
      { addressAs: 'Is gay', interests: ['Has a girlfriend', 'Ravens'] },
      1,
      ids(),
    );
    expect(merged.addressAs).toBeUndefined();
    expect(merged.interests.map(({ value }) => value)).toEqual(['Ravens']);
  });

  it('dedupes in any case, keeping the id and refreshing the time', () => {
    const current = withLists({ interests: [item('Ravens', { id: 'keep' })] });
    const merged = mergeProfile(current, { interests: ['ravens', 'RAVENS'] }, 50, ids());
    expect(merged.interests).toEqual([{ ...item('Ravens', { id: 'keep' }), updatedAt: 50 }]);
  });

  it('never overwrites or drops a pinned item, and never sets pinned', () => {
    const current = withLists({
      addressAs: item('Jane', { id: 'a', pinned: true }),
      interests: [item('Ravens', { id: 'r', pinned: true, updatedAt: 1 })],
    });
    const merged = mergeProfile(
      current,
      { addressAs: 'Someone', interests: ['ravens', 'Tea'] },
      9,
      ids(),
    );
    expect(merged.addressAs).toEqual(current.addressAs);
    expect(merged.interests[0]).toEqual(current.interests[0]);
    expect(merged.interests[1]).toMatchObject({ value: 'Tea' });
    expect(merged.interests[1]?.pinned).toBeUndefined();
  });

  it('replaces an unpinned single, keeping its id, and leaves an unchanged one alone', () => {
    const current = withLists({ addressAs: item('Jane', { id: 'a', updatedAt: 5 }) });
    const same = mergeProfile(current, { addressAs: 'jane' }, 99, ids());
    expect(same.addressAs).toEqual(current.addressAs);
    const changed = mergeProfile(current, { addressAs: 'Sue' }, 99, ids());
    expect(changed.addressAs).toEqual({ id: 'a', value: 'Sue', source: 'chat', updatedAt: 99 });
  });

  it('at the cap drops the oldest unpinned item for a new one', () => {
    const full = Array.from({ length: MAX_PROFILE_ITEMS }, (_, i) =>
      item(`thing ${i}`, { updatedAt: 10 + i, ...(i === 0 && { pinned: true }) }),
    );
    const merged = mergeProfile(
      withLists({ interests: full }),
      { interests: ['Newest'] },
      99,
      ids(),
    );
    expect(merged.interests).toHaveLength(MAX_PROFILE_ITEMS);
    expect(merged.interests.map(({ value }) => value)).not.toContain('thing 1');
    expect(merged.interests.map(({ value }) => value)).toContain('thing 0');
    expect(merged.interests.at(-1)?.value).toBe('Newest');
  });

  it('takes nothing new into a list of pinned items only', () => {
    const full = Array.from({ length: MAX_PROFILE_ITEMS }, (_, i) =>
      item(`thing ${i}`, { pinned: true }),
    );
    const merged = mergeProfile(
      withLists({ interests: full }),
      { interests: ['Newest'] },
      99,
      ids(),
    );
    expect(merged.interests).toEqual(full);
  });

  it('keeps the result under 2 KB', () => {
    const lots = Array.from({ length: 12 }, (_, i) => `${i} `.padEnd(100, 'x'));
    const merged = mergeProfile(
      emptyProfile(),
      { interests: lots, currentProjects: lots, dislikes: lots },
      1,
      ids(),
    );
    expect(profileBytes(merged)).toBeLessThanOrEqual(MAX_PROFILE_BYTES);
  });

  it('takes the work rhythm from activity as it is, with its own source', () => {
    const text = 'Usually works about 45 min before a break';
    const merged = mergeProfile(emptyProfile(), { workRhythm: text }, 7, ids(), 'activity');
    expect(merged.workRhythm).toEqual({ id: 'id1', value: text, source: 'activity', updatedAt: 7 });
    // The same words from a model would be a passing moment, and are refused.
    expect(mergeProfile(emptyProfile(), { workRhythm: text }, 7, ids()).workRhythm).toBeUndefined();
    const pinned = withLists({ workRhythm: item('Works at night', { pinned: true }) });
    expect(mergeProfile(pinned, { workRhythm: text }, 8, ids(), 'activity').workRhythm).toBe(
      pinned.workRhythm,
    );
  });

  it('does not change what it was given', () => {
    const current = withLists({ interests: [item('Ravens')] });
    const before = JSON.stringify(current);
    mergeProfile(current, { interests: ['Tea'], addressAs: 'Sue' }, 3, ids());
    expect(JSON.stringify(current)).toBe(before);
  });
});

describe('workRhythm', () => {
  const day = (minutesWorked: number, breaksTaken: number) => ({
    day: 'Mon',
    minutesWorked,
    breaksTaken,
    longestWorkWithoutBreakMinutes: 0,
  });

  it('says how long the work goes before a break, in five-minute steps', () => {
    expect(workRhythm([day(240, 4), day(180, 3), day(120, 2)])).toBe(
      'Usually works about 60 min before a break',
    );
    expect(workRhythm([day(100, 3), day(100, 3), day(100, 3)])).toBe(
      'Usually works about 35 min before a break',
    );
  });

  it('needs three days with work, and does not count days off', () => {
    expect(workRhythm([day(60, 1), day(60, 1)])).toBeUndefined();
    expect(workRhythm([day(60, 1), day(60, 1), day(0, 0), day(0, 2)])).toBeUndefined();
    expect(workRhythm([day(60, 1), day(60, 1), day(0, 0), day(60, 1)])).toBeDefined();
  });

  it('copes with no breaks at all, and never says less than five minutes', () => {
    expect(workRhythm([day(60, 0), day(60, 0), day(60, 0)])).toBe(
      'Usually works about 180 min before a break',
    );
    expect(workRhythm([day(1, 9), day(1, 9), day(1, 9)])).toBe(
      'Usually works about 5 min before a break',
    );
  });
});

describe('editProfileItem', () => {
  const profile = withLists({
    addressAs: item('Jane'),
    workRhythm: item('Usually works about 50 min before a break', { source: 'activity' }),
    interests: [item('Rust'), item('Birds', { updatedAt: 0 })],
  });

  it('keeps the new text, pins the item and keeps its id and source', () => {
    const result = editProfileItem(profile, 'i-Rust', 'Rust and Zig', 9);
    expect(result).toMatchObject({ ok: true });
    const kept = result.ok ? result.profile.interests[0] : undefined;
    expect(kept).toEqual({
      id: 'i-Rust',
      value: 'Rust and Zig',
      source: 'chat',
      updatedAt: 9,
      pinned: true,
    });
  });

  it('edits a single item too', () => {
    const result = editProfileItem(profile, 'i-Jane', 'Jay', 5);
    expect(result.ok && result.profile.addressAs).toMatchObject({ value: 'Jay', pinned: true });
    const rhythm = editProfileItem(profile, profile.workRhythm?.id as string, 'Works late', 5);
    expect(rhythm.ok && rhythm.profile.workRhythm?.source).toBe('activity');
  });

  it('refuses text the filter refuses, and changes nothing', () => {
    expect(editProfileItem(profile, 'i-Rust', 'Takes medication for depression', 9)).toEqual({
      ok: false,
      reason: 'filtered',
    });
    expect(editProfileItem(profile, 'i-Rust', 'x'.repeat(121), 9)).toEqual({
      ok: false,
      reason: 'filtered',
    });
    expect(profile.interests[0]).toEqual(item('Rust'));
  });

  it('says not-found for an unknown id, with good or refused text', () => {
    expect(editProfileItem(profile, 'nope', 'Rust', 9)).toEqual({ ok: false, reason: 'not-found' });
    expect(editProfileItem(profile, 'nope', 'depression', 9)).toEqual({
      ok: false,
      reason: 'not-found',
    });
  });

  it('refuses an edit whose pinned items would not fit in the profile', () => {
    const long = (n: number) => `${String.fromCharCode(97 + n)}${'x'.repeat(100)}`;
    const pinned = Array.from({ length: 12 }, (_, n) =>
      item(long(n), { pinned: true, id: `p${n}` }),
    );
    const big = withLists({
      interests: pinned.slice(0, 6),
      currentProjects: pinned.slice(6, 12),
      dislikes: [item('Noise', { id: 'noise' })],
    });
    expect(profileBytes(big)).toBeGreaterThan(MAX_PROFILE_BYTES - 200);
    const refused = editProfileItem(big, 'noise', 'y'.repeat(120), 3);
    expect(refused).toEqual({ ok: false, reason: 'too-big' });
  });

  it('lets unpinned items make way for an edit', () => {
    const many = withLists({
      interests: Array.from({ length: 12 }, (_, n) =>
        item(`${n}${'q'.repeat(100)}`, { id: `u${n}` }),
      ),
      currentProjects: Array.from({ length: 3 }, (_, n) =>
        item(`${n}${'w'.repeat(100)}`, { id: `v${n}` }),
      ),
    });
    const result = editProfileItem(many, 'u0', 'z'.repeat(100), 3);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(profileBytes(result.profile)).toBeLessThanOrEqual(MAX_PROFILE_BYTES);
      expect(result.profile.interests.some((it) => it.id === 'u0')).toBe(true);
    }
  });
});

describe('pinProfileItem', () => {
  const profile = withLists({
    addressAs: item('Jane'),
    workRhythm: item('Works early', { source: 'activity' }),
    interests: [item('Rust'), item('Birds', { pinned: true })],
  });

  it('pins and unpins, and an unknown id is not-found', () => {
    const pinned = pinProfileItem(profile, 'i-Rust', true);
    expect(pinned.ok && pinned.profile.interests[0]?.pinned).toBe(true);
    const single = pinProfileItem(profile, 'i-Jane', true);
    expect(single.ok && single.profile.addressAs?.pinned).toBe(true);
    const unpinned = pinProfileItem(profile, 'i-Birds', false);
    expect(unpinned.ok && 'pinned' in (unpinned.profile.interests[1] ?? {})).toBe(false);
    expect(pinProfileItem(profile, 'nope', true)).toEqual({ ok: false, reason: 'not-found' });
  });

  it('refuses a pin that would push the pinned items past the size limit', () => {
    const items = Array.from({ length: 12 }, (_, n) =>
      item(`${n}${'k'.repeat(100)}`, { id: `k${n}` }),
    );
    const stuffed = withLists({
      interests: items.map((it, n) => (n < 6 ? { ...it, pinned: true } : it)),
      currentProjects: items.slice(6).map((it, n) => ({ ...it, id: `c${n}`, pinned: n < 5 })),
    });
    const before = profileBytes(stuffed);
    expect(before).toBeGreaterThan(0);
    const result = pinProfileItem(stuffed, 'c5', true);
    expect(result).toEqual({ ok: false, reason: 'too-big' });
  });

  it('refuses a pin when a list somehow already holds too many pinned items', () => {
    const crowded = withLists({
      interests: Array.from({ length: MAX_PROFILE_ITEMS + 1 }, (_, n) =>
        item(`t${n}`, { id: `t${n}`, pinned: n > 0 }),
      ),
    });
    expect(pinProfileItem(crowded, 't0', true)).toEqual({ ok: false, reason: 'too-many' });
  });

  it('lets an unpin through when what stays pinned fits', () => {
    const crowded = withLists({
      interests: Array.from({ length: MAX_PROFILE_ITEMS + 1 }, (_, n) =>
        item(`t${n}`, { id: `t${n}`, pinned: true }),
      ),
    });
    expect(pinProfileItem(crowded, 't0', false).ok).toBe(true);
  });
});

describe('deleteProfileItem', () => {
  const profile = withLists({
    addressAs: item('Jane'),
    workRhythm: item('Works early', { source: 'activity' }),
    interests: [item('Rust', { pinned: true }), item('Birds')],
    dislikes: [item('Noise')],
  });

  it('removes any item, pinned or not, from any place', () => {
    for (const [id, check] of [
      ['i-Rust', (p: Profile) => p.interests.map((it) => it.id)],
      ['i-Noise', (p: Profile) => p.dislikes.map((it) => it.id)],
      ['i-Jane', (p: Profile) => [p.addressAs?.id]],
      ['i-Works early', (p: Profile) => [p.workRhythm?.id]],
    ] as const) {
      const result = deleteProfileItem(profile, id);
      expect(result.ok && check(result.profile)).not.toContain(id);
    }
  });

  it('keeps everything else, and an unknown id is not-found', () => {
    const result = deleteProfileItem(profile, 'i-Birds');
    expect(result.ok && result.profile.interests.map((it) => it.id)).toEqual(['i-Rust']);
    expect(result.ok && result.profile.addressAs?.id).toBe('i-Jane');
    expect(deleteProfileItem(profile, 'nope')).toEqual({ ok: false, reason: 'not-found' });
  });
});

describe('isNearDuplicate', () => {
  it('matches case, filler words and simple word forms, both ways round', () => {
    expect(isNearDuplicate('Loves ravens', 'Ravens')).toBe(true);
    expect(isNearDuplicate('Ravens', 'Loves ravens')).toBe(true);
    expect(isNearDuplicate('RAVEN', 'ravens')).toBe(true);
    expect(isNearDuplicate('Is learning Rust', 'Learning Rust')).toBe(true);
    expect(isNearDuplicate('Birds', 'Bird')).toBe(true);
    expect(isNearDuplicate('Hobbies', 'Hobby')).toBe(true);
    expect(isNearDuplicate('Classes', 'Class')).toBe(false);
    expect(isNearDuplicate('Class', 'Class')).toBe(true);
    expect(isNearDuplicate('Pixel-art games', 'Games, pixel art')).toBe(true);
  });

  it('matches Turkish forms', () => {
    expect(isNearDuplicate('Kuşları seviyor', 'Kuşlar')).toBe(true);
    expect(isNearDuplicate('Kuşlar', 'Kuşları seviyorum')).toBe(true);
    expect(isNearDuplicate('KİTAPLAR', 'kitap')).toBe(true);
    expect(isNearDuplicate('Çok seviyor', 'Kuşlar')).toBe(false);
  });

  it('does not match what says more, or something else', () => {
    expect(isNearDuplicate('Rust game engine', 'Rust')).toBe(false);
    expect(isNearDuplicate('Rust', 'Rust game engine')).toBe(true);
    expect(isNearDuplicate('Ravens', 'Crows')).toBe(false);
    expect(isNearDuplicate('Likes it', 'Ravens')).toBe(false);
    expect(isNearDuplicate('Ra', 'Ravens')).toBe(false);
  });
});

describe('the profile filter, letters and generic words', () => {
  it('refuses a value with no letters at all', () => {
    expect(cleanProfileValue('12345')).toBeUndefined();
    expect(cleanProfileValue('!!! ???')).toBeUndefined();
    expect(cleanProfileValue('Studies 3D art')).toBe('Studies 3D art');
  });
});

describe('mergeProfile, near duplicates and generic words', () => {
  const merge = (current: Profile, update: Parameters<typeof mergeProfile>[1], now = 9) =>
    mergeProfile(current, update, now, ids());

  it('does not add "Loves ravens" when "Ravens" exists, and updates its time', () => {
    const current = withLists({ interests: [item('Ravens', { updatedAt: 1 })] });
    const merged = merge(current, { interests: ['Loves ravens'] });
    expect(merged.interests).toEqual([item('Ravens', { updatedAt: 9 })]);
  });

  it('does not add "Ravens" when "Loves ravens" exists', () => {
    const current = withLists({ interests: [item('Loves ravens', { updatedAt: 1 })] });
    const merged = merge(current, { interests: ['Ravens'] });
    expect(merged.interests.map((it) => it.value)).toEqual(['Loves ravens']);
    expect(merged.interests[0]?.updatedAt).toBe(9);
  });

  it('drops a near duplicate inside one proposal too', () => {
    const merged = merge(emptyProfile(), { interests: ['Ravens', 'Loves ravens', 'Rust'] });
    expect(merged.interests.map((it) => it.value)).toEqual(['Ravens', 'Rust']);
  });

  it('does not add a value that says more than a saved one, and keeps the saved id', () => {
    const current = withLists({ interests: [item('Pixel-art app', { id: 'keep', updatedAt: 1 })] });
    const merged = merge(current, { interests: ['Building a pixel-art app'] });
    expect(merged.interests).toEqual([item('Pixel-art app', { id: 'keep', updatedAt: 9 })]);
  });

  it('does not add "Pixel-art app" next to a saved "Building a pixel-art app"', () => {
    const current = withLists({
      interests: [item('Building a pixel-art app', { id: 'keep', updatedAt: 1 })],
    });
    const merged = merge(current, { interests: ['Pixel-art app'] });
    expect(merged.interests).toEqual([
      item('Building a pixel-art app', { id: 'keep', updatedAt: 9 }),
    ]);
  });

  it('adds a value that only overlaps partly with one in the same list', () => {
    const current = withLists({ interests: [item('Rust game engine')] });
    expect(merge(current, { interests: ['Rust web server'] }).interests).toHaveLength(2);
  });

  it('leaves a pinned item as it is when a wider value is proposed', () => {
    const pinned = item('Pixel-art app', { pinned: true, updatedAt: 1 });
    const merged = merge(withLists({ interests: [pinned] }), {
      interests: ['Building a pixel-art app'],
    });
    expect(merged.interests).toEqual([pinned]);
  });

  it('covers Turkish word forms', () => {
    const current = withLists({ interests: [item('Kuşlar', { updatedAt: 1 })] });
    const merged = merge(current, { interests: ['Kuşları seviyor'] });
    expect(merged.interests).toEqual([item('Kuşlar', { updatedAt: 9 })]);
  });

  it('leaves a pinned item untouched, and adds nothing for a near duplicate of it', () => {
    const pinned = item('Ravens', { pinned: true, updatedAt: 1 });
    const merged = merge(withLists({ interests: [pinned] }), { interests: ['Loves ravens'] });
    expect(merged.interests).toEqual([pinned]);
  });

  it('refuses a value that is already an item of another list, and changes nothing', () => {
    const current = withLists({ interests: [item('Tears', { id: 'keep', updatedAt: 1 })] });
    const merged = merge(current, { currentProjects: ['Tears'], dislikes: ['Tears'] });
    expect(merged.currentProjects).toEqual([]);
    expect(merged.dislikes).toEqual([]);
    expect(merged.interests).toEqual([item('Tears', { id: 'keep', updatedAt: 1 })]);
  });

  it('refuses it across lists in other word forms too', () => {
    const current = withLists({ interests: [item('Ravens')] });
    expect(merge(current, { dislikes: ['Loves raven'] }).dislikes).toEqual([]);
    const turkish = withLists({ interests: [item('Kuşlar')] });
    expect(merge(turkish, { dislikes: ['Kuşları seviyor'] }).dislikes).toEqual([]);
  });

  it('keeps a value proposed for two lists in one update only in the first list', () => {
    const merged = merge(emptyProfile(), {
      currentProjects: ['Tears'],
      interests: ['Tears'],
      dislikes: ['Tears'],
    });
    expect(merged.interests.map((it) => it.value)).toEqual(['Tears']);
    expect(merged.currentProjects).toEqual([]);
    expect(merged.dislikes).toEqual([]);
  });

  it('refuses a value that is the same as a pinned item of another list, and leaves the pin', () => {
    const pinned = item('Tears', { pinned: true, updatedAt: 1 });
    const merged = merge(withLists({ interests: [pinned] }), { currentProjects: ['Tears'] });
    expect(merged.interests).toEqual([pinned]);
    expect(merged.currentProjects).toEqual([]);
  });

  it('saves a value that only overlaps partly with an item of another list', () => {
    const current = withLists({ interests: [item('Pixel-art app')] });
    const merged = merge(current, { currentProjects: ['Building a pixel-art app'] });
    expect(merged.currentProjects.map((it) => it.value)).toEqual(['Building a pixel-art app']);
    expect(merged.interests).toHaveLength(1);
    const reverse = withLists({ currentProjects: [item('Building a pixel-art app')] });
    expect(merge(reverse, { interests: ['Pixel-art app'] }).interests).toHaveLength(1);
  });

  it('does not let a refused value replace anything, nor touch the name', () => {
    const current = withLists({
      addressAs: item('Tears', { updatedAt: 1 }),
      interests: [item('Tears', { updatedAt: 1 })],
    });
    const merged = merge(current, { currentProjects: ['Tears'] });
    expect(merged).toEqual(current);
  });

  it("does not count the user's own edits in the Tower as proposals", () => {
    const current = withLists({
      interests: [item('Tears')],
      currentProjects: [item('Pixel-art app', { id: 'p' })],
    });
    const result = editProfileItem(current, 'p', 'Tears', 5);
    expect(result.ok && result.profile.currentProjects[0]?.value).toBe('Tears');
  });

  it('rejects a generic one-word value, but keeps a specific phrase', () => {
    const merged = merge(emptyProfile(), {
      currentProjects: ['Building', 'Building a pixel-art app', 'Stuff', 'Coding.'],
    });
    expect(merged.currentProjects.map((it) => it.value)).toEqual(['Building a pixel-art app']);
  });

  it('rejects generic Turkish words', () => {
    const merged = merge(emptyProfile(), {
      currentProjects: ['Çalışıyor', 'Şeyler', 'Kodlama', 'Pixel-art oyunu'],
    });
    expect(merged.currentProjects.map((it) => it.value)).toEqual(['Pixel-art oyunu']);
  });

  it('rejects a value with no letters', () => {
    expect(merge(emptyProfile(), { interests: ['12345', '???'] }).interests).toEqual([]);
  });

  it('lets the user keep a generic word they typed themselves', () => {
    expect(
      editProfileItem(withLists({ interests: [item('Rust')] }), 'i-Rust', 'Coding', 5).ok,
    ).toBe(true);
  });

  it('keeps the work rhythm from activity as it is', () => {
    const merged = mergeProfile(
      emptyProfile(),
      { workRhythm: 'Usually works about 50 min before a break' },
      9,
      ids(),
      'activity',
    );
    expect(merged.workRhythm?.source).toBe('activity');
  });
});

describe('mergeProfile, placeholders', () => {
  const merge = (current: Profile, update: Parameters<typeof mergeProfile>[1]) =>
    mergeProfile(current, update, 9, ids());
  const PLACEHOLDERS = [
    'None',
    'none.',
    ' NULL ',
    'N/A',
    'n.a.',
    'na',
    'Unknown',
    'Nothing',
    'empty',
    'Not mentioned',
    'not specified',
    'No',
    '-',
    '?',
    '"None"',
    'yok',
    'Yok.',
    'Bilinmiyor',
    'belirtilmedi',
    'Hiçbiri',
    'User',
    'the user',
    'The User.',
    'Kullanıcı',
  ];

  it('refuses every placeholder for addressAs and for every list', () => {
    for (const value of PLACEHOLDERS) {
      const merged = merge(emptyProfile(), {
        addressAs: value,
        interests: [value],
        currentProjects: [value],
        dislikes: [value],
      });
      expect(merged, value).toEqual(emptyProfile());
    }
  });

  it('keeps the existing name when the proposal is a placeholder', () => {
    const current = withLists({ addressAs: item('Jane', { updatedAt: 1 }) });
    for (const value of PLACEHOLDERS) {
      expect(merge(current, { addressAs: value }).addressAs, value).toEqual(
        item('Jane', { updatedAt: 1 }),
      );
    }
  });

  it('never lets "User" replace the name Jane', () => {
    const current = withLists({ addressAs: item('Jane', { updatedAt: 1 }) });
    const merged = merge(current, { addressAs: 'User' });
    expect(merged.addressAs).toEqual(item('Jane', { updatedAt: 1 }));
  });

  it('keeps the other items of the same proposal', () => {
    const merged = merge(emptyProfile(), { interests: ['None', 'Ravens', 'N/A'] });
    expect(merged.interests.map((it) => it.value)).toEqual(['Ravens']);
  });

  it('still takes real values that contain these words', () => {
    const merged = merge(emptyProfile(), {
      addressAs: 'Nonesuch',
      interests: [
        'Nonesuch Studio',
        'No-code tools',
        'Nothing Phone',
        'Unknown Pleasures',
        'Not much sleep',
        'User research',
      ],
      currentProjects: ['Yokohama trip', 'Null pointer talks'],
    });
    expect(merged.addressAs?.value).toBe('Nonesuch');
    expect(merged.interests.map((it) => it.value)).toEqual([
      'Nonesuch Studio',
      'No-code tools',
      'Nothing Phone',
      'Unknown Pleasures',
      'Not much sleep',
      'User research',
    ]);
    expect(merged.currentProjects).toHaveLength(2);
  });

  it('lets the user type a placeholder word themselves', () => {
    expect(editProfileItem(withLists({ interests: [item('Rust')] }), 'i-Rust', 'None', 5).ok).toBe(
      true,
    );
  });
});
