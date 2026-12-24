import { describe, expect, it } from 'vitest';
import { CHAT_PROBLEM_TEXTS } from '../shared/chat.ts';
import {
  CHAT_IDLE,
  type ChatSendEvent,
  type ChatSendState,
  chatView,
  inputAfterFailure,
  inputAfterRetry,
  nextChatState,
  pendingBubbles,
  reopenedChatState,
  startedSend,
  THINKING_TEXT,
} from './chat-send.ts';

const run = (events: ChatSendEvent[], from: ChatSendState = CHAT_IDLE) =>
  events.reduce(nextChatState, from);

const thinking: ChatSendState = { phase: 'thinking', token: 1, message: 'hi' };
const streaming: ChatSendState = { phase: 'streaming', token: 1, message: 'hi', text: 'He' };
const done: ChatSendState = { phase: 'done', token: 1, message: 'hi', text: 'Hello' };
const failed: ChatSendState = { phase: 'failed', token: 1, message: 'hi', problem: 'timeout' };

describe('nextChatState', () => {
  it('starts thinking on a send, with the trimmed message', () => {
    expect(run([{ type: 'send', message: '  hi ' }])).toEqual(thinking);
  });

  it('ignores an empty send and a send while an answer is on its way', () => {
    expect(run([{ type: 'send', message: '   ' }])).toEqual(CHAT_IDLE);
    expect(nextChatState(thinking, { type: 'send', message: 'again' })).toBe(thinking);
    expect(nextChatState(streaming, { type: 'send', message: 'again' })).toBe(streaming);
  });

  it('accepts a new send after an answer or a failure', () => {
    expect(nextChatState(done, { type: 'send', message: 'next' })).toEqual({
      phase: 'thinking',
      token: 2,
      message: 'next',
    });
    expect(nextChatState(failed, { type: 'send', message: 'next' })).toEqual({
      phase: 'thinking',
      token: 2,
      message: 'next',
    });
  });

  it('moves from thinking to streaming on the first piece and appends the rest', () => {
    expect(run([{ type: 'piece', token: 1, piece: 'He' }], thinking)).toEqual(streaming);
    expect(run([{ type: 'piece', token: 1, piece: 'llo' }], streaming)).toEqual({
      ...streaming,
      text: 'Hello',
    });
  });

  it('keeps thinking on an empty first piece', () => {
    expect(nextChatState(thinking, { type: 'piece', token: 1, piece: '' })).toBe(thinking);
  });

  it('ignores pieces when no answer is on its way', () => {
    expect(nextChatState(CHAT_IDLE, { type: 'piece', token: 1, piece: 'x' })).toBe(CHAT_IDLE);
    expect(nextChatState(done, { type: 'piece', token: 1, piece: 'x' })).toBe(done);
  });

  it('finishes with the cleaned text, from thinking or streaming', () => {
    expect(nextChatState(streaming, { type: 'answered', token: 1, text: 'Hello' })).toEqual(done);
    expect(nextChatState(thinking, { type: 'answered', token: 1, text: 'Hello' })).toEqual(done);
    expect(nextChatState(CHAT_IDLE, { type: 'answered', token: 1, text: 'x' })).toBe(CHAT_IDLE);
  });

  it('fails from thinking or streaming, and keeps the message', () => {
    expect(nextChatState(thinking, { type: 'failed', token: 1, problem: 'timeout' })).toEqual(
      failed,
    );
    expect(nextChatState(streaming, { type: 'failed', token: 1, problem: 'timeout' })).toEqual(
      failed,
    );
    expect(nextChatState(done, { type: 'failed', token: 1, problem: 'timeout' })).toBe(done);
  });

  it('retries the same message after a failure', () => {
    expect(nextChatState(failed, { type: 'retry' })).toEqual({ ...thinking, token: 2 });
  });

  it('does not retry when nothing failed or the chat is off', () => {
    expect(nextChatState(done, { type: 'retry' })).toBe(done);
    const off: ChatSendState = { phase: 'failed', token: 1, message: 'hi', problem: 'off' };
    expect(nextChatState(off, { type: 'retry' })).toBe(off);
  });
});

describe('stale callbacks', () => {
  it('ignores pieces, answers and failures of an older send', () => {
    const newer: ChatSendState = { phase: 'thinking', token: 2, message: 'next' };
    expect(nextChatState(newer, { type: 'piece', token: 1, piece: 'old' })).toBe(newer);
    expect(nextChatState(newer, { type: 'answered', token: 1, text: 'old' })).toBe(newer);
    expect(nextChatState(newer, { type: 'failed', token: 1, problem: 'timeout' })).toBe(newer);
    const streamingNewer: ChatSendState = {
      phase: 'streaming',
      token: 2,
      message: 'next',
      text: 'N',
    };
    expect(nextChatState(streamingNewer, { type: 'piece', token: 1, piece: 'old' })).toBe(
      streamingNewer,
    );
  });

  it('gives each send and retry a new token', () => {
    const second = run([
      { type: 'send', message: 'a' },
      { type: 'failed', token: 1, problem: 'timeout' },
      { type: 'retry' },
    ]);
    expect(second).toEqual({ phase: 'thinking', token: 2, message: 'a' });
    expect(nextChatState(second, { type: 'answered', token: 1, text: 'late' })).toBe(second);
  });
});

describe('reopenedChatState', () => {
  it('keeps an answer that is still on its way, so the input stays locked', () => {
    expect(reopenedChatState(thinking)).toBe(thinking);
    expect(reopenedChatState(streaming)).toBe(streaming);
    expect(chatView(reopenedChatState(thinking)).locked).toBe(true);
  });

  it('lets the old send finish and show its answer after reopening', () => {
    const reopened = reopenedChatState(streaming);
    const finished = nextChatState(reopened, { type: 'answered', token: 1, text: 'Hello' });
    expect(finished).toEqual(done);
  });

  it('starts fresh after an answer or a failure, keeping the token', () => {
    expect(reopenedChatState(done)).toEqual({ phase: 'idle', token: 1 });
    expect(reopenedChatState(failed)).toEqual({ phase: 'idle', token: 1 });
    expect(reopenedChatState(CHAT_IDLE)).toEqual(CHAT_IDLE);
  });

  it('keeps ignoring an old send after a fresh start', () => {
    const fresh = reopenedChatState(failed);
    expect(nextChatState(fresh, { type: 'answered', token: 1, text: 'late' })).toBe(fresh);
  });
});

describe('pendingBubbles', () => {
  it('gives the message and the answer so far while an answer is on its way', () => {
    expect(pendingBubbles(thinking)).toEqual({ user: 'hi', answer: THINKING_TEXT });
    expect(pendingBubbles(streaming)).toEqual({ user: 'hi', answer: 'He' });
  });

  it('gives nothing otherwise', () => {
    expect(pendingBubbles(CHAT_IDLE)).toBeUndefined();
    expect(pendingBubbles(done)).toBeUndefined();
    expect(pendingBubbles(failed)).toBeUndefined();
  });
});

describe('chatView', () => {
  it('shows the thinking placeholder and locks the input', () => {
    expect(chatView(thinking)).toEqual({
      locked: true,
      answer: THINKING_TEXT,
      thinking: true,
      status: THINKING_TEXT,
      canRetry: false,
    });
  });

  it('shows the pieces while streaming', () => {
    expect(chatView(streaming)).toEqual({
      locked: true,
      answer: 'He',
      thinking: false,
      status: '',
      canRetry: false,
    });
  });

  it('shows the kept answer when done', () => {
    expect(chatView(done)).toEqual({
      locked: false,
      answer: 'Hello',
      thinking: false,
      status: '',
      canRetry: false,
    });
  });

  it('shows the plain reason and Retry after a failure, with no bubble', () => {
    expect(chatView(failed)).toEqual({
      locked: false,
      answer: undefined,
      thinking: false,
      status: CHAT_PROBLEM_TEXTS.timeout,
      canRetry: true,
    });
  });

  it('offers no Retry while the chat is off', () => {
    const view = chatView({ phase: 'failed', token: 1, message: 'hi', problem: 'off' });
    expect(view.canRetry).toBe(false);
    expect(view.status).toBe(CHAT_PROBLEM_TEXTS.off);
  });

  it('shows nothing when idle', () => {
    expect(chatView(CHAT_IDLE)).toEqual({
      locked: false,
      answer: undefined,
      thinking: false,
      status: '',
      canRetry: false,
    });
  });
});

describe('inputAfterFailure', () => {
  it('puts the message back into an empty input', () => {
    expect(inputAfterFailure(failed, '')).toBe('hi');
    expect(inputAfterFailure(failed, '  ')).toBe('hi');
  });

  it('leaves newer typing alone', () => {
    expect(inputAfterFailure(failed, 'something new')).toBe('something new');
  });

  it('changes nothing when nothing failed', () => {
    expect(inputAfterFailure(done, '')).toBe('');
  });
});

describe('inputAfterRetry', () => {
  it('clears the input when it holds the message being resent', () => {
    expect(inputAfterRetry('hi', 'hi')).toBe('');
    expect(inputAfterRetry('hi', ' hi ')).toBe('');
  });

  it('keeps different text', () => {
    expect(inputAfterRetry('hi', 'other')).toBe('other');
  });
});

describe('startedSend', () => {
  it('is true only when a send or retry moved to a new token', () => {
    const send: ChatSendEvent = { type: 'send', message: 'next' };
    expect(startedSend(CHAT_IDLE, nextChatState(CHAT_IDLE, send))).toBe(true);
    expect(startedSend(failed, nextChatState(failed, { type: 'retry' }))).toBe(true);
  });

  it('is false for a send while waiting, which keeps the same state and token', () => {
    for (const waitingState of [thinking, streaming]) {
      const after = nextChatState(waitingState, { type: 'send', message: 'again' });
      expect(after).toBe(waitingState);
      expect(after.token).toBe(waitingState.token);
      expect(startedSend(waitingState, after)).toBe(false);
    }
  });

  it('is false for an empty send and for events that start nothing', () => {
    const empty = nextChatState(CHAT_IDLE, { type: 'send', message: ' ' });
    expect(startedSend(CHAT_IDLE, empty)).toBe(false);
    expect(startedSend(done, nextChatState(done, { type: 'retry' }))).toBe(false);
  });
});
