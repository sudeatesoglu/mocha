import { describe, expect, it } from 'vitest';
import { descendants, parsePidRecord, parsePs, stillOurs } from './pids.ts';

const PS = `  PID  PPID
    1     0
  100     1
  101   100
  102   101
  103   101
  200     1
  201   200
garbage line
`;

describe('parsePs', () => {
  it('reads the rows and skips the header and lines that are not rows', () => {
    expect(parsePs(PS)).toEqual([
      { pid: 1, ppid: 0 },
      { pid: 100, ppid: 1 },
      { pid: 101, ppid: 100 },
      { pid: 102, ppid: 101 },
      { pid: 103, ppid: 101 },
      { pid: 200, ppid: 1 },
      { pid: 201, ppid: 200 },
    ]);
  });

  it('reads rows that carry a command after the two numbers', () => {
    expect(parsePs('  7  3 /usr/bin/thing --flag')).toEqual([{ pid: 7, ppid: 3 }]);
  });
});

describe('descendants', () => {
  it('lists everything under the root, deepest first, and nothing else', () => {
    expect(descendants(100, parsePs(PS))).toEqual([103, 102, 101]);
  });

  it('is empty for a process with no children, or one that is gone', () => {
    expect(descendants(201, parsePs(PS))).toEqual([]);
    expect(descendants(999, parsePs(PS))).toEqual([]);
  });

  it('does not loop on a process that is its own parent', () => {
    expect(descendants(5, [{ pid: 5, ppid: 5 }])).toEqual([]);
  });
});

describe('stillOurs', () => {
  const record = { root: 100, pids: [100, 101, 102, 103] };

  it('gives the recorded processes still under the root, deepest first, the root last', () => {
    expect(stillOurs(record, parsePs(PS))).toEqual([103, 102, 101, 100]);
  });

  it('leaves out a recorded PID the system reused for something outside the root', () => {
    const rows = parsePs(`100 1\n101 1\n102 101`);
    expect(stillOurs(record, rows)).toEqual([100]);
  });

  it('is empty when nothing of the run is left', () => {
    expect(stillOurs(record, parsePs('  1  0'))).toEqual([]);
  });

  it('never includes a process that was not recorded, even under the root', () => {
    expect(stillOurs({ root: 100, pids: [100] }, parsePs(PS))).toEqual([100]);
  });
});

describe('parsePidRecord', () => {
  it('reads a record', () => {
    expect(parsePidRecord('{"root":5,"pids":[5,6]}')).toEqual({ root: 5, pids: [5, 6] });
  });

  it.each([
    'null',
    '3',
    '{"root":"5","pids":[]}',
    '{"root":5}',
    '{"root":5,"pids":["x"]}',
    '{"pids":[]}',
  ])('refuses %s', (text) => {
    expect(() => parsePidRecord(text)).toThrow('not a PID record');
  });
});
