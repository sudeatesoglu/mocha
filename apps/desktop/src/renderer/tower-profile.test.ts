import { describe, expect, it } from 'vitest';
import type { ProfileItemView, ProfileView } from '../shared/profile.ts';
import {
  DELETED_NOTE_LINK,
  DELETED_NOTE_TEXT,
  itemNote,
  PROFILE_EMPTY_TEXT,
  PROFILE_NOTE,
  PROFILE_OFF_TEXT,
  profileGroups,
  profileLine,
  profileProblemText,
  showsDeletedNote,
} from './tower-profile.ts';

const item = (
  id: string,
  value: string,
  extra: Partial<ProfileItemView> = {},
): ProfileItemView => ({
  id,
  value,
  source: 'chat',
  pinned: false,
  ...extra,
});
const view = (extra: Partial<ProfileView> = {}): ProfileView => ({
  interests: [],
  currentProjects: [],
  dislikes: [],
  building: true,
  ...extra,
});

describe('profileGroups', () => {
  it('lists the groups that hold something, in a fixed order', () => {
    const groups = profileGroups(
      view({
        workRhythm: item('w', 'Works early', { source: 'activity' }),
        dislikes: [item('d', 'Noise')],
        interests: [item('i', 'Ravens'), item('j', 'Rust')],
        addressAs: item('a', 'Jane'),
      }),
    );
    expect(groups.map((group) => [group.field, group.title, group.items.length])).toEqual([
      ['addressAs', 'Call you', 1],
      ['interests', 'Interests', 2],
      ['dislikes', 'Dislikes', 1],
      ['workRhythm', 'How you work', 1],
    ]);
  });

  it('has no group for an empty profile', () => {
    expect(profileGroups(view())).toEqual([]);
  });

  it('has a group for the projects', () => {
    expect(profileGroups(view({ currentProjects: [item('p', 'A game')] }))[0]?.title).toBe(
      'Working on',
    );
  });
});

describe('itemNote', () => {
  it('says where an item came from, and that it is pinned', () => {
    expect(itemNote({ source: 'chat', pinned: false })).toBe('From your chats');
    expect(itemNote({ source: 'activity', pinned: false })).toBe('From your activity');
    expect(itemNote({ source: 'chat', pinned: true })).toBe('From your chats · pinned');
  });
});

describe('profileLine', () => {
  it('says nothing yet when the chat is on and there is nothing', () => {
    expect(profileLine(view())).toBe(PROFILE_EMPTY_TEXT);
  });

  it('says building is off when the chat is off, with or without items', () => {
    expect(profileLine(view({ building: false }))).toBe(PROFILE_OFF_TEXT);
    const kept = profileLine(view({ building: false, interests: [item('i', 'Ravens')] }));
    expect(kept).toMatch(/^Profile building is off/);
    expect(kept).toContain('change or delete');
  });

  it('says nothing when the chat is on and there are items', () => {
    expect(profileLine(view({ interests: [item('i', 'Ravens')] }))).toBe('');
  });
});

describe('texts', () => {
  it('names where the profile goes with Claude and with a local model', () => {
    expect(PROFILE_NOTE).toBe(
      'With Claude as the model, your profile is sent with your chat messages. With a local model it stays on this Mac.',
    );
  });

  it('has a line for every problem', () => {
    for (const reason of ['not-found', 'filtered', 'too-many', 'too-big'] as const) {
      expect(profileProblemText(reason).length).toBeGreaterThan(10);
    }
    expect(profileProblemText('too-many')).toContain('12');
  });
});

describe('the note after a delete', () => {
  it('says the memories are separate, and names the view to open', () => {
    expect(`${DELETED_NOTE_TEXT} ${DELETED_NOTE_LINK}`).toBe(
      'Mocha may still have this in its memories. See What Mocha remembers.',
    );
  });

  it('shows after a delete that went through, not after a refused one', () => {
    expect(showsDeletedNote({ ok: true, view: view() })).toBe(true);
    expect(showsDeletedNote({ ok: false, reason: 'not-found' })).toBe(false);
  });

  it('is plain text, so nothing in it can be read as HTML', () => {
    expect(DELETED_NOTE_TEXT + DELETED_NOTE_LINK).not.toMatch(/[<>&]/);
  });
});
