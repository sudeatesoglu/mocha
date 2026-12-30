import type { AiTry } from '../../shared/ai.ts';
import type { AiAccess } from '../ipc/register-ai-handlers.ts';
import { type AiSettings, aiView, applyAiChange } from './ai-settings.ts';
import type { createKeyStore } from './key-store.ts';

export interface AiAccessDeps {
  ai: () => AiSettings;
  setAi: (next: AiSettings) => void;
  keys: Pick<ReturnType<typeof createKeyStore>, 'seal'>;
  /** Ollama's installed models, or null when it does not answer. */
  localModels: () => Promise<string[] | null>;
  tryIt: () => Promise<AiTry>;
  forgetEverything: () => void;
}

/**
 * What the AI section of Settings may do (ADR-0013). Building the view and
 * changing a setting never touch the keychain: it is asked only when a key
 * is saved here, or when a saved key is used (the key store's `open`).
 */
export function createAiAccess(deps: AiAccessDeps): AiAccess {
  const access: AiAccess = {
    view: async () => aiView(deps.ai(), await deps.localModels()),
    async change(change) {
      const models = await deps.localModels();
      deps.setAi(applyAiChange(deps.ai(), change, models));
      return aiView(deps.ai(), models);
    },
    async saveKey(key) {
      const result = deps.keys.seal(key);
      if ('problem' in result) return { ...(await access.view()), keyProblem: result.problem };
      deps.setAi({ ...deps.ai(), claudeKey: result.sealed });
      return access.view();
    },
    async forgetKey() {
      const { claudeKey: _, ...rest } = deps.ai();
      deps.setAi(rest);
      return access.view();
    },
    tryIt: deps.tryIt,
    forgetEverything: deps.forgetEverything,
  };
  return access;
}
