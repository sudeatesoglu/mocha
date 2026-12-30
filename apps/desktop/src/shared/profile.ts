import type { ProfileEditProblem } from '@mocha/core';

/** The five things the profile holds. */
export type ProfileField =
  | 'addressAs'
  | 'interests'
  | 'currentProjects'
  | 'dislikes'
  | 'workRhythm';

/** One item of the profile as the Tower sees it. */
export interface ProfileItemView {
  /** Stable; every change names the item by it. */
  id: string;
  value: string;
  source: 'chat' | 'activity';
  pinned: boolean;
}

/** What Mocha knows about the user (ADR-0016), for the Tower's Profile view. */
export interface ProfileView {
  addressAs?: ProfileItemView;
  interests: ProfileItemView[];
  currentProjects: ProfileItemView[];
  dislikes: ProfileItemView[];
  workRhythm?: ProfileItemView;
  /** Whether Mocha builds the profile now: false when the chat is off. */
  building: boolean;
}

/** The answer to a change: the profile as it is now, or why nothing changed. */
export type ProfileReply =
  | { ok: true; view: ProfileView }
  | { ok: false; reason: ProfileEditProblem };
