/** One listening TCP socket, from `lsof -nP -iTCP:<port> -sTCP:LISTEN`. */
export interface Listener {
  /** The process that holds the socket (the PID column of `lsof`). */
  readonly pid: number;
  readonly address: string;
  readonly port: number;
}

/** Reads `lsof` output; lines that are not a listening TCP socket are skipped. */
export function parseLsof(text: string): Listener[] {
  const listeners: Listener[] = [];
  for (const line of text.split('\n')) {
    const match = /^\S+\s+(?<pid>\d+)\s.*\bTCP\s+(?<address>\S+):(?<port>\d+)\s+\(LISTEN\)/.exec(
      line,
    );
    if (match) {
      const { pid, address, port } = match.groups as { pid: string; address: string; port: string };
      listeners.push({ pid: Number(pid), address, port: Number(port) });
    }
  }
  return listeners;
}

/** Whether a listener can be reached from this machine only. */
export function isLoopback({ address }: Listener): boolean {
  return address === '127.0.0.1' || address === '[::1]';
}

/** The listeners that are not loopback only (`*`, `0.0.0.0`, a LAN address). */
export function exposed(listeners: readonly Listener[]): Listener[] {
  return listeners.filter((listener) => !isLoopback(listener));
}
