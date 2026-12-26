import { CHAT_PROBLEM_TEXTS, type ChatProblem, type ChatView } from '../shared/chat.ts';

/**
 * Where one chat message is on its way (ADR-0013). A small state machine
 * kept apart from the page, so every rule can be tested without a DOM:
 * the page sends events in and draws whatever `chatView` says.
 */
export type ChatSendState =
  | { phase: 'idle'; token: number }
  | { phase: 'thinking'; token: number; message: string }
  | { phase: 'streaming'; token: number; message: string; text: string }
  | { phase: 'done'; token: number; message: string; text: string }
  | { phase: 'failed'; token: number; message: string; problem: ChatProblem }
  /** The user stopped the answer. `text` is what had arrived ('' if nothing). */
  | { phase: 'stopped'; token: number; message: string; text: string };

/**
 * Every send (and every retry) gets the next token. The answer's events carry
 * the token of the send they belong to, so a late callback of an old send can
 * never write into a newer one.
 */
export type ChatSendEvent =
  | { type: 'send'; message: string }
  | { type: 'retry' }
  | { type: 'piece'; token: number; piece: string }
  | { type: 'answered'; token: number; text: string }
  | { type: 'failed'; token: number; problem: ChatProblem }
  | { type: 'stop'; token: number }
  /** The user started a new chat: whatever was on its way no longer counts. */
  | { type: 'reset' };

export const CHAT_IDLE: ChatSendState = { phase: 'idle', token: 0 };

/** What the bubble says until the first piece of the answer arrives. */
export const THINKING_TEXT = 'Mocha is thinking…';

const waiting = (
  state: ChatSendState,
): state is Extract<ChatSendState, { phase: 'thinking' | 'streaming' }> =>
  state.phase === 'thinking' || state.phase === 'streaming';

/** The stopped state of an answer that is on its way, keeping what arrived. */
const stoppedFrom = (
  state: Extract<ChatSendState, { phase: 'thinking' | 'streaming' }>,
): ChatSendState => ({
  phase: 'stopped',
  token: state.token,
  message: state.message,
  text: state.phase === 'streaming' ? state.text : '',
});

/**
 * The next state. Events that make no sense now (a second send while one is
 * on its way, a stray piece after the answer) leave the state as it is.
 */
export function nextChatState(state: ChatSendState, event: ChatSendEvent): ChatSendState {
  switch (event.type) {
    case 'send': {
      const message = event.message.trim();
      if (waiting(state) || !message) return state;
      return { phase: 'thinking', token: state.token + 1, message };
    }
    case 'retry':
      return (state.phase === 'failed' && state.problem !== 'off') || state.phase === 'stopped'
        ? { phase: 'thinking', token: state.token + 1, message: state.message }
        : state;
    case 'piece':
      if (event.token !== state.token) return state;
      if (state.phase === 'thinking') {
        // An empty piece says nothing yet: keep thinking.
        return event.piece ? { ...state, phase: 'streaming', text: event.piece } : state;
      }
      return state.phase === 'streaming' ? { ...state, text: state.text + event.piece } : state;
    case 'answered':
      return waiting(state) && event.token === state.token
        ? { phase: 'done', token: state.token, message: state.message, text: event.text }
        : state;
    case 'failed':
      if (!waiting(state) || event.token !== state.token) return state;
      // Main's "stopped" and the user's stop click can arrive in either order;
      // both end in the same state.
      return event.problem === 'stopped'
        ? stoppedFrom(state)
        : { phase: 'failed', token: state.token, message: state.message, problem: event.problem };
    case 'reset':
      // A new token, so every late event of the chat that is over is ignored.
      return { phase: 'idle', token: state.token + 1 };
    case 'stop':
      return waiting(state) && event.token === state.token ? stoppedFrom(state) : state;
  }
}

/**
 * Whether an event started a new send. A send during a wait keeps the same
 * state and token, so only a new token means a message is really on its way.
 */
export function startedSend(before: ChatSendState, after: ChatSendState): boolean {
  return after.phase === 'thinking' && after.token !== before.token;
}

/**
 * Whether an event really moved the state (the token matched and the phase
 * allowed it). Whoever draws the result does it only then, so a late reply of
 * an old send, or the second of two completions, never touches the page.
 */
export function applied(before: ChatSendState, after: ChatSendState): boolean {
  return before !== after;
}

/**
 * Whether the bubbles of the message leave the log and the message goes back
 * into the input: after a failure, and after a stop before any text arrived.
 * A stopped partial answer stays where it is.
 */
export function dropsBubbles(
  state: ChatSendState,
): state is Extract<ChatSendState, { phase: 'failed' | 'stopped' }> {
  return state.phase === 'failed' || (state.phase === 'stopped' && state.text === '');
}

/**
 * The state when the chat is opened again. An answer still on its way keeps
 * its state (and the input stays locked); anything else starts fresh, with
 * the token kept so late callbacks of old sends stay ignored.
 */
export function reopenedChatState(state: ChatSendState): ChatSendState {
  return waiting(state) ? state : { phase: 'idle', token: state.token };
}

/**
 * The two bubbles of a message still on its way. The stored history does not
 * hold it yet, so reopening the chat draws them again from the state.
 */
export function pendingBubbles(state: ChatSendState): { user: string; answer: string } | undefined {
  if (!waiting(state)) return undefined;
  return { user: state.message, answer: state.phase === 'thinking' ? THINKING_TEXT : state.text };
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
  /** Whether Send turns into Stop: an answer is on its way. */
  stoppable: boolean;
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
        stoppable: true,
      };
    case 'streaming':
      return {
        locked: true,
        answer: state.text,
        thinking: false,
        status: '',
        canRetry: false,
        stoppable: true,
      };
    case 'done':
      return {
        locked: false,
        answer: state.text,
        thinking: false,
        status: '',
        canRetry: false,
        stoppable: false,
      };
    case 'failed':
      return {
        locked: false,
        answer: undefined,
        thinking: false,
        status: CHAT_PROBLEM_TEXTS[state.problem],
        // Retrying cannot help while the chat is switched off.
        canRetry: state.problem !== 'off',
        stoppable: false,
      };
    case 'stopped':
      return {
        locked: false,
        answer: state.text || undefined,
        thinking: false,
        status: CHAT_PROBLEM_TEXTS.stopped,
        canRetry: true,
        stoppable: false,
      };
    case 'idle':
      return {
        locked: false,
        answer: undefined,
        thinking: false,
        status: '',
        canRetry: false,
        stoppable: false,
      };
  }
}

/**
 * What the input holds after a failure or an early stop: the message that was sent, unless
 * the user has typed something new since.
 */
export function inputAfterFailure(state: ChatSendState, typed: string): string {
  return dropsBubbles(state) && typed.trim() === '' ? state.message : typed;
}

/** What the input holds after Retry: cleared if it is the message being resent. */
export function inputAfterRetry(message: string, typed: string): string {
  return typed.trim() === message ? '' : typed;
}

/** The parts of a key press that decide between sending and a new line. */
export interface ChatKey {
  key: string;
  shiftKey: boolean;
  /** True while an input method (IME) is composing text: Enter then confirms the text. */
  isComposing: boolean;
}

/**
 * Whether this key press sends the message. Enter sends; Shift+Enter is a new line; Enter while
 * an input method is composing only confirms the composition. Some browsers report the
 * confirming Enter with keyCode 229 and `isComposing` already false, so that counts too.
 */
export function sendsOnKey(press: ChatKey & { keyCode?: number }): boolean {
  return press.key === 'Enter' && !press.shiftKey && !press.isComposing && press.keyCode !== 229;
}

/**
 * The "Mocha remembered" note keeps what it showed: memories seen on a later open of the chat are
 * added, never swapped in, because main only reports a memory the first time.
 */
export function rememberedAfter(shown: readonly string[], fresh: readonly string[]): string[] {
  return [...shown, ...fresh.filter((text) => !shown.includes(text))];
}

/** The note's text, or undefined when nothing was remembered. */
export function rememberedNote(remembered: readonly string[]): string | undefined {
  return remembered.length === 0 ? undefined : `Mocha remembered: ${remembered.join('; ')}`;
}

/** What the status line says when a new chat could not be started. */
export const NEW_CHAT_FAILED_TEXT = "Couldn't start a new chat.";

/**
 * What a new chat gives back: main's fresh view, or nothing usable (the call
 * failed, or main refused the sender and answered nothing).
 */
export function freshChat(view: ChatView | undefined): ChatView | undefined {
  return view && Array.isArray(view.entries) && Array.isArray(view.learned) ? view : undefined;
}
