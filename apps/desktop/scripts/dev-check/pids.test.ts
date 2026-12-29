import { describe, expect, it } from 'vitest';
import { descendants, mergeRecord, parsePidRecord, parsePs, recordOf, stillOurs } from './pids.ts';

const T1 = 'Mon Dec 28 01:26:50 2026';
const T2 = 'Mon Dec 28 02:10:00 2026';
const PS = `  PID  PPID STARTED
    1     0 ${T1}
  100     1 ${T1}
  101   100 ${T1}
  102   101 ${T1}
  103   101 ${T1}
  200     1 ${T1}
  201   200 ${T1}
garbage line
`;

describe('parsePs', () => {
  it('reads pid, parent and start time, and skips the header and lines that are not rows', () => {
    expect(parsePs(PS).slice(0, 3)).toEqual([
      { pid: 1, ppid: 0, start: T1 },
      { pid: 100, ppid: 1, start: T1 },
      { pid: 101, ppid: 100, start: T1 },
    ]);
    expect(parsePs(PS)).toHaveLength(7);
  });

  it('gives an empty start time to a row that has none', () => {
    expect(parsePs('  7  3')).toEqual([{ pid: 7, ppid: 3, start: '' }]);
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
    expect(descendants(5, [{ pid: 5, ppid: 5, start: T1 }])).toEqual([]);
  });
});

describe('recordOf', () => {
  it('notes the root, what is under it, and when each started', () => {
    expect(recordOf(100, parsePs(PS))).toEqual({
      root: 100,
      pids: [103, 102, 101],
      starts: { 100: T1, 101: T1, 102: T1, 103: T1 },
    });
  });

  it('notes only what is there when the root is not (yet) in the list', () => {
    expect(recordOf(999, parsePs(PS))).toEqual({ root: 999, pids: [], starts: {} });
  });
});

describe('mergeRecord', () => {
  it('adds what appeared since, with its own start time, and keeps what was noted before', () => {
    const early = recordOf(100, parsePs(`  100 1 ${T1}\n  101 100 ${T1}`));
    const later = mergeRecord(early, parsePs(`${PS}`));
    expect(later.pids).toEqual([103, 102, 101]);
    expect(later.starts).toEqual({ 100: T1, 101: T1, 102: T1, 103: T1 });
  });

  it('keeps a child that has since left the root, so an orphan is still known', () => {
    const early = recordOf(100, parsePs(PS));
    const later = mergeRecord(early, parsePs(`  1 0 ${T1}\n  101 1 ${T1}\n  102 101 ${T1}`));
    expect(later).toEqual(early);
  });

  it('never replaces a start time that was noted, so a reused PID is not taken for ours', () => {
    const early = recordOf(100, parsePs(`  100 1 ${T1}\n  101 100 ${T1}`));
    const later = mergeRecord(early, parsePs(`  100 1 ${T1}\n  101 100 ${T2}`));
    expect(later.starts[101]).toBe(T1);
    expect(later.pids).toEqual([101]);
    expect(stillOurs(later, parsePs(`  100 1 ${T1}\n  101 100 ${T2}`))).toEqual([100]);
  });

  it('notes the root once it shows up, even if it was not there at first', () => {
    const early = recordOf(100, parsePs(`  1 0 ${T1}`));
    expect(early.starts).toEqual({});
    expect(mergeRecord(early, parsePs(`  100 1 ${T2}`)).starts).toEqual({ 100: T2 });
  });
});

describe('stillOurs', () => {
  const record = recordOf(100, parsePs(PS));

  it('gives the recorded processes still the same, deepest first, the root last', () => {
    expect(stillOurs(record, parsePs(PS))).toEqual([103, 102, 101, 100]);
  });

  it('leaves alone a root whose PID the system reused later (another start time)', () => {
    const rows = parsePs(PS.replace(`100     1 ${T1}`, `100     1 ${T2}`));
    expect(stillOurs(record, rows)).not.toContain(100);
  });

  it('still gives the children when the root has died and its PID was reused', () => {
    const rows = parsePs(PS.replace(`100     1 ${T1}`, `100     1 ${T2}`));
    expect(stillOurs(record, rows)).toEqual([103, 102, 101]);
  });

  it('still gives the children when the root has died and they were left under launchd', () => {
    const rows = parsePs(
      PS.replace('  100     1', '  999     1').replace('101   100', '101     1'),
    );
    expect(stillOurs(record, rows)).toEqual([103, 102, 101]);
  });

  it('leaves alone a child whose PID the system reused later, and still stops the others', () => {
    const rows = parsePs(PS.replace(`102   101 ${T1}`, `102   101 ${T2}`));
    expect(stillOurs(record, rows)).toEqual([103, 101, 100]);
  });

  it('still gives a recorded child that is no longer under the root, its start time being the proof', () => {
    const rows = parsePs(PS.replace('102   101', '102     1'));
    expect(stillOurs(record, rows)).toEqual([103, 102, 101, 100]);
  });

  it('is empty when nothing of the run is left', () => {
    expect(stillOurs(record, parsePs(`  1  0 ${T1}`))).toEqual([]);
  });

  it('never includes a process that was not recorded, even under the root', () => {
    const rows = parsePs(`${PS}  300   100 ${T1}\n`);
    expect(stillOurs(record, rows)).toEqual([103, 102, 101, 100]);
  });

  it('never stops anything whose start time was not recorded or is empty', () => {
    expect(stillOurs({ root: 100, pids: [], starts: {} }, parsePs(PS))).toEqual([]);
    expect(stillOurs({ root: 7, pids: [], starts: { 7: '' } }, parsePs('  7  3'))).toEqual([]);
  });
});

describe('parsePidRecord', () => {
  it('reads a record', () => {
    expect(parsePidRecord(`{"root":5,"pids":[6],"starts":{"5":"a","6":"b"}}`)).toEqual({
      root: 5,
      pids: [6],
      starts: { 5: 'a', 6: 'b' },
    });
  });

  it.each([
    'null',
    '3',
    '{"root":"5","pids":[],"starts":{}}',
    '{"root":5,"starts":{}}',
    '{"root":5,"pids":["x"],"starts":{}}',
    '{"pids":[],"starts":{}}',
    '{"root":5,"pids":[]}',
    '{"root":5,"pids":[],"starts":null}',
    '{"root":5,"pids":[],"starts":{"5":1}}',
  ])('refuses %s', (text) => {
    expect(() => parsePidRecord(text)).toThrow('not a PID record');
  });
});
