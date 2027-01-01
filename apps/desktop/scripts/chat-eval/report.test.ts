import { describe, expect, it } from 'vitest';
import { CASES } from './cases.ts';
import { fenced, jsonReport, markdownReport, median, ruleCounts } from './report.ts';
import { runCases } from './run.ts';

const cases = CASES.slice(0, 2);
const info = { model: 'tiny:1b', repeats: 1, startedAt: '2027-01-01T00:00:00.000Z' };

const results = async () => {
  const replies = [
    { ok: true, text: ' "Caw, I am fine and you?" ' },
    { ok: false, problem: 'timeout' },
  ];
  const provider = { answer: async () => replies.shift() } as never;
  return runCases(cases, provider, { repeats: 1, now: () => 0 });
};

describe('report', () => {
  it('counts each rule', async () => {
    expect(ruleCounts(await results()).notEmpty).toEqual({ pass: 1, fail: 1, na: 0 });
  });

  it('takes the middle time', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 4])).toBe(3);
    expect(median([])).toBe(0);
  });

  it('keeps a text inside its fence', () => {
    expect(fenced('~~~~\n# not a title').startsWith('~~~~~text\n')).toBe(true);
  });

  it('puts every answer beside its prompt', async () => {
    const report = markdownReport(info, CASES.slice(0, 3), await results());
    expect(report).toContain('# Chat eval: tiny:1b');
    expect(report).toContain('## en-small-talk');
    expect(report).toContain('Caw, I am fine');
    expect(report).toContain('Shown by Mocha:');
    expect(report).toContain('problem: timeout');
    expect(report).toContain('failed: none');
    expect(report).not.toContain(`## ${CASES[2]?.id}`);
  });

  it.each([
    [undefined, 'model default'],
    [0, 0],
    [0.4, 0.4],
  ])('records the temperature %s', async (temperature, recorded) => {
    const run = { ...info, ...(temperature !== undefined && { temperature }) };
    const all = await results();
    expect(markdownReport(run, cases, all)).toContain(
      `Temperature of the chat cases: ${recorded}.`,
    );
    expect(JSON.parse(jsonReport(run, all)).temperature).toBe(recorded);
  });

  it('writes JSON that can be read back', async () => {
    const parsed = JSON.parse(jsonReport(info, await results()));
    expect(parsed).toMatchObject({ model: 'tiny:1b', rules: { notEmpty: { pass: 1 } } });
    expect(parsed.results).toHaveLength(2);
  });
});
