import { describe, expect, it } from 'vitest';
import { CHAT_PROBLEM_TEXTS } from '../shared/chat.ts';
import {
  applied,
  CHAT_IDLE,
  type ChatSendEvent,
  type ChatSendState,
  chatView,
  dropsBubbles,
  freshChat,
  inputAfterFailure,
  inputAfterRetry,
  NEW_CHAT_FAILED_TEXT,
  nextChatState,
  pendingBubbles,
  rememberedAfter,
  rememberedNote,
  reopenedChatState,
  sendsOnKey,
  startedSend,
  THINKING_TEXT,
} from './chat-send.ts';

const run = (events: ChatSendEvent[], from: ChatSendState = CHAT_IDLE) =>
  events.reduce(nextChatState, from);

const thinking: ChatSendState = { phase: 'thinking', token: 1, message: 'hi' };
const streaming: ChatSendState = { phase: 'streaming', token: 1, message: 'hi', text: 'He' };
const done: ChatSendState = { phase: 'done', token: 1, message: 'hi', text: 'Hello' };
const failed: ChatSendState = { phase: 'failed', token: 1, message: 'hi', problem: 'timeout' };
const stoppedEmpty: ChatSendState = { phase: 'stopped', token: 1, message: 'hi', text: '' };
const stoppedPartial: ChatSendState = { phase: 'stopped', token: 1, message: 'hi', text: 'He' };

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
      stoppable: true,
    });
  });

  it('shows the pieces while streaming', () => {
    expect(chatView(streaming)).toEqual({
      locked: true,
      answer: 'He',
      thinking: false,
      status: '',
      canRetry: false,
      stoppable: true,
    });
  });

  it('shows the kept answer when done', () => {
    expect(chatView(done)).toEqual({
      locked: false,
      answer: 'Hello',
      thinking: false,
      status: '',
      canRetry: false,
      stoppable: false,
    });
  });

  it('shows the plain reason and Retry after a failure, with no bubble', () => {
    expect(chatView(failed)).toEqual({
      locked: false,
      answer: undefined,
      thinking: false,
      status: CHAT_PROBLEM_TEXTS.timeout,
      canRetry: true,
      stoppable: false,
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
      stoppable: false,
    });
  });

  it('keeps the partial answer after a stop, with a plain note and Retry', () => {
    expect(chatView(stoppedPartial)).toEqual({
      locked: false,
      answer: 'He',
      thinking: false,
      status: 'Stopped.',
      canRetry: true,
      stoppable: false,
    });
  });

  it('shows no bubble after a stop before any text', () => {
    const view = chatView(stoppedEmpty);
    expect(view.answer).toBeUndefined();
    expect(view.status).toBe('Stopped.');
    expect(view.canRetry).toBe(true);
    expect(view.locked).toBe(false);
  });

  it('is stoppable only while an answer is on its way', () => {
    for (const state of [thinking, streaming]) expect(chatView(state).stoppable).toBe(true);
    for (const state of [CHAT_IDLE, done, failed, stoppedEmpty, stoppedPartial]) {
      expect(chatView(state).stoppable).toBe(false);
    }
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

describe('stopping an answer', () => {
  it('stops from thinking with no text, and from streaming keeping the text', () => {
    expect(nextChatState(thinking, { type: 'stop', token: 1 })).toEqual(stoppedEmpty);
    expect(nextChatState(streaming, { type: 'stop', token: 1 })).toEqual(stoppedPartial);
  });

  it('ignores a stop when nothing is on its way', () => {
    for (const state of [CHAT_IDLE, done, failed, stoppedEmpty, stoppedPartial]) {
      expect(nextChatState(state, { type: 'stop', token: state.token })).toBe(state);
    }
  });

  it('ignores a stop for an older send', () => {
    const newer: ChatSendState = { phase: 'thinking', token: 2, message: 'next' };
    expect(nextChatState(newer, { type: 'stop', token: 1 })).toBe(newer);
  });

  it('ignores late pieces, answers and failures after a stop', () => {
    for (const stopped of [stoppedEmpty, stoppedPartial]) {
      expect(nextChatState(stopped, { type: 'piece', token: 1, piece: 'x' })).toBe(stopped);
      expect(nextChatState(stopped, { type: 'answered', token: 1, text: 'x' })).toBe(stopped);
      expect(nextChatState(stopped, { type: 'failed', token: 1, problem: 'timeout' })).toBe(
        stopped,
      );
      expect(nextChatState(stopped, { type: 'failed', token: 1, problem: 'stopped' })).toBe(
        stopped,
      );
    }
  });

  it('ignores late events of the stopped send once a newer send runs', () => {
    const next = run(
      [
        { type: 'stop', token: 1 },
        { type: 'send', message: 'next' },
      ],
      streaming,
    );
    expect(next).toEqual({ phase: 'thinking', token: 2, message: 'next' });
    expect(nextChatState(next, { type: 'failed', token: 1, problem: 'stopped' })).toBe(next);
    expect(nextChatState(next, { type: 'piece', token: 1, piece: 'late' })).toBe(next);
  });

  it('retries the same message after a stop, with a new token', () => {
    expect(nextChatState(stoppedPartial, { type: 'retry' })).toEqual({ ...thinking, token: 2 });
    expect(nextChatState(stoppedEmpty, { type: 'retry' })).toEqual({ ...thinking, token: 2 });
  });

  it('accepts a new send after a stop', () => {
    expect(nextChatState(stoppedPartial, { type: 'send', message: 'next' })).toEqual({
      phase: 'thinking',
      token: 2,
      message: 'next',
    });
  });
});

describe('main answering "stopped" (the race)', () => {
  const stoppedByMain: ChatSendEvent = { type: 'failed', token: 1, problem: 'stopped' };
  const stopClick: ChatSendEvent = { type: 'stop', token: 1 };

  it('turns the stopped result into the stopped phase, with the text so far', () => {
    expect(nextChatState(thinking, stoppedByMain)).toEqual(stoppedEmpty);
    expect(nextChatState(streaming, stoppedByMain)).toEqual(stoppedPartial);
  });

  it('ignores a stopped result for an older send', () => {
    const newer: ChatSendState = { phase: 'thinking', token: 2, message: 'next' };
    expect(nextChatState(newer, stoppedByMain)).toBe(newer);
  });

  it('ends the same when the click comes first or main answers first', () => {
    for (const [from, expected] of [
      [thinking, stoppedEmpty],
      [streaming, stoppedPartial],
    ] as const) {
      const clickFirst = nextChatState(from, stopClick);
      const mainFirst = nextChatState(from, stoppedByMain);
      expect(clickFirst).toEqual(expected);
      expect(mainFirst).toEqual(expected);
      // The second one changes nothing.
      expect(nextChatState(clickFirst, stoppedByMain)).toBe(clickFirst);
      expect(nextChatState(mainFirst, stopClick)).toBe(mainFirst);
    }
  });
});

describe('applied and dropsBubbles', () => {
  it('applied is true only when the event moved the state', () => {
    const stopped = nextChatState(thinking, { type: 'stop', token: 1 });
    expect(applied(thinking, stopped)).toBe(true);
    expect(
      applied(stopped, nextChatState(stopped, { type: 'failed', token: 1, problem: 'stopped' })),
    ).toBe(false);
    expect(
      applied(thinking, nextChatState(thinking, { type: 'failed', token: 9, problem: 'timeout' })),
    ).toBe(false);
    expect(
      applied(thinking, nextChatState(thinking, { type: 'failed', token: 1, problem: 'timeout' })),
    ).toBe(true);
  });

  it('drops the bubbles after a failure and after a stop with no text only', () => {
    expect(dropsBubbles(failed)).toBe(true);
    expect(dropsBubbles(stoppedEmpty)).toBe(true);
    expect(dropsBubbles(stoppedPartial)).toBe(false);
    expect(dropsBubbles(done)).toBe(false);
    expect(dropsBubbles(thinking)).toBe(false);
  });

  it('settles an empty stop once, whichever of the two comes first', () => {
    // The page draws only when `applied` says the event moved the state.
    const settles = (events: ChatSendEvent[], from: ChatSendState): number => {
      let state = from;
      let drawn = 0;
      for (const event of events) {
        const before = state;
        state = nextChatState(before, event);
        if (applied(before, state) && dropsBubbles(state)) drawn += 1;
      }
      return drawn;
    };
    const click: ChatSendEvent = { type: 'stop', token: 1 };
    const reply: ChatSendEvent = { type: 'failed', token: 1, problem: 'stopped' };
    expect(settles([click, reply], thinking)).toBe(1);
    expect(settles([reply, click], thinking)).toBe(1);
    // With partial text the bubble stays in both orders.
    expect(settles([click, reply], streaming)).toBe(0);
    expect(settles([reply, click], streaming)).toBe(0);
  });
});

describe('after a stop: the input, reopening, bubbles', () => {
  it('puts the message back only when no text arrived', () => {
    expect(inputAfterFailure(stoppedEmpty, '')).toBe('hi');
    expect(inputAfterFailure(stoppedEmpty, 'new')).toBe('new');
    expect(inputAfterFailure(stoppedPartial, '')).toBe('');
  });

  it('starts fresh when the chat is reopened, keeping the token', () => {
    expect(reopenedChatState(stoppedPartial)).toEqual({ phase: 'idle', token: 1 });
    expect(reopenedChatState(stoppedEmpty)).toEqual({ phase: 'idle', token: 1 });
  });

  it('has no pending bubbles', () => {
    expect(pendingBubbles(stoppedPartial)).toBeUndefined();
    expect(pendingBubbles(stoppedEmpty)).toBeUndefined();
  });

  it('is not a new send for startedSend', () => {
    expect(startedSend(thinking, nextChatState(thinking, { type: 'stop', token: 1 }))).toBe(false);
  });
});

describe('sendsOnKey', () => {
  const press = { key: 'Enter', shiftKey: false, isComposing: false };

  it('sends on Enter', () => {
    expect(sendsOnKey(press)).toBe(true);
  });

  it('adds a new line on Shift+Enter', () => {
    expect(sendsOnKey({ ...press, shiftKey: true })).toBe(false);
  });

  it('does not send while an input method is composing', () => {
    expect(sendsOnKey({ ...press, isComposing: true })).toBe(false);
    expect(sendsOnKey({ ...press, keyCode: 229 })).toBe(false);
  });

  it('sends on a plain Enter that has a normal key code', () => {
    expect(sendsOnKey({ ...press, keyCode: 13 })).toBe(true);
  });

  it('ignores other keys', () => {
    expect(sendsOnKey({ ...press, key: 'a' })).toBe(false);
    expect(sendsOnKey({ ...press, key: 'Tab' })).toBe(false);
  });
});

describe('the remembered note', () => {
  it('adds what a later open reports and keeps what was shown', () => {
    const first = rememberedAfter([], ['likes tea']);
    expect(rememberedAfter(first, [])).toEqual(['likes tea']);
    expect(rememberedAfter(first, ['has a dog'])).toEqual(['likes tea', 'has a dog']);
  });

  it('does not repeat a memory', () => {
    expect(rememberedAfter(['likes tea'], ['likes tea', 'has a dog'])).toEqual([
      'likes tea',
      'has a dog',
    ]);
  });

  it('is empty until something is remembered', () => {
    expect(rememberedNote([])).toBeUndefined();
    expect(rememberedNote(['likes tea', 'has a dog'])).toBe(
      'Mocha remembered: likes tea; has a dog',
    );
  });
});

describe('a new chat (reset)', () => {
  it.each([
    ['idle', CHAT_IDLE],
    ['thinking', thinking],
    ['streaming', streaming],
    ['done', done],
    ['failed', failed],
    ['stopped', stoppedPartial],
  ])('goes idle with a new token from %s', (_name, from) => {
    expect(nextChatState(from, { type: 'reset' })).toEqual({
      phase: 'idle',
      token: from.token + 1,
    });
  });

  it('ignores the late pieces, answer and failure of the chat that is over', () => {
    const fresh = nextChatState(streaming, { type: 'reset' });

    for (const late of [
      { type: 'piece', token: 1, piece: 'llo' },
      { type: 'answered', token: 1, text: 'Hello' },
      { type: 'failed', token: 1, problem: 'stopped' },
      { type: 'failed', token: 1, problem: 'timeout' },
      { type: 'stop', token: 1 },
    ] as const) {
      expect(nextChatState(fresh, late)).toBe(fresh);
      expect(applied(fresh, nextChatState(fresh, late))).toBe(false);
    }
  });

  it('keeps ignoring the old answer once a new message is on its way', () => {
    const next = run([{ type: 'reset' }, { type: 'send', message: 'fresh' }], streaming);

    expect(next).toEqual({ phase: 'thinking', token: 3, message: 'fresh' });
    expect(nextChatState(next, { type: 'piece', token: 1, piece: 'old' })).toBe(next);
    expect(nextChatState(next, { type: 'answered', token: 1, text: 'old' })).toBe(next);
    expect(nextChatState(next, { type: 'failed', token: 1, problem: 'stopped' })).toBe(next);
  });

  it('lets the new chat answer normally', () => {
    const next = run(
      [
        { type: 'reset' },
        { type: 'send', message: 'fresh' },
        { type: 'piece', token: 3, piece: 'Hi' },
        { type: 'answered', token: 3, text: 'Hi!' },
      ],
      streaming,
    );
    expect(next).toEqual({ phase: 'done', token: 3, message: 'fresh', text: 'Hi!' });
  });

  it('is not a new send for startedSend, and draws nothing', () => {
    const idle = nextChatState(streaming, { type: 'reset' });
    expect(startedSend(streaming, idle)).toBe(false);
    expect(chatView(idle).stoppable).toBe(false);
    expect(chatView(idle).answer).toBeUndefined();
  });
});

describe('freshChat', () => {
  it('passes a usable view on', () => {
    const view = { available: true, entries: [], learned: ['likes tea'] };
    expect(freshChat(view)).toBe(view);
  });

  it.each([
    ['nothing (the sender was refused)', undefined],
    ['a view without its lists', { available: true }],
  ])('treats %s as a failed new chat', (_name, reply) => {
    expect(freshChat(reply as never)).toBeUndefined();
  });

  it('says what went wrong in a short line', () => {
    expect(NEW_CHAT_FAILED_TEXT).toBe("Couldn't start a new chat.");
  });
});
