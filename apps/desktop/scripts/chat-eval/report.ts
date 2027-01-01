import type { EvalCase } from './cases.ts';
import { RULES, type Rule } from './rules.ts';
import type { EvalResult } from './run.ts';

export interface RunInfo {
  readonly model: string;
  readonly repeats: number;
  /** Of the chat cases; left out when the model used its own. */
  readonly temperature?: number;
  readonly startedAt: string;
}

export interface RuleCount {
  readonly pass: number;
  readonly fail: number;
  readonly na: number;
}

export function ruleCounts(results: readonly EvalResult[]): Record<Rule, RuleCount> {
  const count = (rule: Rule): RuleCount => ({
    pass: results.filter((result) => result.checks[rule] === 'pass').length,
    fail: results.filter((result) => result.checks[rule] === 'fail').length,
    na: results.filter((result) => result.checks[rule] === 'n/a').length,
  });
  return Object.fromEntries(RULES.map((rule) => [rule, count(rule)])) as Record<Rule, RuleCount>;
}

export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;
  return sorted.length % 2 === 1 ? upper : Math.round(((sorted[middle - 1] ?? 0) + upper) / 2);
}

/** A block whose fence is longer than any in the text, so the text cannot close it. */
export function fenced(text: string): string {
  const longest = Math.max(2, ...(text.match(/~+/g) ?? []).map((run) => run.length));
  const fence = '~'.repeat(longest + 1);
  return `${fence}text\n${text}\n${fence}`;
}

const temperatureUsed = (info: RunInfo) => info.temperature ?? 'model default';

/** For comparing runs by machine. */
export function jsonReport(info: RunInfo, results: readonly EvalResult[]): string {
  const report = {
    ...info,
    temperature: temperatureUsed(info),
    rules: ruleCounts(results),
    results,
  };
  return `${JSON.stringify(report, undefined, 2)}\n`;
}

const failed = (result: EvalResult) => RULES.filter((rule) => result.checks[rule] === 'fail');

/** For a person: the counts, then every answer beside its prompt. */
export function markdownReport(
  info: RunInfo,
  cases: readonly EvalCase[],
  results: readonly EvalResult[],
): string {
  const counts = ruleCounts(results);
  const times = results.map((result) => result.ms);
  const lines = [
    `# Chat eval: ${info.model}`,
    '',
    `Started ${info.startedAt}; ${cases.length} cases, ${info.repeats} run(s) each. Times are per answer, after one warm-up call.`,
    '',
    `Temperature of the chat cases: ${temperatureUsed(info)}. Page cases keep the app's own.`,
    '',
    `Median ${median(times)} ms, slowest ${Math.max(0, ...times)} ms.`,
    '',
    '| Rule | pass | fail | left to the reader |',
    '| --- | --- | --- | --- |',
    ...RULES.map(
      (rule) => `| ${rule} | ${counts[rule].pass} | ${counts[rule].fail} | ${counts[rule].na} |`,
    ),
    '',
  ];
  for (const test of cases) {
    const own = results.filter((result) => result.id === test.id);
    const first = own[0];
    if (!first) continue;
    lines.push(`## ${test.id}`, '', `Look for: ${test.look}`, '', 'Prompt:', '');
    lines.push(
      fenced(
        [first.prompt.system, ...first.prompt.turns.map((t) => `[${t.role}] ${t.content}`)].join(
          '\n\n',
        ),
      ),
      '',
    );
    for (const result of own) {
      const fails = failed(result);
      lines.push(
        `Run ${result.run}: ${result.ms} ms; failed: ${fails.length > 0 ? fails.join(', ') : 'none'}${result.problem ? `; problem: ${result.problem}` : ''}`,
        '',
        fenced(result.answer),
        '',
      );
      if (result.shown !== result.answer)
        lines.push('Shown by Mocha:', '', fenced(result.shown), '');
    }
  }
  return lines.join('\n');
}
