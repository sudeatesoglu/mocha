import { randomUUID } from 'node:crypto';
import {
  allowedContext,
  type BrowserCapabilities,
  type ChatTurn,
  chatPrompt,
  cleanAnswer,
  type DayNumbers,
  dropForgotten,
  MAX_MESSAGE_CHARS,
  MESSAGE_RETENTION_DAYS,
  type MochaFeelings,
  memoryQuery,
  mergeProfile,
  type Present,
  type Profile,
  parseSummary,
  parseSummaryProfile,
  type RecentPage,
  type SiteKind,
  summaryPrompt,
  untrusted,
  workRhythm,
} from '@mocha/core';
import type { AiProblem } from '../../shared/ai.ts';
import type { ChatEntry, PastChat } from '../../shared/chat.ts';
import type {
  DeleteChatResult,
  MemoryRepository,
  PastConversation,
} from '../db/memory-repository.ts';
import type { ProfileRepository } from '../db/profile-repository.ts';
import type { AiProvider } from './ai-provider.ts';

/** A turn of the chat going on; `remark` marks Mocha's line that waits for an answer. */
type ShownTurn = ChatTurn & { remark?: true };

/** A turn as it crosses to the Tower. */
export function toChatEntry({ role, content, remark }: ShownTurn): ChatEntry {
  return { from: role === 'user' ? 'user' : 'mocha', text: content, ...(remark && { remark }) };
}

/** A past chat as it crosses to the Tower: `null` for what is missing. */
export function toPastChat(chat: PastConversation): PastChat {
  return {
    id: chat.id,
    startedAt: chat.startedAt,
    endedAt: chat.endedAt ?? null,
    open: chat.open,
    summary: chat.summary ?? null,
    turns: chat.turns,
    opening: chat.opening ?? null,
  };
}

/** Why Mocha cannot chat right now: the chat is off, or the model failed. */
type ModelProblem = AiProblem | 'off';
/** Or the user stopped the answer, which is not a failure and keeps nothing. */
export type ChatProblem = ModelProblem | 'stopped';
export type ChatReply = { ok: true; text: string } | { ok: false; problem: ChatProblem };

/** A chat prompt's size: enough for memories, summaries and the talk so far. */
export const CHAT_BUDGET_TOKENS = 3_000;
export const CHAT_ANSWER_TOKENS = 400;
/** How much of an ended chat is summed up, in characters: its newest turns. */
export const SUMMARY_BUDGET_CHARS = 10_000;
export const MAX_CHAT_ANSWER_CHARS = 1_200;
/** How many past chats the Tower lists. */
export const PAST_CHATS = 50;
/** Memories and summaries that may go into one prompt, most relevant first. */
const RECALLED = 8;
const SUMMARIES = 3;
/** Turns of the conversation going on that may go into a prompt. */
const HISTORY = 20;

/**
 * The chat without the remarks the user answered: every other line of Mocha's
 * answers a message, so a remark is one that follows none. It may name the
 * page the user was on, and a summary and what Mocha remembers never do.
 */
function withoutRemarks(turns: readonly ChatTurn[]): ChatTurn[] {
  return turns.filter((turn, index) => turn.role === 'user' || turns[index - 1]?.role === 'user');
}

/**
 * The newest turns that fit the summary's budget, oldest first. A long chat
 * would not fit a local model's context, and Ollama would cut it silently.
 */
function newestTurns(turns: readonly ChatTurn[]): ChatTurn[] {
  let room = SUMMARY_BUDGET_CHARS;
  let from = turns.length;
  for (const turn of [...turns].reverse()) {
    room -= JSON.stringify(turn).length;
    if (room < 0) break;
    from--;
  }
  return turns.slice(from);
}

export interface ChatDeps {
  memory: MemoryRepository;
  /** What Mocha learned about the user; only read or written while the chat is on. */
  profile: ProfileRepository;
  /** Makes the id of a new profile item; random unless a test says otherwise. */
  newId?(): string;
  /** Whether the user lets Mocha chat (AI on, chat switched on). */
  enabled(): boolean;
  /** The model to ask, why there is none, or undefined while AI is off. */
  provider(): AiProvider | AiProblem | undefined;
  /**
   * What Mocha may know besides the chat (ADR-0013): today's numbers, the
   * past week's numbers and the last half hour of browsing only when the
   * user allows each. `moment` is what Mocha is doing and, with browsing
   * allowed, what it said lately.
   */
  context(): {
    today?: DayNumbers;
    week?: readonly DayNumbers[];
    feelings?: MochaFeelings;
    browsing?: RecentPage[];
    moment?: Pick<Present, 'doing' | 'tired' | 'saidLately'>;
  };
  now(): number;
  /** Called when an answer starts being written, and when it is done. */
  onAnswering?(): void;
  /** Mocha's remark the user chose to answer (#376), if one is pending. */
  remark?: {
    pending(): string | undefined;
    answered(line: string): void;
    drop(): void;
  };
}

/**
 * Mocha's chat (ADR-0013): each message is answered with the conversation
 * so far, the memories that matter and the latest summaries, within a
 * budget. Both sides are kept only once the answer came, with the remark the
 * user answered before them; ended
 * conversations are summed up later, and what Mocha learns is remembered.
 */
export function createChatService(deps: ChatDeps) {
  const model = (): AiProvider | ModelProblem => {
    if (!deps.enabled()) return 'off';
    return deps.provider() ?? 'off';
  };

  const newId = deps.newId ?? randomUUID;
  /** The profile with how the user works, from the week's numbers, when the chat may see them. */
  const withRhythm = (profile: Profile, week: readonly DayNumbers[] | undefined, now: number) => {
    // A rhythm the user deleted stays deleted, until the profile is cleared.
    const rhythm = week && !deps.profile.rhythmForgotten() && workRhythm(week);
    return rhythm ? mergeProfile(profile, { workRhythm: rhythm }, now, newId, 'activity') : profile;
  };

  /** The answer being written, if any, so the user can stop it. */
  let inFlight: AbortController | undefined;

  return {
    /** Whether an answer is being written. */
    answering: (): boolean => inFlight !== undefined,

    /** Stops the answer being written; true if there was one. */
    stop(): boolean {
      if (!inFlight) return false;
      inFlight.abort();
      return true;
    },

    /**
     * Starts a fresh chat: the one going on is kept and summed up soon, and
     * the next message begins a new one. An answer still being written is
     * stopped first, so it is kept in neither. False when there was no chat.
     */
    newChat(): boolean {
      inFlight?.abort();
      deps.remark?.drop();
      return deps.memory.endConversation(deps.now());
    },

    /** The newest conversations, past and present, for the Tower's list. */
    pastChats(): PastConversation[] {
      return deps.memory.pastConversations(deps.now(), PAST_CHATS);
    },

    /**
     * Deletes a past chat. Its memories stay; the chat going on is refused.
     * An answer still being written belongs to the open chat, so it is safe.
     */
    deleteChat(id: number): DeleteChatResult {
      return deps.memory.deleteConversation(id, deps.now());
    },

    /** The conversation going on, oldest first, and then a remark waiting for an answer. */
    history(): ShownTurn[] {
      const conversation = deps.memory.currentConversation(deps.now());
      const turns = conversation === undefined ? [] : deps.memory.turns(conversation, 50);
      const line = deps.remark?.pending();
      return line === undefined
        ? turns
        : [...turns, { role: 'assistant', content: line, remark: true }];
    },

    async send(message: string, onText?: (piece: string) => void): Promise<ChatReply> {
      const text = untrusted(message, MAX_MESSAGE_CHARS);
      if (!text) return { ok: false, problem: 'unavailable' };
      const provider = model();
      if (typeof provider === 'string') return { ok: false, problem: provider };
      const now = deps.now();
      const conversation = deps.memory.currentConversation(now);
      const { moment, ...context } = deps.context();
      // Cleaned once, so what is sent and what is saved are the same words.
      const remark = deps.remark?.pending();
      const line = untrusted(remark ?? '', MAX_MESSAGE_CHARS) || undefined;
      const turns = conversation === undefined ? [] : deps.memory.turns(conversation, HISTORY);
      const prompt = chatPrompt({
        message: text,
        history: line === undefined ? turns : [...turns, { role: 'assistant', content: line }],
        ...context,
        present: {
          ...moment,
          at: now,
          ...(conversation === undefined && { lastChatAt: deps.memory.lastChatAt() }),
        },
        profile: withRhythm(deps.profile.get(), context.week, now),
        memories: deps.memory.recall(memoryQuery(text), RECALLED, now),
        summaries: deps.memory.summaries(SUMMARIES),
        budgetTokens: CHAT_BUDGET_TOKENS,
        maxTokens: CHAT_ANSWER_TOKENS,
      });
      // The provider adds its own timeout to this signal.
      const stopper = new AbortController();
      inFlight = stopper;
      deps.onAnswering?.();
      let result: Awaited<ReturnType<AiProvider['answer']>>;
      try {
        result = await provider.answer(prompt, {
          signal: stopper.signal,
          ...(onText && { onText }),
        });
      } finally {
        inFlight = undefined;
        deps.onAnswering?.();
      }
      // Checked after the answer, so a stop that arrives as the model
      // finishes still keeps nothing.
      if (stopper.signal.aborted) return { ok: false, problem: 'stopped' };
      if (!result.ok) return result;
      const answer = cleanAnswer(result.text, { maxChars: MAX_CHAT_ANSWER_CHARS });
      if (!answer) return { ok: false, problem: 'unavailable' };
      if (line !== undefined) deps.memory.addMessage('mocha', line, now);
      deps.memory.addMessage('user', text, now);
      deps.memory.addMessage('mocha', answer, Math.max(now, deps.now()));
      if (remark !== undefined) deps.remark?.answered(remark);
      return { ok: true, text: answer };
    },

    /**
     * Sums up ended conversations and keeps what Mocha learned, then drops
     * old messages. Returns the new memories, for Mocha to mention. Does
     * nothing while the chat is off: the model only ever sees what it is
     * allowed to.
     */
    async tidy(limit = 3): Promise<string[]> {
      const now = deps.now();
      const provider = model();
      const learned: string[] = [];
      if (typeof provider !== 'string') {
        for (const { id, turns } of deps.memory.toSummarize(now, limit)) {
          const result = await provider.answer(summaryPrompt(newestTurns(withoutRemarks(turns))));
          const text = result.ok ? result.text : '';
          const parsed = parseSummary(text);
          // A failed summary is tried again next time.
          if (!parsed) continue;
          deps.memory.saveSummary(id, parsed.summary);
          deps.memory.remember(parsed.remember, now);
          learned.push(...parsed.remember);
          // After the summary and the memories are safe: a profile that is
          // missing or broken costs nothing.
          // What the user deleted is dropped first, so a deletion sticks.
          const proposal = dropForgotten(parseSummaryProfile(text), deps.profile.forgotten());
          if (Object.keys(proposal).length > 0) {
            deps.profile.save(mergeProfile(deps.profile.get(), proposal, now, newId), now);
          }
        }
        // How the user works comes from Mocha's own numbers, with no model.
        const current = deps.profile.get();
        const updated = withRhythm(current, deps.context().week, now);
        if (JSON.stringify(updated) !== JSON.stringify(current)) deps.profile.save(updated, now);
      }
      deps.memory.prune(now, MESSAGE_RETENTION_DAYS);
      return learned;
    },
  };
}

export type ChatService = ReturnType<typeof createChatService>;

/**
 * The last half hour as the chat may see it: each page with only what the
 * user allows now (a switch turned off since counts at once), newest
 * first, in whole minutes ago.
 */
export function recentPages(
  visits: readonly {
    until: number;
    kind?: SiteKind | undefined;
    site?: string | undefined;
    title?: string | undefined;
    about?: string | undefined;
  }[],
  capabilities: BrowserCapabilities,
  now: number,
): RecentPage[] {
  return visits.flatMap(({ until, kind, site, title, about }) => {
    const allowed = allowedContext(
      { ...(kind && { kind }), ...(site && { site }), ...(title && { title }) },
      capabilities,
    );
    if (!(allowed.kind || allowed.site || allowed.title)) return [];
    return [
      {
        minutesAgo: Math.round((now - until) / 60_000),
        ...(allowed.kind && { kind: allowed.kind }),
        ...(allowed.site && { site: allowed.site }),
        ...(allowed.title && { title: allowed.title }),
        ...(capabilities.pageContent && about && { about }),
      },
    ];
  });
}
