import type { ProfileEditProblem } from '@mocha/core';
import type {
  ProfileField,
  ProfileItemView,
  ProfileReply,
  ProfileView,
} from '../shared/profile.ts';

/**
 * What the Tower's Profile view shows (ADR-0016), as plain data and text, so
 * the page only draws it. Everything here is drawn with textContent.
 */

/** Said whatever the model: Mocha cannot tell what the user may switch to later. */
export const PROFILE_NOTE =
  'With Claude as the model, your profile is sent with your chat messages. With a local model it stays on this Mac.';

/** Shown instead of "Nothing yet" while the chat is off, and nothing is being built. */
export const PROFILE_OFF_TEXT =
  'Profile building is off. Turn on Chat with Mocha in Settings to let Mocha learn from your chats.';

const PROFILE_OFF_TEXT_WITH_ITEMS =
  'Profile building is off, so nothing new is added. You can still change or delete what is here.';

export const PROFILE_EMPTY_TEXT = 'Nothing yet. Mocha builds this from your chats.';

/**
 * After a delete: the profile and the memories are separate stores, so a
 * memory about the same thing may stay and Mocha may still mention it. The
 * text, and the link that opens What Mocha remembers.
 */
export const DELETED_NOTE_TEXT = 'Mocha may still have this in its memories.';
export const DELETED_NOTE_LINK = 'See What Mocha remembers.';

/** Whether the note shows: only after a delete that went through, not one that was refused. */
export const showsDeletedNote = (reply: ProfileReply): boolean => reply.ok;

const TITLES: Readonly<Record<ProfileField, string>> = {
  addressAs: 'Call you',
  interests: 'Interests',
  currentProjects: 'Working on',
  dislikes: 'Dislikes',
  workRhythm: 'How you work',
};

export interface ProfileGroup {
  field: ProfileField;
  title: string;
  items: ProfileItemView[];
}

/** The groups that hold something, in a fixed order. */
export function profileGroups(view: ProfileView): ProfileGroup[] {
  const groups: [ProfileField, ProfileItemView[]][] = [
    ['addressAs', view.addressAs ? [view.addressAs] : []],
    ['interests', view.interests],
    ['currentProjects', view.currentProjects],
    ['dislikes', view.dislikes],
    ['workRhythm', view.workRhythm ? [view.workRhythm] : []],
  ];
  return groups
    .filter(([, items]) => items.length > 0)
    .map(([field, items]) => ({ field, title: TITLES[field], items }));
}

/** The line under an item: where it came from, and that it stays. */
export function itemNote(item: Pick<ProfileItemView, 'source' | 'pinned'>): string {
  const from = item.source === 'activity' ? 'From your activity' : 'From your chats';
  return item.pinned ? `${from} · pinned` : from;
}

/** The text above the groups: the empty state, or off, or nothing. */
export function profileLine(view: ProfileView): string {
  if (profileGroups(view).length > 0) return view.building ? '' : PROFILE_OFF_TEXT_WITH_ITEMS;
  return view.building ? PROFILE_EMPTY_TEXT : PROFILE_OFF_TEXT;
}

const PROBLEMS: Readonly<Record<ProfileEditProblem, string>> = {
  'not-found': 'That item is gone. The list was refreshed.',
  filtered: 'Mocha can’t keep that one.',
  'too-many': 'Unpin something first: Mocha can keep only 12 pinned items in a list.',
  'too-big': 'Your pinned items are as big as Mocha can keep. Unpin or shorten one first.',
};

export const profileProblemText = (reason: ProfileEditProblem): string => PROBLEMS[reason];
