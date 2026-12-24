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
  THINKING_TEXT,
} from './chat-send.ts';

const run = (events: ChatSendEvent[], from: ChatSendState = CHAT_IDLE) =>
  events.reduce(nextChatState, from);

const thinking: ChatSendState = { phase: 'thinking', message: 'hi' };
const streaming: ChatSendState = { phase: 'streaming', message: 'hi', text: 'He' };
const done: ChatSendState = { phase: 'done', message: 'hi', text: 'Hello' };
const failed: ChatSendState = { phase: 'failed', message: 'hi', problem: 'timeout' };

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
      message: 'next',
    });
    expect(nextChatState(failed, { type: 'send', message: 'next' })).toEqual({
      phase: 'thinking',
      message: 'next',
    });
  });

  it('moves from thinking to streaming on the first piece and appends the rest', () => {
    expect(run([{ type: 'piece', piece: 'He' }], thinking)).toEqual(streaming);
    expect(run([{ type: 'piece', piece: 'llo' }], streaming)).toEqual({
      ...streaming,
      text: 'Hello',
    });
  });

  it('keeps thinking on an empty first piece', () => {
    expect(nextChatState(thinking, { type: 'piece', piece: '' })).toBe(thinking);
  });

  it('ignores pieces when no answer is on its way', () => {
    expect(nextChatState(CHAT_IDLE, { type: 'piece', piece: 'x' })).toBe(CHAT_IDLE);
    expect(nextChatState(done, { type: 'piece', piece: 'x' })).toBe(done);
  });

  it('finishes with the cleaned text, from thinking or streaming', () => {
    expect(nextChatState(streaming, { type: 'answered', text: 'Hello' })).toEqual(done);
    expect(nextChatState(thinking, { type: 'answered', text: 'Hello' })).toEqual(done);
    expect(nextChatState(CHAT_IDLE, { type: 'answered', text: 'x' })).toBe(CHAT_IDLE);
  });

  it('fails from thinking or streaming, and keeps the message', () => {
    expect(nextChatState(thinking, { type: 'failed', problem: 'timeout' })).toEqual(failed);
    expect(nextChatState(streaming, { type: 'failed', problem: 'timeout' })).toEqual(failed);
    expect(nextChatState(done, { type: 'failed', problem: 'timeout' })).toBe(done);
  });

  it('retries the same message after a failure', () => {
    expect(nextChatState(failed, { type: 'retry' })).toEqual(thinking);
  });

  it('does not retry when nothing failed or the chat is off', () => {
    expect(nextChatState(done, { type: 'retry' })).toBe(done);
    const off: ChatSendState = { phase: 'failed', message: 'hi', problem: 'off' };
    expect(nextChatState(off, { type: 'retry' })).toBe(off);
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
    const view = chatView({ phase: 'failed', message: 'hi', problem: 'off' });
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
