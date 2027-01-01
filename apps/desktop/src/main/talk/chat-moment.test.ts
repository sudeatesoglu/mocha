import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { type AiSettings, DEFAULT_AI } from '../ai/ai-settings.ts';
import { chatSeesBrowsing, createChatMoment, forgetWhenAway } from './chat-moment.ts';
import { createSaidLately } from './said-lately.ts';

const settings = (browsing: boolean, changes: Partial<AiSettings> = {}): AiSettings => ({
  ...DEFAULT_AI,
  provider: 'local',
  features: { ...DEFAULT_AI.features, chat: true, chatBrowsing: browsing },
  ...changes,
});
const ON = settings(true);
const OFF = settings(false);
const NO_MODEL = settings(true, { provider: 'off' });
const NO_CHAT = settings(true, { features: { ...ON.features, chat: false } });

function setup(ai: AiSettings) {
  const said = createSaidLately(() => 0);
  const world = { ai };
  const chat = createChatMoment({
    ai: () => world.ai,
    said,
    phase: () => 'focusing',
    tired: () => true,
  });
  said.add('A fine lamp.');
  return { said, world, chat };
}

describe('the chat’s moment', () => {
  it('has what Mocha does and said while the chat may see browsing', () => {
    expect(setup(ON).chat.moment()).toEqual({
      doing: 'focus',
      tired: true,
      saidLately: ['A fine lamp.'],
    });
  });

  it.each([
    ['the browsing switch is off', OFF],
    ['AI is off', NO_MODEL],
    ['the chat is off', NO_CHAT],
  ])('has nothing Mocha said when %s', (_name, ai) => {
    expect(chatSeesBrowsing(ai)).toBe(false);
    expect(setup(ai).chat.moment()).toEqual({ doing: 'focus', tired: true });
  });

  it.each([
    ['on to off', ON, OFF],
    ['off to on', OFF, ON],
    ['on to no model', ON, NO_MODEL],
    ['chat off to on', NO_CHAT, ON],
  ])('forgets when the switches go %s', (_name, before, after) => {
    const { said, chat } = setup(before);

    chat.aiChanged(before, after);

    expect(said.list()).toEqual([]);
  });

  it('keeps it when a change does not touch what the chat sees', () => {
    const { said, chat } = setup(ON);

    chat.aiChanged(ON, settings(true, { provider: 'claude' }));

    expect(said.list()).toEqual(['A fine lamp.']);
  });

  it('never shares a line made before the switch went on', () => {
    const { said, world, chat } = setup(OFF);
    const stillWriting = said.later();

    chat.aiChanged(OFF, ON);
    world.ai = ON;
    stillWriting('Written before.');

    expect(chat.moment().saidLately).toEqual([]);
  });

  it('forgets when a browser detail is switched off, not on', () => {
    const { said, chat } = setup(ON);

    chat.capabilityChanged(true);
    expect(said.list()).toEqual(['A fine lamp.']);
    chat.capabilityChanged(false);
    expect(said.list()).toEqual([]);
  });
});

describe('forgetWhenAway', () => {
  function listen() {
    const power = new EventEmitter();
    let paused: (paused: boolean) => void = () => {};
    const markAway = vi.fn();
    const forget = vi.fn();
    const stop = forgetWhenAway({
      power,
      pause: {
        onChange: (listener) => {
          paused = listener;
        },
      },
      markAway,
      forget,
    });
    return { power, pause: (value: boolean) => paused(value), markAway, forget, stop };
  }

  it.each(['suspend', 'lock-screen'])('forgets on %s, and marks the user away', (event) => {
    const { power, markAway, forget } = listen();

    power.emit(event);

    expect(forget).toHaveBeenCalledOnce();
    expect(markAway).toHaveBeenCalledOnce();
  });

  it('forgets on a pause, not on resuming', () => {
    const { pause, forget, markAway } = listen();

    pause(false);
    expect(forget).not.toHaveBeenCalled();
    pause(true);
    expect(forget).toHaveBeenCalledOnce();
    expect(markAway).not.toHaveBeenCalled();
  });

  it('stops listening to power events', () => {
    const { power, forget, stop } = listen();

    stop();
    power.emit('suspend');
    power.emit('lock-screen');

    expect(forget).not.toHaveBeenCalled();
  });
});

describe('the remark waiting for an answer', () => {
  function chosen() {
    const world = setup(ON);
    expect(world.chat.chooseRemark()).toBe(true);
    expect(world.said.pending()).toBe('A fine lamp.');
    return world;
  }

  it('is offered only while the chat may see browsing', () => {
    expect(setup(ON).chat.canAnswer()).toBe(true);
    for (const ai of [OFF, NO_MODEL, NO_CHAT]) {
      const { chat, said } = setup(ai);
      expect(chat.canAnswer()).toBe(false);
      expect(chat.chooseRemark()).toBe(false);
      expect(said.pending()).toBeUndefined();
    }
  });

  it.each([
    ['on to off', ON, OFF],
    ['off to on', OFF, ON],
  ])('is forgotten when the switches go %s', (_name, before, after) => {
    const { said, chat } = chosen();

    chat.aiChanged(before, after);

    expect(said.pending()).toBeUndefined();
  });

  it('can be a line that is named, under the same rule', () => {
    const { said, chat } = setup(ON);
    const line = said.add('An older one.');
    said.add('A newer one.');

    expect(chat.canAnswer(line)).toBe(true);
    expect(chat.chooseRemark(line)).toBe(true);
    expect(said.pending()).toBe('An older one.');
    expect(setup(OFF).chat.canAnswer(line)).toBe(false);
  });

  it('is forgotten when a browser detail is switched off', () => {
    const { said, chat } = chosen();

    chat.capabilityChanged(false);

    expect(said.pending()).toBeUndefined();
  });

  it.each(['pause', 'suspend', 'lock-screen'])('is forgotten on %s', (event) => {
    const { said } = chosen();
    const power = new EventEmitter();
    let pause: (paused: boolean) => void = () => {};
    forgetWhenAway({
      power,
      pause: {
        onChange: (listener) => {
          pause = listener;
        },
      },
      markAway: () => {},
      forget: () => said.clear(),
    });

    if (event === 'pause') pause(true);
    else power.emit(event);

    expect(said.pending()).toBeUndefined();
  });
});
