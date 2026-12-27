import { describe, expect, it } from 'vitest';
import { clipBytes } from './clip-bytes.ts';

describe('clipBytes', () => {
  it('strips the data prefix and decodes the base64 to bytes', () => {
    const bytes = new Uint8Array(clipBytes('data:audio/wav;base64,UklGRgA='));
    expect([...bytes]).toEqual([0x52, 0x49, 0x46, 0x46, 0x00]);
  });

  it('refuses a string without the WAV data prefix', () => {
    expect(() => clipBytes('data:audio/mpeg;base64,UklGRgA=')).toThrow();
    expect(() => clipBytes('UklGRgA=')).toThrow();
  });

  it('refuses bad base64', () => {
    expect(() => clipBytes('data:audio/wav;base64,@@@')).toThrow();
  });

  it('decodes the shipped clip to a WAV file', async () => {
    const { SAMPLES } = await import('./sound-recipes.ts');
    const bytes = new Uint8Array(clipBytes(SAMPLES.caw?.source ?? ''));
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('RIFF');
    expect(bytes.length).toBeGreaterThan(1000);
  });
});
