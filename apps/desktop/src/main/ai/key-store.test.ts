import { describe, expect, it } from 'vitest';
import { createKeyStore, type SealResult } from './key-store.ts';

const KEY = 'sk-ant-api03-0123456789abcdefghijKLMN';

// Stands in for the keychain: reversible, and never the plain key. It counts
// every call, because each one can show a system prompt.
const fakeEncryption = (available = true) => {
  const calls = { available: 0, encrypt: 0, decrypt: 0 };
  return {
    calls,
    isEncryptionAvailable: () => {
      calls.available++;
      return available;
    },
    encryptString: (text: string) => {
      calls.encrypt++;
      return Buffer.from([...text].reverse().join(''), 'utf8');
    },
    decryptString: (encrypted: Buffer) => {
      calls.decrypt++;
      return [...encrypted.toString('utf8')].reverse().join('');
    },
  };
};

/** The sealed key, or a failure of the test. */
const sealed = (result: SealResult): string => {
  if (!('sealed' in result)) throw new Error('not sealed');
  return result.sealed;
};

describe('createKeyStore', () => {
  it('stores only the encrypted key, and reads it back', () => {
    const store = createKeyStore(fakeEncryption());
    const kept = sealed(store.seal(`  ${KEY}\n`));

    expect(kept).not.toContain(KEY);
    expect(Buffer.from(kept, 'base64').toString('utf8')).not.toContain(KEY);
    expect(store.open(kept)).toBe(KEY);
  });

  it('says why nothing is stored: no keychain, or not a key', () => {
    expect(createKeyStore(fakeEncryption(false)).seal(KEY)).toEqual({ problem: 'cannot-encrypt' });
    expect(createKeyStore(fakeEncryption()).seal('my password')).toEqual({ problem: 'invalid' });
  });

  it('asks the keychain nothing for what is not a key, or when no key is saved', () => {
    const encryption = fakeEncryption();
    const store = createKeyStore(encryption);

    store.seal('my password');
    store.open(undefined);
    store.open('');

    expect(encryption.calls).toEqual({ available: 0, encrypt: 0, decrypt: 0 });
  });

  it('asks the keychain once to save a key, and to read it only when it is used', () => {
    const encryption = fakeEncryption();
    const store = createKeyStore(encryption);

    const kept = sealed(store.seal(KEY));
    expect(encryption.calls).toEqual({ available: 1, encrypt: 1, decrypt: 0 });

    store.open(kept);
    expect(encryption.calls).toEqual({ available: 2, encrypt: 1, decrypt: 1 });
  });

  it('reads back nothing that is missing, unreadable or not a key', () => {
    const store = createKeyStore(fakeEncryption());
    const broken = createKeyStore({
      ...fakeEncryption(),
      decryptString: () => {
        throw new Error('bad');
      },
    });

    expect(store.open(undefined)).toBeUndefined();
    expect(createKeyStore(fakeEncryption(false)).open('abc')).toBeUndefined();
    expect(broken.open('abc')).toBeUndefined();
    expect(store.open(Buffer.from('olleh').toString('base64'))).toBeUndefined();
  });
});
