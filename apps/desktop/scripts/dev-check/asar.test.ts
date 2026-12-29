import { describe, expect, it } from 'vitest';
import { MAX_FILE_BYTES, MAX_HEADER_BYTES, type ReadAt, readAsarFile } from './asar.ts';

/** Builds an archive the way the asar format lays it out. */
function archive(header: object, data: string, overrides: { magic?: number } = {}): ReadAt {
  const json = new TextEncoder().encode(JSON.stringify(header));
  const padded = (json.length + 3) & ~3;
  const bytes = new Uint8Array(16 + padded + data.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, overrides.magic ?? 4, true);
  view.setUint32(4, 8 + padded, true); // the header pickle's size
  view.setUint32(8, 4 + padded, true);
  view.setUint32(12, json.length, true);
  bytes.set(json, 16);
  bytes.set(new TextEncoder().encode(data), 16 + padded);
  return (offset, length) => bytes.slice(offset, offset + length);
}

const PKG = '{"productName":"Mocha Smoke"}';
const HEADER = {
  files: {
    'package.json': { size: PKG.length, offset: '5' },
    out: {
      files: { 'x.js': { size: 1, offset: '0' }, big: { size: MAX_FILE_BYTES + 1, offset: '0' } },
    },
    unp: { size: 1, offset: '0', unpacked: true },
  },
};

describe('readAsarFile', () => {
  const read = archive(HEADER, `12345${PKG}`);

  it('reads one file out of the archive', () => {
    expect(readAsarFile(read, 'package.json')).toBe(PKG);
    expect(readAsarFile(read, 'out/x.js')).toBe('1');
  });

  it('refuses what is not an archive', () => {
    expect(() => readAsarFile(archive(HEADER, '', { magic: 5 }), 'package.json')).toThrow(
      'not an asar archive',
    );
    expect(() => readAsarFile(() => new Uint8Array(16), 'package.json')).toThrow('not an asar');
    expect(MAX_HEADER_BYTES).toBeGreaterThan(MAX_FILE_BYTES);
  });

  it('refuses a header longer than its own pickle', () => {
    const bytes = new Uint8Array(32);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, 4, true);
    view.setUint32(4, 12, true);
    view.setUint32(12, 100, true);
    expect(() => readAsarFile((o, l) => bytes.slice(o, o + l), 'package.json')).toThrow(
      'not an asar',
    );
  });

  it.each(['missing.json', 'out/nothing', 'package.json/x', 'constructor', '__proto__'])(
    'refuses %s, which is not in the archive',
    (path) => {
      expect(() => readAsarFile(read, path)).toThrow('is not in the archive');
    },
  );

  it.each(['out', 'unp', 'out/big'])('refuses %s, which is not a small stored file', (path) => {
    expect(() => readAsarFile(read, path)).toThrow('is not stored in the archive');
  });

  it('refuses an offset that is not a plain number', () => {
    const odd = archive({ files: { a: { size: 1, offset: '-1' } } }, 'x');
    expect(() => readAsarFile(odd, 'a')).toThrow('is not stored');
  });
});
