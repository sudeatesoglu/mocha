/** Reads `length` bytes at `offset` of one archive; injected so tests need no file. */
export type ReadAt = (offset: number, length: number) => Uint8Array;

/** The most the reader takes: a header and one small file, never a whole archive. */
export const MAX_HEADER_BYTES = 32 * 1024 * 1024;
export const MAX_FILE_BYTES = 1024 * 1024;

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

interface Node {
  readonly files?: Readonly<Record<string, Node>>;
  readonly size?: number;
  readonly offset?: string;
  readonly unpacked?: boolean;
}

/**
 * The text of one file in an `app.asar`, read without unpacking or running anything. An asar
 * starts with a size-prefixed JSON header that names each file's offset and size; the files
 * follow it. Only the header and the one file are read, and a file that is not stored in the
 * archive itself is refused.
 */
export function readAsarFile(read: ReadAt, path: string): string {
  const start = view(read(0, 16));
  const pickleSize = start.getUint32(4, true);
  const jsonLength = start.getUint32(12, true);
  if (
    start.getUint32(0, true) !== 4 ||
    jsonLength === 0 ||
    jsonLength > MAX_HEADER_BYTES ||
    jsonLength + 8 > pickleSize
  ) {
    throw new Error('not an asar archive');
  }
  let node: Node = JSON.parse(new TextDecoder().decode(read(16, jsonLength)));
  for (const part of path.split('/')) {
    const children: Readonly<Record<string, Node>> = node.files ?? {};
    const next = Object.hasOwn(children, part) ? children[part] : undefined;
    if (next === undefined) throw new Error(`${path} is not in the archive`);
    node = next;
  }
  const { size, offset } = node;
  if (
    node.unpacked ||
    typeof size !== 'number' ||
    !Number.isInteger(size) ||
    size < 0 ||
    size > MAX_FILE_BYTES ||
    typeof offset !== 'string' ||
    !/^\d+$/.test(offset)
  ) {
    throw new Error(`${path} is not stored in the archive`);
  }
  return new TextDecoder().decode(read(8 + pickleSize + Number(offset), size));
}
