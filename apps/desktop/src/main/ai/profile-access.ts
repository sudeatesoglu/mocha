import {
  deleteProfileItem,
  editProfileItem,
  type Profile,
  type ProfileEditResult,
  type ProfileItem,
  pinProfileItem,
} from '@mocha/core';
import type { ProfileItemView, ProfileReply, ProfileView } from '../../shared/profile.ts';
import type { ProfileRepository } from '../db/profile-repository.ts';

export interface ProfileAccessDeps {
  /** Undefined when the database did not open: the view is then empty and nothing can change. */
  profile: ProfileRepository | undefined;
  /** Whether Mocha builds the profile now (the chat is on). */
  building: () => boolean;
  now: () => number;
}

const allItems = (profile: Profile): ProfileItem[] => [
  ...(profile.addressAs ? [profile.addressAs] : []),
  ...(profile.workRhythm ? [profile.workRhythm] : []),
  ...profile.interests,
  ...profile.currentProjects,
  ...profile.dislikes,
];

const itemView = ({ id, value, source, pinned }: ProfileItem): ProfileItemView => ({
  id,
  value,
  source,
  pinned: pinned === true,
});

/**
 * What the Tower's Profile view may do (ADR-0016). The rules (the filter,
 * the caps, pinning on edit) are @mocha/core's; this reads the profile,
 * applies one change and saves it, so a refused change saves nothing.
 */
export function createProfileAccess(deps: ProfileAccessDeps) {
  const view = (profile: Profile): ProfileView => ({
    ...(profile.addressAs && { addressAs: itemView(profile.addressAs) }),
    interests: profile.interests.map(itemView),
    currentProjects: profile.currentProjects.map(itemView),
    dislikes: profile.dislikes.map(itemView),
    ...(profile.workRhythm && { workRhythm: itemView(profile.workRhythm) }),
    building: deps.building(),
  });
  const current = () => deps.profile?.get() ?? { interests: [], currentProjects: [], dislikes: [] };
  const change = (apply: (profile: Profile) => ProfileEditResult): ProfileReply => {
    const repository = deps.profile;
    if (!repository) return { ok: false, reason: 'not-found' };
    const result = apply(repository.get());
    if (!result.ok) return result;
    repository.save(result.profile, deps.now());
    return { ok: true, view: view(repository.get()) };
  };

  return {
    view: () => view(current()),
    edit: (id: string, value: string) =>
      change((profile) => editProfileItem(profile, id, value, deps.now())),
    pin: (id: string, pinned: boolean) => change((profile) => pinProfileItem(profile, id, pinned)),
    remove(id: string): ProfileReply {
      const repository = deps.profile;
      const item = repository && allItems(repository.get()).find((found) => found.id === id);
      const reply = change((profile) => deleteProfileItem(profile, id));
      // A deletion sticks: the value is not added back when a later summary proposes it.
      if (reply.ok && repository && item) repository.rememberForgotten(item.value, deps.now());
      return reply;
    },
    clear(): ProfileView {
      deps.profile?.clear();
      return view(current());
    },
  };
}
