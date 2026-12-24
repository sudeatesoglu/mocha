import { CHAT_PROBLEM_TEXTS, type ChatProblem } from '../shared/chat.ts';

/**
 * Where one chat message is on its way (ADR-0013). A small state machine
 * kept apart from the page, so every rule can be tested without a DOM:
 * the page sends events in and draws whatever `chatView` says.
 */
export type ChatSendState =
  | { phase: 'idle' }
  | { phase: 'thinking'; message: string }
  | { phase: 'streaming'; message: string; text: string }
  | { phase: 'done'; message: string; text: string }
  | { phase: 'failed'; message: string; problem: ChatProblem };

export type ChatSendEvent =
  | { type: 'send'; message: string }
  | { type: 'retry' }
  | { type: 'piece'; piece: string }
  | { type: 'answered'; text: string }
  | { type: 'failed'; problem: ChatProblem };

export const CHAT_IDLE: ChatSendState = { phase: 'idle' };

/** What the bubble says until the first piece of the answer arrives. */
export const THINKING_TEXT = 'Mocha is thinking…';

const waiting = (state: ChatSendState) => state.phase === 'thinking' || state.phase === 'streaming';

/**
 * The next state. Events that make no sense now (a second send while one is
 * on its way, a stray piece after the answer) leave the state as it is.
 */
export function nextChatState(state: ChatSendState, event: ChatSendEvent): ChatSendState {
  switch (event.type) {
    case 'send': {
      const message = event.message.trim();
      if (waiting(state) || !message) return state;
      return { phase: 'thinking', message };
    }
    case 'retry':
      return state.phase === 'failed' && state.problem !== 'off'
        ? { phase: 'thinking', message: state.message }
        : state;
    case 'piece':
      if (state.phase === 'thinking') {
        // An empty piece says nothing yet: keep thinking.
        return event.piece
          ? { phase: 'streaming', message: state.message, text: event.piece }
          : state;
      }
      return state.phase === 'streaming' ? { ...state, text: state.text + event.piece } : state;
    case 'answered':
      return waiting(state) ? { phase: 'done', message: state.message, text: event.text } : state;
    case 'failed':
      return waiting(state)
        ? { phase: 'failed', message: state.message, problem: event.problem }
        : state;
  }
}

/** What the page shows for a state. */
export interface ChatSendView {
  /** The input and Send are locked while an answer is on its way. */
  locked: boolean;
  /** The text of the answer bubble, or undefined when there is none. */
  answer: string | undefined;
  /** Whether the bubble is the "thinking" placeholder (no model text yet). */
  thinking: boolean;
  /** The plain line for the status area (polite live region). */
  status: string;
  /** Whether the Retry button shows. */
  canRetry: boolean;
}

export function chatView(state: ChatSendState): ChatSendView {
  switch (state.phase) {
    case 'thinking':
      return {
        locked: true,
        answer: THINKING_TEXT,
        thinking: true,
        status: THINKING_TEXT,
        canRetry: false,
      };
    case 'streaming':
      return { locked: true, answer: state.text, thinking: false, status: '', canRetry: false };
    case 'done':
      return { locked: false, answer: state.text, thinking: false, status: '', canRetry: false };
    case 'failed':
      return {
        locked: false,
        answer: undefined,
        thinking: false,
        status: CHAT_PROBLEM_TEXTS[state.problem],
        // Retrying cannot help while the chat is switched off.
        canRetry: state.problem !== 'off',
      };
    case 'idle':
      return { locked: false, answer: undefined, thinking: false, status: '', canRetry: false };
  }
}

/**
 * What the input holds after a failure: the message that was sent, unless
 * the user has typed something new since.
 */
export function inputAfterFailure(state: ChatSendState, typed: string): string {
  return state.phase === 'failed' && typed.trim() === '' ? state.message : typed;
}

/** What the input holds after Retry: cleared if it is the message being resent. */
export function inputAfterRetry(message: string, typed: string): string {
  return typed.trim() === message ? '' : typed;
}
