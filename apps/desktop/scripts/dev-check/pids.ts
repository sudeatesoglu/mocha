/** One row of `ps -axo pid,ppid,lstart`. */
export interface ProcessRow {
  readonly pid: number;
  readonly ppid: number;
  /** When the process started (`lstart`, as `ps` prints it); empty when the row has none. */
  readonly start: string;
}

/** Reads the output of `ps -axo pid,ppid,lstart`; the header and unreadable lines are skipped. */
export function parsePs(text: string): ProcessRow[] {
  const rows: ProcessRow[] = [];
  for (const line of text.split('\n')) {
    const match = /^\s*(\d+)\s+(\d+)\b(.*)$/.exec(line);
    if (match)
      rows.push({
        pid: Number(match[1]),
        ppid: Number(match[2]),
        start: (match[3] as string).trim(),
      });
  }
  return rows;
}

/**
 * Every process under `root` (not `root` itself), the deepest first, so children can be stopped
 * before their parents. Only a chain of parent links from `root` counts; a name never does.
 */
export function descendants(root: number, rows: readonly ProcessRow[]): number[] {
  const found: number[] = [];
  const queue = [root];
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    for (const row of rows) {
      if (row.ppid === next && row.pid !== root && !found.includes(row.pid)) {
        found.push(row.pid);
        queue.push(row.pid);
      }
    }
  }
  return found.reverse();
}

/** What the harness remembers about a run it started: only these processes may be stopped. */
export interface PidRecord {
  readonly root: number;
  readonly pids: readonly number[];
  /** When each recorded process started, by PID; a PID that started later is not ours. */
  readonly starts: Readonly<Record<string, string>>;
}

/**
 * What `previous` knew, plus whatever is under its root now. The harness calls this on every poll
 * while the app comes up, so a process that appears late (the Electron main process, its helpers)
 * is noted with its own start time as soon as it is seen. A PID already noted with another start
 * time is not noted again: the first sighting is the one that proves identity.
 */
export function mergeRecord(previous: PidRecord, rows: readonly ProcessRow[]): PidRecord {
  const starts: Record<string, string> = { ...previous.starts };
  const startOf = (pid: number) => rows.find((candidate) => candidate.pid === pid)?.start;
  const note = (pid: number): boolean => {
    const start = startOf(pid);
    if (start === undefined) return false;
    if (starts[pid] === undefined) starts[pid] = start;
    return starts[pid] === start;
  };
  note(previous.root);
  const current = descendants(previous.root, rows).filter(note);
  const pids = [...current, ...previous.pids.filter((pid) => !current.includes(pid))];
  return { root: previous.root, pids, starts };
}

/** The record of a root and what is under it now. */
export function recordOf(root: number, rows: readonly ProcessRow[]): PidRecord {
  return mergeRecord({ root, pids: [], starts: {} }, rows);
}

/**
 * The recorded processes that are still the ones we started: the same PID with the same start
 * time, which on its own proves identity. A PID the system gave to something else later has a
 * different start time and is left alone. A child whose root has died (an orphan now under
 * launchd) is still ours and still counted. Children first in the order they were noted, deepest
 * first, the root last.
 */
export function stillOurs(record: PidRecord, rows: readonly ProcessRow[]): number[] {
  const same = (pid: number): boolean => {
    const row = rows.find((candidate) => candidate.pid === pid);
    const recorded = record.starts[pid];
    return row !== undefined && row.start !== '' && row.start === recorded;
  };
  const ours = record.pids.filter(same);
  if (same(record.root)) ours.push(record.root);
  return ours;
}

/** Reads a PID record written by `JSON.stringify`; anything that is not one is refused. */
export function parsePidRecord(text: string): PidRecord {
  const value: unknown = JSON.parse(text);
  if (
    typeof value !== 'object' ||
    value === null ||
    !('root' in value) ||
    !('pids' in value) ||
    !('starts' in value) ||
    !Number.isInteger(value.root) ||
    !Array.isArray(value.pids) ||
    !value.pids.every((pid: unknown) => Number.isInteger(pid)) ||
    typeof value.starts !== 'object' ||
    value.starts === null ||
    !Object.values(value.starts).every((start) => typeof start === 'string')
  ) {
    throw new Error('not a PID record');
  }
  return {
    root: value.root as number,
    pids: value.pids as number[],
    starts: value.starts as Record<string, string>,
  };
}
