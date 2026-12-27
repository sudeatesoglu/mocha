import { describe, expect, it, vi } from 'vitest';
import { createAiAccess } from './ai-access.ts';
import { type AiSettings, DEFAULT_AI } from './ai-settings.ts';
import { createKeyStore } from './key-store.ts';

const KEY = 'sk-ant-api03-0123456789abcdefghijKLMN';

function setup(available = true, models: string[] | null = ['llama3.2:latest']) {
  // The keychain, counting every call: each one can show a system prompt.
  const calls = { available: 0, encrypt: 0, decrypt: 0 };
  const keys = createKeyStore({
    isEncryptionAvailable: () => {
      calls.available++;
      return available;
    },
    encryptString: (text) => {
      calls.encrypt++;
      return Buffer.from(text, 'utf8');
    },
    decryptString: (encrypted) => {
      calls.decrypt++;
      return encrypted.toString('utf8');
    },
  });
  let ai: AiSettings = DEFAULT_AI;
  const forgetEverything = vi.fn();
  const access = createAiAccess({
    ai: () => ai,
    setAi: (next) => {
      ai = next;
    },
    keys,
    localModels: async () => models,
    tryIt: async () => ({ ok: true, text: 'hi' }),
    forgetEverything,
  });
  return { access, calls, keys, forgetEverything, ai: () => ai };
}

const none = { available: 0, encrypt: 0, decrypt: 0 };

describe('createAiAccess', () => {
  it('builds the view, changes a setting and forgets a key without touching the keychain', async () => {
    const t = setup();

    const view = await t.access.view();
    await t.access.change({ change: 'provider', provider: 'local' });
    await t.access.change({ change: 'feature', feature: 'chat', enabled: true });
    await t.access.forgetKey();

    expect(view.localModels).toEqual(['llama3.2:latest']);
    expect(t.ai().provider).toBe('local');
    expect(t.calls).toEqual(none);
  });

  it('answers a change with the new view', async () => {
    const t = setup();

    const view = await t.access.change({ change: 'provider', provider: 'local' });

    expect(view.provider).toBe('local');
    expect(view.keyProblem).toBeUndefined();
  });

  it('keeps a valid key encrypted, touching the keychain only now', async () => {
    const t = setup();

    const view = await t.access.saveKey(`  ${KEY} `);

    expect(view.hasClaudeKey).toBe(true);
    expect(view.keyProblem).toBeUndefined();
    expect(t.ai().claudeKey).toBeDefined();
    expect(JSON.stringify(view)).not.toContain(KEY);
    expect(t.calls).toEqual({ available: 1, encrypt: 1, decrypt: 0 });
  });

  it('says so when this Mac cannot encrypt, and keeps nothing', async () => {
    const t = setup(false);

    const view = await t.access.saveKey(KEY);

    expect(view).toMatchObject({ hasClaudeKey: false, keyProblem: 'cannot-encrypt' });
    expect(t.ai().claudeKey).toBeUndefined();
  });

  it('refuses what is not a key without asking the keychain, and keeps a saved key', async () => {
    const t = setup();
    await t.access.saveKey(KEY);
    const saved = t.ai().claudeKey;
    const before = { ...t.calls };

    const view = await t.access.saveKey('my password');

    expect(view).toMatchObject({ hasClaudeKey: true, keyProblem: 'invalid' });
    expect(t.ai().claudeKey).toBe(saved);
    expect(t.calls).toEqual(before);
  });

  it('forgets a saved key, then shows there is none', async () => {
    const t = setup();
    await t.access.saveKey(KEY);

    const view = await t.access.forgetKey();

    expect(view.hasClaudeKey).toBe(false);
    expect(t.ai().claudeKey).toBeUndefined();
  });

  it('hands over trying and forgetting everything', async () => {
    const t = setup();

    expect(await t.access.tryIt()).toEqual({ ok: true, text: 'hi' });
    t.access.forgetEverything();
    expect(t.forgetEverything).toHaveBeenCalledOnce();
  });
});
