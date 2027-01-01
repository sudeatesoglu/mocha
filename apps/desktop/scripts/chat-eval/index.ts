// Runs the fixed chat cases against a local model and writes a report outside the repo (#348).
// Run on Node 24: pnpm chat-eval --model qwen3.5:9b. Development only; it never ships. It reads
// no settings, database or profile, talks to Ollama on 127.0.0.1 only and pulls nothing. Keep
// logic in the other files, which are unit-tested.
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createOllamaProvider, ollamaModels } from '../../src/main/ai/ollama-provider.ts';
import { parseArgs, USAGE } from './args.ts';
import { CASES } from './cases.ts';
import { isInside, localFetch, modelProblem } from './guard.ts';
import { jsonReport, markdownReport } from './report.ts';
import { buildPrompt, runCases } from './run.ts';

function stop(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

const options = parseArgs(process.argv.slice(2));
if ('error' in options) stop(`${options.error}\n${USAGE}`);

const fetchFn = localFetch(fetch);
const problem = modelProblem(options.model, await ollamaModels(fetchFn));
if (problem) stop(problem);

const repo = realpathSync(join(import.meta.dirname, '../../../..'));
let out: string;
if (options.out === undefined) {
  out = mkdtempSync('/tmp/mocha-chat-eval-');
} else {
  const wanted = resolve(options.out);
  if (isInside(repo, wanted)) stop('--out must be outside the repository');
  mkdirSync(wanted, { recursive: true });
  out = realpathSync(wanted);
  if (isInside(repo, out)) stop('--out must be outside the repository');
  // Found now rather than after a long run.
  if (['report.md', 'report.json'].some((name) => existsSync(join(out, name)))) {
    stop(`${out} already has a report`);
  }
}

const provider = createOllamaProvider(fetchFn, options.model);
const first = CASES[0];
if (first) await provider.answer(buildPrompt(first, 0)); // warm-up: loading the model is not timed

const startedAt = new Date().toISOString();
const results = await runCases(CASES, provider, {
  repeats: options.repeats,
  ...(options.temperature !== undefined && { temperature: options.temperature }),
  now: () => performance.now(),
  onResult: (result) => {
    process.stdout.write(
      `${result.id} (${result.run}): ${result.ms} ms${result.problem ? ` ${result.problem}` : ''}\n`,
    );
  },
});
const { model, repeats, temperature } = options;
const info = { model, repeats, ...(temperature !== undefined && { temperature }), startedAt };
writeFileSync(join(out, 'report.md'), markdownReport(info, CASES, results), { flag: 'wx' });
writeFileSync(join(out, 'report.json'), jsonReport(info, results), { flag: 'wx' });
process.stdout.write(`report: ${join(out, 'report.md')}\n`);
