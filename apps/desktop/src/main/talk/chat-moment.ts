import { type BreakState, doingOf, type Present } from '@mocha/core';
import type { AiSettings } from '../ai/ai-settings.ts';
import type { createSaidLately, SaidLine } from './said-lately.ts';

/** Whether the chat may see browsing: a model, the chat and its browsing switch, all on. */
export const chatSeesBrowsing = ({ provider, features }: AiSettings) =>
  provider !== 'off' && features.chat && features.chatBrowsing;

/**
 * What the chat may know of Mocha right now, and when a changed setting
 * makes Mocha forget what it said. Its remarks are about what the user
 * browses, so they follow the rules of the browsing itself (ADR-0013).
 */
export function createChatMoment(deps: {
  ai: () => AiSettings;
  said: ReturnType<typeof createSaidLately>;
  phase: () => BreakState['phase'];
  tired: () => boolean;
}) {
  return {
    moment(): Pick<Present, 'doing' | 'tired' | 'saidLately'> {
      return {
        doing: doingOf(deps.phase()),
        tired: deps.tired(),
        ...(chatSeesBrowsing(deps.ai()) && { saidLately: deps.said.list() }),
      };
    },
    /**
     * Whether the user may answer a line of Mocha's, the newest unless one is
     * named: only while the chat may see browsing.
     */
    canAnswer: (line?: SaidLine): boolean =>
      chatSeesBrowsing(deps.ai()) && deps.said.canAnswer(line),
    /** Takes that line into the chat, under the same rule. */
    chooseRemark: (line?: SaidLine): boolean =>
      chatSeesBrowsing(deps.ai()) && deps.said.choose(line),
    /**
     * Forgets when the chat starts or stops seeing browsing: what was said
     * before the user allowed it is not shared either.
     */
    aiChanged(before: AiSettings, after: AiSettings): void {
      if (chatSeesBrowsing(before) !== chatSeesBrowsing(after)) deps.said.clear();
    },
    /** A browser detail switched off may be in a remark already made. */
    capabilityChanged(enabled: boolean): void {
      if (!enabled) deps.said.clear();
    },
  };
}

/**
 * Forgets the browsing when the user is away: the computer sleeps or
 * locks, or Mocha is paused. Returns what undoes the power listeners.
 */
export function forgetWhenAway(deps: {
  power: {
    on(event: 'suspend' | 'lock-screen', listener: () => void): unknown;
    off(event: 'suspend' | 'lock-screen', listener: () => void): unknown;
  };
  pause: { onChange(listener: (paused: boolean) => void): unknown };
  /** What else sleeping or locking means; a pause does its own. */
  markAway: () => void;
  forget: () => void;
}): () => void {
  const away = () => {
    deps.markAway();
    deps.forget();
  };
  deps.power.on('suspend', away);
  deps.power.on('lock-screen', away);
  deps.pause.onChange((paused) => {
    if (paused) deps.forget();
  });
  return () => {
    deps.power.off('suspend', away);
    deps.power.off('lock-screen', away);
  };
}
