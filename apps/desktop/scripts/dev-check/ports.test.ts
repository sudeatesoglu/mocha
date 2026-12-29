import { describe, expect, it } from 'vitest';
import { exposed, isLoopback, parseLsof } from './ports.ts';

const LOOPBACK = 'Electron 87022 me 17u IPv4 0xb07 0t0 TCP 127.0.0.1:9229 (LISTEN)';
const WIDE = 'Electron 87022 me 18u IPv6 0xb08 0t0 TCP *:9223 (LISTEN)';

describe('parseLsof', () => {
  it('reads listening sockets and skips the header and other lines', () => {
    const text = `COMMAND PID USER FD TYPE\n${LOOPBACK}\n${WIDE}\nElectron 1 me 5u IPv4 0 0t0 TCP 127.0.0.1:1 (ESTABLISHED)\n`;
    expect(parseLsof(text)).toEqual([
      { pid: 87022, address: '127.0.0.1', port: 9229 },
      { pid: 87022, address: '*', port: 9223 },
    ]);
  });

  it('is empty for no output', () => {
    expect(parseLsof('')).toEqual([]);
  });
});

describe('isLoopback and exposed', () => {
  it.each(['127.0.0.1', '[::1]'])('treats %s as loopback', (address) => {
    expect(isLoopback({ pid: 1, address, port: 1 })).toBe(true);
  });

  it.each(['*', '0.0.0.0', '192.168.1.5', '[::]'])('treats %s as exposed', (address) => {
    expect(exposed([{ pid: 1, address, port: 1 }])).toEqual([{ pid: 1, address, port: 1 }]);
  });

  it('keeps only the exposed listeners', () => {
    const listeners = parseLsof(`${LOOPBACK}\n${WIDE}`);
    expect(exposed(listeners)).toEqual([{ pid: 87022, address: '*', port: 9223 }]);
  });
});
