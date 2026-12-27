import type { DeleteChatResult, PastChat } from '../shared/chat.ts';

/** The inline confirmation before a past chat is deleted. */
export const DELETE_CONFIRM_TEXT =
  'Delete this chat? Memories Mocha kept from it stay; remove them under What Mocha remembers.';
export const NOTHING_KEPT_TEXT = 'Nothing kept from this chat';
export const NOT_SUMMED_UP_TEXT = 'Not summed up yet';
export const NO_PAST_CHATS_TEXT = 'No chats yet.';
export const PAST_CHATS_FAILED_TEXT = 'Couldn’t load the past chats.';

/** The longest opening shown for a chat that has no summary yet. */
const OPENING_CHARS = 100;

/** What a row of the list says; the page only draws it (as text, never as HTML). */
export interface PastChatRow {
  id: number;
  date: string;
  /** "Current" for the chat going on, "Ended" for one the user ended on purpose. */
  status: string | undefined;
  /** The summary, the opening (grey) or what is left of a chat with nothing kept. */
  text: string;
  grey: boolean;
  /** "Not summed up yet" beside an opening. */
  note: string | undefined;
  /** "3 messages", only while the turns are still stored. */
  turns: string | undefined;
  deletable: boolean;
  deleteLabel: string;
  confirmLabel: string;
}

/** When a chat started, as the list says it. */
export function pastChatDate(startedAt: number): string {
  const date = new Date(startedAt);
  const day = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `${day}, ${time}`;
}

const shortened = (text: string) =>
  text.length > OPENING_CHARS ? `${text.slice(0, OPENING_CHARS - 1)}…` : text;

export function pastChatRow(chat: PastChat): PastChatRow {
  const date = pastChatDate(chat.startedAt);
  const summarised = chat.summary !== null && chat.summary !== '';
  const opening = chat.opening !== null && chat.opening !== '' ? chat.opening : undefined;
  const kept = summarised ? chat.summary : opening;
  return {
    id: chat.id,
    date,
    status: chat.open ? 'Current' : chat.endedAt !== null ? 'Ended' : undefined,
    text: summarised ? (chat.summary as string) : opening ? shortened(opening) : NOTHING_KEPT_TEXT,
    grey: !summarised,
    note: !summarised && kept !== undefined ? NOT_SUMMED_UP_TEXT : undefined,
    turns:
      chat.turns > 0 ? `${chat.turns} ${chat.turns === 1 ? 'message' : 'messages'}` : undefined,
    deletable: !chat.open,
    deleteLabel: `Delete chat from ${date}`,
    confirmLabel: `Yes, delete chat from ${date}`,
  };
}

/** The list as main sent it, or nothing when the call failed or answered nothing usable. */
export function pastChatList(reply: PastChat[] | undefined): PastChat[] | undefined {
  return Array.isArray(reply) ? reply : undefined;
}

/**
 * What the status line says after a delete. The list is read again either way:
 * a chat that is already gone just disappears, with nothing to say.
 */
export function deleteNote(result: DeleteChatResult | undefined): string {
  switch (result) {
    case 'deleted':
      return 'Chat deleted.';
    case 'open':
      return 'That chat is still going on. Start a new chat first, then delete it.';
    case 'missing':
      return '';
    default:
      return 'Couldn’t delete that chat.';
  }
}

/**
 * Where focus goes once the list is drawn again after a delete: the delete button
 * that took the deleted row's place (or the last one), else Back.
 */
export function focusAfterDelete(deletedIndex: number, deletableLeft: number): number | undefined {
  return deletableLeft === 0 ? undefined : Math.min(deletedIndex, deletableLeft - 1);
}
