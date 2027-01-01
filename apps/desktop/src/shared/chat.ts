import { AI_PROBLEM_TEXTS, type AiProblem } from './ai.ts';

/** One turn of the chat, as the Tower shows it. */
export interface ChatEntry {
  from: 'user' | 'mocha';
  text: string;
  /** Mocha's remark that waits for the user's answer (#376). */
  remark?: true;
}

/** The chat as the Tower opens it. */
export interface ChatView {
  /** Whether Mocha may chat: AI on and "Chat with Mocha" switched on. */
  available: boolean;
  /** The conversation going on. */
  entries: ChatEntry[];
  /** What Mocha has remembered since the chat was last opened (ADR-0013). */
  learned: string[];
}

/**
 * Why a chat answer did not come. 'stopped' is not a failure: the user cut
 * the answer short, so there is nothing to explain and nothing was kept.
 */
export type ChatProblem = AiProblem | 'off' | 'stopped';
export type ChatReply = { ok: true; text: string } | { ok: false; problem: ChatProblem };

export const CHAT_PROBLEM_TEXTS: Readonly<Record<ChatProblem, string>> = {
  ...AI_PROBLEM_TEXTS,
  off: 'To talk with Mocha, turn on “Chat with Mocha” in Settings, under AI.',
  stopped: 'Stopped.',
};

/** A conversation as the Tower lists it among the past chats (ADR-0013). */
export interface PastChat {
  id: number;
  startedAt: number;
  /** When the user ended it on purpose; null if it simply went quiet. */
  endedAt: number | null;
  /** The chat going on now: it cannot be deleted from the list. */
  open: boolean;
  summary: string | null;
  /** Turns still stored; 0 once retention has pruned them. */
  turns: number;
  /** The first thing the user said, only for a chat with no summary yet. */
  opening: string | null;
}

/** What deleting a past chat did. */
export type DeleteChatResult = 'deleted' | 'open' | 'missing';

/** A memory as the Tower lists it. */
export interface MemoryView {
  id: number;
  text: string;
  pinned: boolean;
}

/** The longest message the Tower sends, as core caps it. */
export const MAX_CHAT_MESSAGE = 2_000;

/** The weekly insight as the Tower shows it (ADR-0013). */
export interface InsightView {
  /** Whether Mocha may write one: AI on and "A weekly insight" switched on. */
  available: boolean;
  /** The latest insight and when it was written, if there is one. */
  insight?: { text: string; writtenAt: number };
}

/** Why there is no new insight: the AI's problems, or a week without work. */
export type InsightProblem = AiProblem | 'off' | 'quiet';
export type InsightReply = { ok: true; view: InsightView } | { ok: false; problem: InsightProblem };

export const INSIGHT_PROBLEM_TEXTS: Readonly<Record<InsightProblem, string>> = {
  ...AI_PROBLEM_TEXTS,
  off: 'To hear about your week, turn on “A weekly insight” in Settings, under AI.',
  quiet: 'Mocha saw no work in the last seven days, so there is nothing to tell yet.',
};

/** When an insight was written, as the Tower says it. */
export function insightDate(writtenAt: number): string {
  const day = new Date(writtenAt).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  return `Written on ${day}, about the seven days before.`;
}

/** What Mocha says in its bubble once it has written a new insight. */
export const INSIGHT_NEWS = 'I noticed something about your week. It’s in the Tower.';
