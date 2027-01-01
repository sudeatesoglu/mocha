import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IpcChannel } from '../../shared/ipc-channels.ts';
import { registerCommentHandlers } from './register-comment-handlers.ts';

type Handler = (event: unknown, payload?: unknown) => unknown;
const ipc = vi.hoisted(() => ({ handlers: new Map<string, Handler>() }));
vi.mock('electron', () => ({
  ipcMain: { on: (channel: string, handler: Handler) => ipc.handlers.set(channel, handler) },
}));

const TRUSTED = 'app://mocha/comment.html';
const bubble = { id: 7 };

describe('registerCommentHandlers', () => {
  const handlers = { pointer: vi.fn(), answer: vi.fn() };
  const logger = { warn: vi.fn() };
  let current: unknown;

  const send = (channel: string, payload?: unknown, sender: unknown = bubble, url = TRUSTED) =>
    ipc.handlers.get(channel)?.({ sender, senderFrame: { url } }, payload);

  beforeEach(() => {
    ipc.handlers.clear();
    vi.clearAllMocks();
    current = bubble;
    registerCommentHandlers(() => current, handlers, [TRUSTED], logger);
  });

  it('passes on the pointer and a click without a payload', () => {
    send(IpcChannel.CommentPointer, true);
    send(IpcChannel.CommentAnswer);

    expect(handlers.pointer).toHaveBeenCalledExactlyOnceWith(true);
    expect(handlers.answer).toHaveBeenCalledOnce();
  });

  it.each([
    ['a line sent with the click', IpcChannel.CommentAnswer, 'Say this instead.'],
    ['a pointer that is not a yes or no', IpcChannel.CommentPointer, 1],
  ])('rejects %s', (_case, channel, payload) => {
    send(channel, payload);

    expect(handlers.pointer).not.toHaveBeenCalled();
    expect(handlers.answer).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledOnce();
  });

  it('rejects other windows, a closed bubble and a page that navigated away', () => {
    send(IpcChannel.CommentAnswer, undefined, { id: 1 });
    send(IpcChannel.CommentAnswer, undefined, bubble, 'https://example.com/');
    current = undefined;
    send(IpcChannel.CommentAnswer);

    expect(handlers.answer).not.toHaveBeenCalled();
  });
});
