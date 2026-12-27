import { describe, expect, it } from 'vitest';
import type { PastChat } from '../shared/chat.ts';
import {
  DELETE_CONFIRM_TEXT,
  deleteNote,
  focusAfterDelete,
  NO_PAST_CHATS_TEXT,
  NOT_SUMMED_UP_TEXT,
  NOTHING_KEPT_TEXT,
  PAST_CHATS_FAILED_TEXT,
  pastChatDate,
  pastChatList,
  pastChatRow,
} from './past-chats.ts';

const START = new Date(2026, 11, 26, 14, 5).getTime();
const chat = (over: Partial<PastChat> = {}): PastChat => ({
  id: 7,
  startedAt: START,
  endedAt: null,
  open: false,
  summary: 'We talked about Rust.',
  turns: 4,
  opening: null,
  ...over,
});

describe('pastChatDate', () => {
  it('says the day and the time', () => {
    expect(pastChatDate(START)).toBe('26 Dec 2026, 14:05');
  });
});

describe('pastChatRow', () => {
  it('shows the summary and the turn count of a chat that was summed up', () => {
    expect(pastChatRow(chat())).toEqual({
      id: 7,
      date: '26 Dec 2026, 14:05',
      status: undefined,
      text: 'We talked about Rust.',
      grey: false,
      note: undefined,
      turns: '4 messages',
      deletable: true,
      deleteLabel: 'Delete chat from 26 Dec 2026, 14:05',
      confirmLabel: 'Yes, delete chat from 26 Dec 2026, 14:05',
    });
  });

  it('says "1 message" for one turn', () => {
    expect(pastChatRow(chat({ turns: 1 })).turns).toBe('1 message');
  });

  it('shows the opening in grey with "Not summed up yet" while there is no summary', () => {
    const row = pastChatRow(chat({ summary: null, opening: 'hello there' }));

    expect(row).toMatchObject({ text: 'hello there', grey: true, note: NOT_SUMMED_UP_TEXT });
    expect(pastChatRow(chat({ summary: '', opening: 'hello there' })).text).toBe('hello there');
  });

  it('shortens a long opening', () => {
    const row = pastChatRow(chat({ summary: null, opening: 'x'.repeat(300) }));

    expect(row.text).toHaveLength(100);
    expect(row.text.endsWith('…')).toBe(true);
  });

  it('says nothing was kept when the turns are pruned and it was never summed up', () => {
    const row = pastChatRow(chat({ summary: null, opening: null, turns: 0 }));

    expect(row).toMatchObject({
      text: NOTHING_KEPT_TEXT,
      grey: true,
      note: undefined,
      turns: undefined,
      deletable: true,
    });
    expect(pastChatRow(chat({ summary: null, opening: '' })).text).toBe(NOTHING_KEPT_TEXT);
  });

  it('shows a pruned chat with a summary as date and summary only', () => {
    const row = pastChatRow(chat({ turns: 0 }));

    expect(row.turns).toBeUndefined();
    expect(row.text).toBe('We talked about Rust.');
  });

  it('marks the chat going on as Current, with no delete', () => {
    const row = pastChatRow(chat({ open: true, summary: null, opening: 'hi' }));

    expect(row).toMatchObject({ status: 'Current', deletable: false });
  });

  it('marks a chat the user ended', () => {
    expect(pastChatRow(chat({ endedAt: START + 1 })).status).toBe('Ended');
  });

  it('keeps model text as plain text: nothing is changed or interpreted', () => {
    const row = pastChatRow(chat({ summary: '<img src=x onerror=alert(1)>' }));

    expect(row.text).toBe('<img src=x onerror=alert(1)>');
  });
});

describe('pastChatList', () => {
  it('passes a list on, and nothing else', () => {
    const list = [chat()];
    expect(pastChatList(list)).toBe(list);
    expect(pastChatList([])).toEqual([]);
    expect(pastChatList(undefined)).toBeUndefined();
    expect(pastChatList('nope' as never)).toBeUndefined();
  });
});

describe('deleteNote', () => {
  it('says what happened, and nothing for a chat that was already gone', () => {
    expect(deleteNote('deleted')).toBe('Chat deleted.');
    expect(deleteNote('open')).toContain('still going on');
    expect(deleteNote('missing')).toBe('');
    expect(deleteNote(undefined)).toBe('Couldn’t delete that chat.');
  });
});

describe('focusAfterDelete', () => {
  it('goes to the button that took the place, else the last one, else Back', () => {
    expect(focusAfterDelete(1, 3)).toBe(1);
    expect(focusAfterDelete(2, 2)).toBe(1);
    expect(focusAfterDelete(0, 0)).toBeUndefined();
  });
});

describe('the words', () => {
  it('says that memories stay, in the agreed wording', () => {
    expect(DELETE_CONFIRM_TEXT).toBe(
      'Delete this chat? Memories Mocha kept from it stay; remove them under What Mocha remembers.',
    );
    expect(NO_PAST_CHATS_TEXT).toBe('No chats yet.');
    expect(PAST_CHATS_FAILED_TEXT).toBe('Couldn’t load the past chats.');
  });
});
