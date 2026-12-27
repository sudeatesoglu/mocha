const PREFIX = 'data:audio/wav;base64,';

/**
 * The bytes of a clip that the build inlined as a `data:audio/wav;base64,...`
 * string. Throws if the prefix or the base64 is wrong; the player stays silent then.
 */
export function clipBytes(source: string): ArrayBuffer {
  if (!source.startsWith(PREFIX)) throw new Error('Not a base64 WAV data string');
  const binary = atob(source.slice(PREFIX.length));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}
