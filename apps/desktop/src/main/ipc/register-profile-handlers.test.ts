import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IpcChannel } from '../../shared/ipc-channels.ts';
import type { ProfileView } from '../../shared/profile.ts';
import { registerProfileHandlers } from './register-profile-handlers.ts';

type Handler = (event: unknown, payload?: unknown) => unknown;
const ipc = vi.hoisted(() => ({ handlers: new Map<string, Handler>() }));
vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, handler: Handler) => ipc.handlers.set(channel, handler),
  },
}));

const TRUSTED = 'app://mocha/tower.html';
const VIEW: ProfileView = {
  addressAs: { id: 'a', value: 'Jane', source: 'chat', pinned: false },
  interests: [],
  currentProjects: [],
  dislikes: [],
  building: true,
};

describe('registerProfileHandlers', () => {
  const tower = {};
  const profile = {
    view: vi.fn(() => VIEW),
    edit: vi.fn(() => ({ ok: true as const, view: VIEW })),
    pin: vi.fn(() => ({ ok: true as const, view: VIEW })),
    remove: vi.fn(() => ({ ok: true as const, view: VIEW })),
    clear: vi.fn(() => VIEW),
  };
  const logger = { warn: vi.fn() };
  const invoke = (channel: string, payload?: unknown, sender: unknown = tower, url = TRUSTED) =>
    ipc.handlers.get(channel)?.({ sender, senderFrame: { url } }, payload);

  beforeEach(() => {
    ipc.handlers.clear();
    vi.clearAllMocks();
    registerProfileHandlers(() => tower, profile, [TRUSTED], logger);
  });

  it('gives the profile, and every change reaches the profile once', () => {
    expect(invoke(IpcChannel.TowerProfile)).toBe(VIEW);
    expect(invoke(IpcChannel.TowerProfileEdit, { id: 'a', value: 'Jay' })).toEqual({
      ok: true,
      view: VIEW,
    });
    expect(profile.edit).toHaveBeenCalledWith('a', 'Jay');
    invoke(IpcChannel.TowerProfilePin, { id: 'a', pinned: true });
    expect(profile.pin).toHaveBeenCalledWith('a', true);
    invoke(IpcChannel.TowerProfileDelete, 'a');
    expect(profile.remove).toHaveBeenCalledWith('a');
    expect(invoke(IpcChannel.TowerProfileClear)).toBe(VIEW);
    expect(profile.clear).toHaveBeenCalledTimes(1);
  });

  it('trims the text of an edit before it is checked', () => {
    invoke(IpcChannel.TowerProfileEdit, { id: 'a', value: '  Jay  ' });
    expect(profile.edit).toHaveBeenCalledWith('a', 'Jay');
  });

  it('refuses every channel for a sender that is not the open Tower', () => {
    const other = {};
    for (const [channel, payload] of [
      [IpcChannel.TowerProfile, undefined],
      [IpcChannel.TowerProfileEdit, { id: 'a', value: 'Jay' }],
      [IpcChannel.TowerProfilePin, { id: 'a', pinned: true }],
      [IpcChannel.TowerProfileDelete, 'a'],
      [IpcChannel.TowerProfileClear, undefined],
    ] as const) {
      expect(invoke(channel, payload, other)).toBeUndefined();
    }
    ipc.handlers.clear();
    registerProfileHandlers(() => undefined, profile, [TRUSTED], logger);
    expect(invoke(IpcChannel.TowerProfile, undefined, undefined)).toBeUndefined();
    expect(profile.view).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledTimes(6);
  });

  it('refuses every channel from a page that is not the Tower page', () => {
    for (const url of [
      'app://mocha/settings.html',
      'app://mocha/index.html',
      'file:///tmp/tower.html',
      'https://example.com/tower.html',
      '',
    ]) {
      expect(invoke(IpcChannel.TowerProfile, undefined, tower, url)).toBeUndefined();
      expect(invoke(IpcChannel.TowerProfileClear, undefined, tower, url)).toBeUndefined();
      expect(invoke(IpcChannel.TowerProfileDelete, 'a', tower, url)).toBeUndefined();
    }
    expect(profile.view).not.toHaveBeenCalled();
    expect(profile.clear).not.toHaveBeenCalled();
    expect(profile.remove).not.toHaveBeenCalled();
  });

  it('refuses a payload that is not what the channel takes', () => {
    const bad: [string, unknown][] = [
      [IpcChannel.TowerProfile, 'x'],
      [IpcChannel.TowerProfileClear, { all: true }],
      [IpcChannel.TowerProfileEdit, { id: 'a', value: 'x'.repeat(121) }],
      [IpcChannel.TowerProfileEdit, { id: 'a', value: '   ' }],
      [IpcChannel.TowerProfileEdit, { id: '', value: 'Jay' }],
      [IpcChannel.TowerProfileEdit, { id: 'a'.repeat(65), value: 'Jay' }],
      [IpcChannel.TowerProfileEdit, { id: 'a', value: 'Jay', pinned: false }],
      [IpcChannel.TowerProfileEdit, { value: 'Jay' }],
      [IpcChannel.TowerProfileEdit, 'Jay'],
      [IpcChannel.TowerProfilePin, { id: 'a' }],
      [IpcChannel.TowerProfilePin, { id: 'a', pinned: 'yes' }],
      [IpcChannel.TowerProfilePin, { id: 5, pinned: true }],
      [IpcChannel.TowerProfileDelete, ''],
      [IpcChannel.TowerProfileDelete, 7],
      [IpcChannel.TowerProfileDelete, { id: 'a' }],
    ];
    for (const [channel, payload] of bad) expect(invoke(channel, payload)).toBeUndefined();
    expect(profile.view).not.toHaveBeenCalled();
    expect(profile.edit).not.toHaveBeenCalled();
    expect(profile.pin).not.toHaveBeenCalled();
    expect(profile.remove).not.toHaveBeenCalled();
    expect(profile.clear).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledTimes(bad.length);
  });
});
