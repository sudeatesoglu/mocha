import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IpcChannel } from '../../shared/ipc-channels.ts';
import { registerChatHandlers } from './register-chat-handlers.ts';

type Handler = (event: unknown, payload?: unknown) => unknown;
const ipc = vi.hoisted(() => ({ handlers: new Map<string, Handler>() }));
vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, handler: Handler) => ipc.handlers.set(channel, handler),
  },
}));

const TRUSTED = 'app://mocha/tower.html';
const PAST = [
  {
    id: 3,
    startedAt: 1,
    endedAt: null,
    open: false,
    summary: 'About Rust.',
    turns: 2,
    opening: null,
  },
];
const MEMORIES = [{ id: 1, text: 'Is learning Rust', pinned: false }];

describe('registerChatHandlers', () => {
  const tower = { send: vi.fn(), isDestroyed: vi.fn(() => false) };
  let release: () => void = () => {};
  const chat = {
    view: vi.fn(() => ({ available: true, entries: [], learned: [] })),
    chooseRemark: vi.fn(),
    send: vi.fn(async (_message: string, onText: (piece: string) => void) => {
      onText('Caw');
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return { ok: true as const, text: 'Caw!' };
    }),
    stop: vi.fn(() => true),
    newChat: vi.fn(() => ({ available: true, entries: [], learned: [] })),
    past: vi.fn(() => PAST),
    remove: vi.fn(() => 'deleted' as const),
    memories: vi.fn(() => MEMORIES),
    edit: vi.fn(() => true),
    pin: vi.fn(() => MEMORIES),
    forget: vi.fn(() => []),
    forgetEverything: vi.fn(),
    insight: vi.fn(() => ({ available: true })),
    writeInsight: vi.fn(async () => ({ ok: false as const, problem: 'quiet' as const })),
  };
  const logger = { warn: vi.fn() };
  const invoke = (channel: string, payload?: unknown, sender: unknown = tower, url = TRUSTED) =>
    ipc.handlers.get(channel)?.({ sender, senderFrame: { url } }, payload);

  beforeEach(() => {
    ipc.handlers.clear();
    vi.clearAllMocks();
    registerChatHandlers(() => tower, chat, [TRUSTED], logger);
  });

  it('opens the chat and lists memories', () => {
    expect(invoke(IpcChannel.TowerChat)).toEqual({ available: true, entries: [], learned: [] });
    expect(invoke(IpcChannel.TowerMemories)).toBe(MEMORIES);
  });

  it('streams the answer to the Tower, and answers one message at a time', async () => {
    const first = invoke(IpcChannel.TowerChatSend, 'hi') as Promise<unknown>;
    expect(await invoke(IpcChannel.TowerChatSend, 'again')).toEqual({ ok: false, problem: 'busy' });
    release();

    expect(await first).toEqual({ ok: true, text: 'Caw!' });
    expect(tower.send).toHaveBeenCalledWith(IpcChannel.TowerChatText, 'Caw');
    const next = invoke(IpcChannel.TowerChatSend, 'third') as Promise<unknown>;
    release();
    expect(await next).toEqual({ ok: true, text: 'Caw!' });
  });

  it('takes the remark into the chat, but not while an answer is being written', async () => {
    expect(invoke(IpcChannel.TowerAnswerRemark)).toEqual({
      available: true,
      entries: [],
      learned: [],
    });
    expect(chat.chooseRemark).toHaveBeenCalledOnce();

    const first = invoke(IpcChannel.TowerChatSend, 'hi') as Promise<unknown>;
    invoke(IpcChannel.TowerAnswerRemark);
    release();
    await first;

    expect(chat.chooseRemark).toHaveBeenCalledOnce();
  });

  it('chooses no remark for a payload or another sender', () => {
    invoke(IpcChannel.TowerAnswerRemark, 'A line of my own.');
    invoke(IpcChannel.TowerAnswerRemark, undefined, {});

    expect(chat.chooseRemark).not.toHaveBeenCalled();
  });

  it('lists the past chats and deletes one by its id', () => {
    expect(invoke(IpcChannel.TowerChatPast)).toBe(PAST);
    expect(invoke(IpcChannel.TowerChatDelete, 3)).toBe('deleted');
    expect(chat.remove).toHaveBeenCalledWith(3);
  });

  it('starts a new chat and gives the fresh view', async () => {
    expect(await invoke(IpcChannel.TowerChatNew)).toEqual({
      available: true,
      entries: [],
      learned: [],
    });
    expect(chat.newChat).toHaveBeenCalledTimes(1);
  });

  it('makes a new chat wait for the answer it stops, so the next message is not busy', async () => {
    const first = invoke(IpcChannel.TowerChatSend, 'hi') as Promise<unknown>;
    let settled = false;
    const fresh = (invoke(IpcChannel.TowerChatNew) as Promise<unknown>).then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(chat.newChat).toHaveBeenCalledTimes(1);
    expect(settled).toBe(false);

    release();
    await first;
    await fresh;
    expect(settled).toBe(true);
    const next = invoke(IpcChannel.TowerChatSend, 'again') as Promise<unknown>;
    release();
    expect(await next).toEqual({ ok: true, text: 'Caw!' });
  });

  it('survives an answer that failed while a new chat waited', async () => {
    chat.send.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      throw new Error('boom');
    });
    const first = invoke(IpcChannel.TowerChatSend, 'hi') as Promise<unknown>;
    const fresh = invoke(IpcChannel.TowerChatNew) as Promise<unknown>;
    release();

    await expect(first).rejects.toThrow('boom');
    expect(await fresh).toEqual({ available: true, entries: [], learned: [] });
  });

  it('stops the answer on request, even while one is being written', async () => {
    const first = invoke(IpcChannel.TowerChatSend, 'hi') as Promise<unknown>;

    expect(invoke(IpcChannel.TowerChatStop)).toBe(true);
    expect(chat.stop).toHaveBeenCalledTimes(1);
    release();
    await first;
  });

  it('sends no pieces to a closed Tower', async () => {
    tower.isDestroyed.mockReturnValueOnce(true);
    const reply = invoke(IpcChannel.TowerChatSend, 'hi') as Promise<unknown>;
    release();
    await reply;

    expect(tower.send).not.toHaveBeenCalled();
  });

  it('edits, pins and forgets one memory, and forgets everything', () => {
    expect(invoke(IpcChannel.TowerEditMemory, { id: 1, text: 'Is learning Go' })).toBe(true);
    expect(invoke(IpcChannel.TowerPinMemory, { id: 1, pinned: true })).toBe(MEMORIES);
    expect(invoke(IpcChannel.TowerForgetMemory, 1)).toEqual([]);
    invoke(IpcChannel.TowerForgetEverything);

    expect(chat.edit).toHaveBeenCalledWith(1, 'Is learning Go');
    expect(chat.pin).toHaveBeenCalledWith(1, true);
    expect(chat.forget).toHaveBeenCalledWith(1);
    expect(chat.forgetEverything).toHaveBeenCalled();
  });

  it('shows the weekly insight and asks for a new one', async () => {
    expect(invoke(IpcChannel.TowerInsight)).toEqual({ available: true });
    expect(await invoke(IpcChannel.TowerWriteInsight)).toEqual({ ok: false, problem: 'quiet' });
  });

  it.each([
    [IpcChannel.TowerInsight, 'now', undefined],
    [IpcChannel.TowerWriteInsight, { week: 1 }, { ok: false, problem: 'unavailable' }],
    [IpcChannel.TowerChatSend, '', { ok: false, problem: 'unavailable' }],
    [IpcChannel.TowerChatSend, 'x'.repeat(2_001), { ok: false, problem: 'unavailable' }],
    [IpcChannel.TowerEditMemory, { id: 1, text: 'x'.repeat(501) }, false],
    [IpcChannel.TowerEditMemory, { id: 0, text: 'ok' }, false],
    [IpcChannel.TowerPinMemory, { id: 1, pinned: 'yes' }, undefined],
    [IpcChannel.TowerForgetMemory, '1', undefined],
    [IpcChannel.TowerForgetEverything, 'now', undefined],
    [IpcChannel.TowerChatStop, { id: 1 }, false],
    [IpcChannel.TowerChatNew, { id: 1 }, undefined],
    [IpcChannel.TowerChatPast, { id: 1 }, undefined],
    [IpcChannel.TowerChatDelete, undefined, undefined],
    [IpcChannel.TowerChatDelete, '3', undefined],
    [IpcChannel.TowerChatDelete, 0, undefined],
    [IpcChannel.TowerChatDelete, -1, undefined],
    [IpcChannel.TowerChatDelete, 1.5, undefined],
    [IpcChannel.TowerChatDelete, Number.MAX_SAFE_INTEGER + 1, undefined],
    [IpcChannel.TowerChatDelete, { id: 3 }, undefined],
  ])('refuses a wrong payload on %s', async (channel, payload, answer) => {
    expect(await invoke(channel, payload)).toEqual(answer);
    for (const action of [
      chat.send,
      chat.stop,
      chat.newChat,
      chat.past,
      chat.remove,
      chat.edit,
      chat.pin,
      chat.forget,
      chat.forgetEverything,
      chat.insight,
      chat.writeInsight,
    ]) {
      expect(action).not.toHaveBeenCalled();
    }
  });

  it.each([
    [IpcChannel.TowerChat, undefined],
    [IpcChannel.TowerChatSend, 'hi'],
    [IpcChannel.TowerChatStop, undefined],
    [IpcChannel.TowerChatNew, undefined],
    [IpcChannel.TowerChatPast, undefined],
    [IpcChannel.TowerChatDelete, 3],
    [IpcChannel.TowerMemories, undefined],
    [IpcChannel.TowerEditMemory, { id: 1, text: 'x' }],
    [IpcChannel.TowerPinMemory, { id: 1, pinned: true }],
    [IpcChannel.TowerForgetMemory, 1],
    [IpcChannel.TowerForgetEverything, undefined],
    [IpcChannel.TowerInsight, undefined],
    [IpcChannel.TowerWriteInsight, undefined],
  ])('answers %s only to the open Tower, on its own page', async (channel, payload) => {
    expect(await invoke(channel, payload, { id: 9 })).toBeUndefined();
    await invoke(channel, payload, tower, 'https://evil.example/');

    for (const action of [
      chat.view,
      chat.send,
      chat.stop,
      chat.newChat,
      chat.past,
      chat.remove,
      chat.memories,
      chat.edit,
      chat.pin,
      chat.forget,
      chat.forgetEverything,
      chat.insight,
      chat.writeInsight,
    ]) {
      expect(action).not.toHaveBeenCalled();
    }
  });
});
