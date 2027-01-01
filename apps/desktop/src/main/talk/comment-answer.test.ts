import { describe, expect, it, vi } from 'vitest';
import { createChatOpener, createCommentAnswer } from './comment-answer.ts';
import { createSaidLately, SAID_LATELY_MS } from './said-lately.ts';

function setup() {
  const world = { now: 0, on: true, answering: false };
  const said = createSaidLately(() => world.now);
  const deps = {
    choose: vi.fn((line) => {
      said.choose(line);
    }),
    close: vi.fn(),
    openChat: vi.fn(),
  };
  const answer = createCommentAnswer({
    eligible: (line) => world.on && !world.answering && said.canAnswer(line),
    ...deps,
  });
  const bubble = { setIgnoreMouseEvents: vi.fn(), show: vi.fn() };
  /** A bubble that opened and loaded, saying a line Mocha holds. */
  const shown = (text = 'A fine lamp.') => {
    const line = said.add(text);
    answer.opened(bubble, line);
    answer.show();
    return line;
  };
  const mouse = () => bubble.setIgnoreMouseEvents.mock.lastCall;
  return { world, said, answer, bubble, deps, shown, mouse };
}

describe('a bubble that may be answered', () => {
  it('is click-through until the pointer is on it', () => {
    const { answer, bubble, shown, mouse } = setup();
    shown();

    expect(bubble.show).toHaveBeenLastCalledWith(true);
    expect(mouse()).toEqual([true, { forward: true }]);
    answer.pointer(true);
    expect(mouse()).toEqual([false, { forward: true }]);
    answer.pointer(false);
    expect(mouse()).toEqual([true, { forward: true }]);
  });

  it('opens the chat on its own line, not the newest', () => {
    const { answer, said, deps, shown } = setup();
    const line = shown('One.');
    said.add('Two.');

    answer.click();

    expect(deps.choose).toHaveBeenCalledExactlyOnceWith(line);
    expect(said.pending()).toBe('One.');
    expect(deps.close).toHaveBeenCalledOnce();
    expect(deps.openChat).toHaveBeenCalledOnce();
  });

  it('counts a double click once', () => {
    const { answer, deps, shown } = setup();
    shown();

    answer.click();
    answer.click();

    expect(deps.openChat).toHaveBeenCalledOnce();
  });
});

describe('a bubble that may not be answered', () => {
  it.each<[string, (world: ReturnType<typeof setup>['world']) => void]>([
    ['the chat may not see browsing', (world) => (world.on = false)],
    ['an answer is being written', (world) => (world.answering = true)],
    ['its line is too old', (world) => (world.now += SAID_LATELY_MS)],
  ])('stays click-through while %s', (_name, change) => {
    const { world, answer, bubble, deps, mouse } = setup();
    const said = createSaidLately(() => 0);
    const line = said.add('Never held here.');
    change(world);

    answer.opened(bubble, line);
    answer.show();
    answer.pointer(true);
    answer.click();

    expect(bubble.show).toHaveBeenLastCalledWith(false);
    expect(mouse()).toEqual([true]);
    expect(deps.openChat).not.toHaveBeenCalled();
  });

  it('is one with nothing to answer, such as the insight news', () => {
    const { answer, bubble, deps, mouse } = setup();

    answer.opened(bubble, undefined);
    answer.show();
    answer.click();

    expect(mouse()).toEqual([true]);
    expect(deps.openChat).not.toHaveBeenCalled();
  });

  it.each<[string, (s: ReturnType<typeof setup>) => void]>([
    ['its line is forgotten', ({ said }) => said.clear()],
    ['an answer starts', ({ world }) => (world.answering = true)],
    ['the chat is switched off', ({ world }) => (world.on = false)],
  ])('goes back to click-through when %s while it shows', (_name, change) => {
    const s = setup();
    s.shown();
    s.answer.pointer(true);

    change(s);
    s.answer.refresh();

    expect(s.bubble.show).toHaveBeenLastCalledWith(false);
    expect(s.mouse()).toEqual([true]);
  });

  it('chooses nothing when the line was forgotten just before the click', () => {
    const { answer, said, deps, shown, mouse } = setup();
    shown();
    answer.pointer(true);
    said.clear();

    answer.click();

    expect(deps.choose).not.toHaveBeenCalled();
    expect(deps.openChat).not.toHaveBeenCalled();
    expect(mouse()).toEqual([true]);
  });
});

describe('the bubble going away', () => {
  it('leaves nothing to click', () => {
    const { answer, bubble, deps, shown } = setup();
    shown();

    answer.closed(bubble);
    answer.click();
    answer.show();
    answer.refresh();

    expect(deps.openChat).not.toHaveBeenCalled();
    expect(bubble.show).toHaveBeenCalledOnce();
  });

  it('does not take a newer bubble with it', () => {
    const { answer, said, deps, shown } = setup();
    shown();
    const newer = { setIgnoreMouseEvents: vi.fn(), show: vi.fn() };
    answer.opened(newer, said.add('Newer.'));

    answer.closed({ setIgnoreMouseEvents: vi.fn(), show: vi.fn() });
    answer.click();

    expect(deps.openChat).toHaveBeenCalledOnce();
  });
});

describe('createChatOpener', () => {
  const opener = () => {
    const world: { tower: object | undefined } = { tower: undefined };
    const send = vi.fn();
    return { world, send, chat: createChatOpener(() => world.tower, send) };
  };

  it('waits for a Tower that is still loading', () => {
    const { world, send, chat } = opener();
    world.tower = {};

    chat.open();
    expect(send).not.toHaveBeenCalled();
    chat.ready();

    expect(send).toHaveBeenCalledExactlyOnceWith(world.tower);
  });

  it('tells a Tower that already listens at once', () => {
    const { world, send, chat } = opener();
    world.tower = {};
    chat.ready();
    expect(send).not.toHaveBeenCalled();

    chat.open();

    expect(send).toHaveBeenCalledExactlyOnceWith(world.tower);
  });

  it('forgets a wish for a Tower that closed before it listened', () => {
    const { world, send, chat } = opener();
    world.tower = {};
    chat.open();

    world.tower = {};
    chat.ready();

    expect(send).not.toHaveBeenCalled();
  });

  it('does nothing without a Tower', () => {
    const { send, chat } = opener();

    chat.open();
    chat.ready();

    expect(send).not.toHaveBeenCalled();
  });
});
