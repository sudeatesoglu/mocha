/** Electron's safeStorage, as far as the key store needs it. */
export interface Encryption {
  isEncryptionAvailable(): boolean;
  encryptString(text: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

/** What a Claude key looks like; anything else is refused before it is stored. */
const KEY = /^sk-ant-[\w-]{20,200}$/;

/** Why a key was not kept: it is not a Claude key, or the keychain cannot encrypt. */
export type KeyProblem = 'invalid' | 'cannot-encrypt';

/** The encrypted key to store, or the reason it must not be stored. */
export type SealResult = { sealed: string } | { problem: KeyProblem };

/**
 * The user's Claude key, encrypted with the operating system's keychain
 * (ADR-0013). Only the encrypted form is ever stored, as base64; with no
 * encryption available, the key is not stored at all.
 */
export function createKeyStore(encryption: Encryption) {
  return {
    /**
     * The encrypted key to store, or why it must not be. The keychain is
     * asked only for a key that looks right, and only when one is saved.
     */
    seal(key: string): SealResult {
      const trimmed = key.trim();
      if (!KEY.test(trimmed)) return { problem: 'invalid' };
      if (!encryption.isEncryptionAvailable()) return { problem: 'cannot-encrypt' };
      return { sealed: encryption.encryptString(trimmed).toString('base64') };
    },
    /**
     * The key itself, or undefined when it cannot be read back. With no
     * key saved, the keychain is not asked at all.
     */
    open(sealed: string | undefined): string | undefined {
      if (!sealed || !encryption.isEncryptionAvailable()) return undefined;
      try {
        const key = encryption.decryptString(Buffer.from(sealed, 'base64'));
        return KEY.test(key) ? key : undefined;
      } catch {
        return undefined;
      }
    },
  };
}
