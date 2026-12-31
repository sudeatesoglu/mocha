import { isAbsolute, relative, sep } from 'node:path';
import type { Fetch } from '../../src/main/ai/ai-provider.ts';
import { OLLAMA_URL } from '../../src/main/ai/ollama-provider.ts';

/** A fetch that reaches Ollama on 127.0.0.1 and nothing else, and follows no redirect. */
export function localFetch(fetchFn: Fetch): Fetch {
  return (url, init) => {
    if (!url.startsWith(`${OLLAMA_URL}/`)) throw new Error(`refused to reach ${url}`);
    return fetchFn(url, { ...init, redirect: 'error' });
  };
}

/**
 * Why `model` cannot be used, or undefined. It must be installed (nothing is
 * pulled), and not one Ollama runs on its own servers.
 */
export function modelProblem(
  model: string,
  installed: readonly string[] | null,
): string | undefined {
  if (installed === null) return 'Ollama does not answer on 127.0.0.1; start it yourself';
  if (/[:-]cloud$/.test(model)) return `${model} runs on Ollama's servers, not on this computer`;
  if (!installed.includes(model)) {
    return `${model} is not installed (nothing is downloaded); installed: ${installed.join(', ')}`;
  }
  return undefined;
}

/** Whether `folder` is `root` or inside it (both absolute, links already resolved). */
export function isInside(root: string, folder: string): boolean {
  const path = relative(root, folder);
  return path === '' || (path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path));
}
