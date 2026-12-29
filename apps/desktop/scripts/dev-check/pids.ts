/** One row of `ps -axo pid,ppid`. */
export interface ProcessRow {
  readonly pid: number;
  readonly ppid: number;
}

/** Reads the output of `ps -axo pid,ppid[,command]`; the header and unreadable lines are skipped. */
export function parsePs(text: string): ProcessRow[] {
  const rows: ProcessRow[] = [];
  for (const line of text.split('\n')) {
    const match = /^\s*(\d+)\s+(\d+)\b/.exec(line);
    if (match) rows.push({ pid: Number(match[1]), ppid: Number(match[2]) });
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
}

/**
 * The processes of `record` that are still ours: the root, or a process still under it. A PID
 * the system has reused for something else is not under the root, so it is left alone. Deepest
 * first, the root last.
 */
export function stillOurs(record: PidRecord, rows: readonly ProcessRow[]): number[] {
  const ours = descendants(record.root, rows).filter((pid) => record.pids.includes(pid));
  if (rows.some(({ pid }) => pid === record.root)) ours.push(record.root);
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
    !Number.isInteger(value.root) ||
    !Array.isArray(value.pids) ||
    !value.pids.every((pid: unknown) => Number.isInteger(pid))
  ) {
    throw new Error('not a PID record');
  }
  return { root: value.root as number, pids: value.pids as number[] };
}
