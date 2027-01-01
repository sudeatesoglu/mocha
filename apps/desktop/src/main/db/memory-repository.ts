import type { DatabaseSync } from 'node:sqlite';
import { type ChatTurn, CONVERSATION_IDLE_MS, MAX_MEMORIES } from '@mocha/core';
import type { DeleteChatResult } from '../../shared/chat.ts';

/** A memory as the Tower lists it. */
export interface Memory {
  id: number;
  text: string;
  pinned: boolean;
  createdAt: number;
}

/** A conversation as the Tower lists it among the past chats. */
export interface PastConversation {
  id: number;
  startedAt: number;
  /** When the user ended it on purpose, if they did. */
  endedAt: number | undefined;
  /** The chat going on now: it cannot be deleted from the list. */
  open: boolean;
  summary: string | undefined;
  /** Turns still stored; 0 once retention has pruned them. */
  turns: number;
  /** The first thing the user said, only for a chat with no summary yet. */
  opening: string | undefined;
}

export type { DeleteChatResult };

const DAY_MS = 24 * 60 * 60_000;
const OPENING_CHARS = 120;

/**
 * Mocha's memory in mocha.db (ADR-0013): conversations, summaries, the
 * facts it remembers and the weekly insight. Times come from the caller;
 * values always go through bound parameters. What may be stored is decided
 * before it gets here (cleanMemory, cleanAnswer).
 */
export function createMemoryRepository(db: DatabaseSync) {
  const inTransaction = <T>(work: () => T): T => {
    db.exec('BEGIN');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };

  const openConversation = db.prepare(
    // Quiet for the whole idle time, or ended by hand: that conversation has ended.
    'SELECT id FROM conversations WHERE last_message_at > ? AND ended_at IS NULL ORDER BY last_message_at DESC LIMIT 1',
  );
  // A chat is listed while it has turns or a summary; the opening line is only
  // read for a chat that has no summary, and only from turns still stored.
  const selectPast = db.prepare(`
    SELECT c.id, c.started_at AS startedAt, c.ended_at AS endedAt, c.summary,
      (SELECT count(*) FROM messages WHERE conversation_id = c.id) AS turns,
      CASE WHEN c.summary IS NULL THEN (
        SELECT substr(text, 1, ${OPENING_CHARS}) FROM messages
        WHERE conversation_id = c.id AND role = 'user' ORDER BY id LIMIT 1
      ) END AS opening
    FROM conversations c
    WHERE c.summary IS NOT NULL
      OR EXISTS (SELECT 1 FROM messages WHERE conversation_id = c.id)
    ORDER BY c.last_message_at DESC, c.id DESC LIMIT ?
  `);
  const selectLastMessageAt = db.prepare('SELECT max(last_message_at) AS at FROM conversations');
  const deleteConversationRow = db.prepare('DELETE FROM conversations WHERE id = ?');
  const markEnded = db.prepare('UPDATE conversations SET ended_at = ? WHERE id = ?');
  const hasMessages = db.prepare('SELECT 1 FROM messages WHERE conversation_id = ? LIMIT 1');
  const insertConversation = db.prepare(
    'INSERT INTO conversations (started_at, last_message_at) VALUES (?, ?)',
  );
  const touchConversation = db.prepare('UPDATE conversations SET last_message_at = ? WHERE id = ?');
  const insertMessage = db.prepare(
    'INSERT INTO messages (conversation_id, role, text, created_at) VALUES (?, ?, ?, ?)',
  );
  const selectTurns = db.prepare(`
    SELECT role, text FROM (
      SELECT id, role, text FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT ?
    ) ORDER BY id
  `);
  const selectUnsummarized = db.prepare(`
    SELECT id FROM conversations
    WHERE summary IS NULL AND (last_message_at < ? OR ended_at IS NOT NULL)
      AND EXISTS (SELECT 1 FROM messages WHERE conversation_id = conversations.id)
    ORDER BY last_message_at LIMIT ?
  `);
  const updateSummary = db.prepare('UPDATE conversations SET summary = ? WHERE id = ?');
  const selectSummaries = db.prepare(
    'SELECT summary FROM conversations WHERE summary IS NOT NULL ORDER BY last_message_at DESC LIMIT ?',
  );
  const insertMemory = db.prepare(
    'INSERT INTO memories (text, created_at) VALUES (?, ?) ON CONFLICT (text) DO NOTHING',
  );
  // Over the cap, the least used and longest unused go first; pinned stay.
  const trimMemories = db.prepare(`
    DELETE FROM memories WHERE id IN (
      SELECT id FROM memories WHERE pinned = 0
      ORDER BY uses, coalesce(last_used_at, created_at), id
      LIMIT max(0, (SELECT count(*) FROM memories) - ?)
    )
  `);
  const selectPinned = db.prepare(
    'SELECT id, text FROM memories WHERE pinned = 1 ORDER BY coalesce(last_used_at, created_at) DESC LIMIT ?',
  );
  const selectMatching = db.prepare(`
    SELECT memories.id, memories.text FROM memories_fts
    JOIN memories ON memories.id = memories_fts.rowid
    WHERE memories_fts MATCH ? AND memories.pinned = 0
    ORDER BY bm25(memories_fts), memories.uses DESC LIMIT ?
  `);
  const selectUseful = db.prepare(`
    SELECT id, text FROM memories WHERE pinned = 0
    ORDER BY uses DESC, coalesce(last_used_at, created_at) DESC LIMIT ?
  `);
  // The one to offer in a new conversation: never offered first, then offered
  // longest ago, then longest unused.
  const offerOrder = 'offered_at NULLS FIRST, coalesce(last_used_at, created_at), id';
  const selectToBringUp = db.prepare(
    `SELECT id, text FROM memories WHERE pinned = 0 ORDER BY ${offerOrder} LIMIT 1`,
  );
  const selectToBringUpNotMatching = db.prepare(`
    SELECT id, text FROM memories WHERE pinned = 0
      AND id NOT IN (SELECT rowid FROM memories_fts WHERE memories_fts MATCH ?)
    ORDER BY ${offerOrder} LIMIT 1
  `);
  const markMemoryOffered = db.prepare('UPDATE memories SET offered_at = ? WHERE id = ?');
  const markMemoryUsed = db.prepare(
    'UPDATE memories SET uses = uses + 1, last_used_at = ? WHERE id = ?',
  );
  const selectMemories = db.prepare(
    'SELECT id, text, pinned, created_at AS createdAt FROM memories ORDER BY pinned DESC, created_at DESC, id DESC',
  );
  const updateMemory = db.prepare('UPDATE memories SET text = ? WHERE id = ?');
  const updatePinned = db.prepare('UPDATE memories SET pinned = ? WHERE id = ?');
  const deleteMemory = db.prepare('DELETE FROM memories WHERE id = ?');
  const deleteOldMessages = db.prepare('DELETE FROM messages WHERE created_at < ?');
  const deleteEmptyConversations = db.prepare(`
    DELETE FROM conversations WHERE summary IS NULL
      AND NOT EXISTS (SELECT 1 FROM messages WHERE conversation_id = conversations.id)
  `);
  const upsertInsight = db.prepare(`
    INSERT INTO insights (week_start, text, created_at) VALUES (?, ?, ?)
    ON CONFLICT (week_start) DO UPDATE SET text = excluded.text, created_at = excluded.created_at
  `);
  const deleteOtherInsights = db.prepare('DELETE FROM insights WHERE week_start <> ?');
  const selectInsight = db.prepare(
    `SELECT week_start AS weekStart, text, created_at AS createdAt
     FROM insights ORDER BY week_start DESC LIMIT 1`,
  );

  const asTurn = ({ role, text }: { role: string; text: string }): ChatTurn => ({
    role: role === 'user' ? 'user' : 'assistant',
    content: text,
  });

  return {
    /** The conversation still going at `now`, if any. */
    currentConversation(now: number): number | undefined {
      const row = openConversation.get(now - CONVERSATION_IDLE_MS) as { id: number } | undefined;
      return row?.id;
    },

    /**
     * Ends the conversation going on, on purpose: it stays, and the next
     * message starts a new one. False when there is none, or it has no
     * messages (an empty chat is never ended).
     */
    endConversation(now: number): boolean {
      return inTransaction(() => {
        const open = openConversation.get(now - CONVERSATION_IDLE_MS) as { id: number } | undefined;
        if (!open || !hasMessages.get(open.id)) return false;
        markEnded.run(now, open.id);
        return true;
      });
    },

    /** Past and present conversations, newest first, for the Tower's list. */
    pastConversations(now: number, limit: number): PastConversation[] {
      const open = openConversation.get(now - CONVERSATION_IDLE_MS) as { id: number } | undefined;
      return (
        selectPast.all(limit) as {
          id: number;
          startedAt: number;
          endedAt: number | null;
          summary: string | null;
          turns: number;
          opening: string | null;
        }[]
      ).map((row) => ({
        id: row.id,
        startedAt: row.startedAt,
        endedAt: row.endedAt ?? undefined,
        open: row.id === open?.id,
        summary: row.summary ?? undefined,
        turns: row.turns,
        opening: row.opening ?? undefined,
      }));
    },

    /**
     * Deletes one conversation with its turns and summary, but not the
     * memories Mocha kept from it (ADR-0013). The chat going on is refused:
     * that is what "New chat" is for.
     */
    deleteConversation(id: number, now: number): DeleteChatResult {
      if (!Number.isSafeInteger(id) || id <= 0) return 'missing';
      return inTransaction(() => {
        const open = openConversation.get(now - CONVERSATION_IDLE_MS) as { id: number } | undefined;
        if (open?.id === id) return 'open';
        return Number(deleteConversationRow.run(id).changes) > 0 ? 'deleted' : 'missing';
      });
    },

    /**
     * When the latest conversation last had a message, or undefined when there
     * is none. It stays when old messages are pruned and the summary is kept.
     */
    lastChatAt(): number | undefined {
      return (selectLastMessageAt.get() as { at: number | null }).at ?? undefined;
    },

    /** Adds a message to the conversation going on, or starts one. */
    addMessage(role: 'user' | 'mocha', text: string, now: number): number {
      return inTransaction(() => {
        const open = openConversation.get(now - CONVERSATION_IDLE_MS) as { id: number } | undefined;
        const id = open?.id ?? Number(insertConversation.run(now, now).lastInsertRowid);
        insertMessage.run(id, role, text, now);
        touchConversation.run(now, id);
        return id;
      });
    },

    /** The last `limit` turns of a conversation, oldest first. */
    turns(conversationId: number, limit: number): ChatTurn[] {
      return (selectTurns.all(conversationId, limit) as { role: string; text: string }[]).map(
        asTurn,
      );
    },

    /** Ended conversations still to be summed up, with their turns. */
    toSummarize(now: number, limit: number): { id: number; turns: ChatTurn[] }[] {
      const rows = selectUnsummarized.all(now - CONVERSATION_IDLE_MS, limit) as { id: number }[];
      return rows.map(({ id }) => ({ id, turns: this.turns(id, 200) }));
    },

    saveSummary(conversationId: number, summary: string): void {
      updateSummary.run(summary, conversationId);
    },

    /** The newest summaries first. */
    summaries(limit: number): string[] {
      return (selectSummaries.all(limit) as { summary: string }[]).map(({ summary }) => summary);
    },

    /** Keeps new facts, then drops the least used beyond the cap. */
    remember(facts: readonly string[], now: number): void {
      inTransaction(() => {
        for (const fact of facts) insertMemory.run(fact, now);
        trimMemories.run(MAX_MEMORIES);
      });
    },

    /**
     * Up to `limit` memories for a prompt: pinned ones first, then those
     * matching `query` best, then the most used. Marks them used. `without`
     * is left out and stays unmarked: it goes into the prompt on its own.
     */
    recall(query: string | null, limit: number, now: number, without?: number): string[] {
      const picked = new Map<number, string>();
      const add = (rows: unknown[]) => {
        for (const { id, text } of rows as { id: number; text: string }[]) {
          if (id !== without && picked.size < limit) picked.set(id, text);
        }
      };
      add(selectPinned.all(limit));
      if (query) add(selectMatching.all(query, limit));
      // One spare row, in case `without` is among them.
      add(selectUseful.all(limit + 1));
      inTransaction(() => {
        for (const id of picked.keys()) markMemoryUsed.run(now, id);
      });
      return [...picked.values()];
    },

    /**
     * The memory Mocha may bring up by itself: not pinned and not a match for
     * `query`; one never offered, else the one offered longest ago. Reading it
     * does not mark it.
     */
    toBringUp(query: string | null): { id: number; text: string } | undefined {
      const row = query ? selectToBringUpNotMatching.get(query) : selectToBringUp.get();
      return row as { id: number; text: string } | undefined;
    },

    /** An answer came with this memory offered: it is used, and waits its turn again. */
    markOffered(id: number, now: number): void {
      inTransaction(() => {
        markMemoryUsed.run(now, id);
        markMemoryOffered.run(now, id);
      });
    },

    /** Every memory, pinned first, for the Tower's list. */
    memories(): Memory[] {
      return (
        selectMemories.all() as { id: number; text: string; pinned: number; createdAt: number }[]
      ).map((row) => ({ ...row, pinned: row.pinned === 1 }));
    },

    /** False when another memory already says the same. */
    editMemory(id: number, text: string): boolean {
      try {
        updateMemory.run(text, id);
        return true;
      } catch {
        return false;
      }
    },

    pinMemory(id: number, pinned: boolean): void {
      updatePinned.run(pinned ? 1 : 0, id);
    },

    forgetMemory(id: number): void {
      deleteMemory.run(id);
    },

    /** Deletes messages older than `retentionDays`; summaries stay. */
    prune(now: number, retentionDays: number): void {
      inTransaction(() => {
        deleteOldMessages.run(now - retentionDays * DAY_MS);
        deleteEmptyConversations.run();
      });
    },

    /** Keeps the insight of the week starting at `weekStart`, and only that one. */
    saveInsight(weekStart: number, text: string, now: number): void {
      inTransaction(() => {
        upsertInsight.run(weekStart, text, now);
        deleteOtherInsights.run(weekStart);
      });
    },

    insight(): { weekStart: number; text: string; createdAt: number } | undefined {
      return selectInsight.get() as
        | { weekStart: number; text: string; createdAt: number }
        | undefined;
    },

    /**
     * Deletes every conversation, summary, memory, insight and the profile, then
     * rewrites the file so nothing of them is left in it (ADR-0013).
     */
    forgetEverything(): void {
      inTransaction(() => {
        db.exec('DELETE FROM messages; DELETE FROM conversations;');
        db.exec('DELETE FROM memories; DELETE FROM insights; DELETE FROM profile;');
      });
      db.exec("INSERT INTO memories_fts (memories_fts) VALUES ('optimize')");
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
      db.exec('VACUUM');
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    },
  };
}

export type MemoryRepository = ReturnType<typeof createMemoryRepository>;
