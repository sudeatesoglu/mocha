import { describe, expect, it, vi } from 'vitest';
import { createSoundPlayer } from './sound-player.ts';
import { SAMPLES, SOUNDS } from './sound-recipes.ts';

/** A clip reader for tests that play no clip. */
const noClip = () => new ArrayBuffer(0);

/** An audio output that records what is played, at a fixed time. */
function fakeOutput(currentTime = 10) {
  const tones: { type: string; frequency: number; start: number; stop: number }[] = [];
  const peaks: number[] = [];
  const gains: { value: number }[] = [];
  const clipsStarted: unknown[] = [];
  const output = {
    currentTime,
    destination: 'speakers',
    close: vi.fn(async () => {}),
    decodeAudioData: vi.fn(async (data: ArrayBuffer) => ({ decoded: data.byteLength })),
    createBufferSource() {
      const source = {
        buffer: undefined as unknown,
        connect: vi.fn(),
        start: vi.fn(() => {
          clipsStarted.push(source.buffer);
        }),
      };
      return source;
    },
    createOscillator() {
      const oscillator = {
        type: '',
        frequency: { value: 0 },
        connect: vi.fn(),
        start(when: number) {
          tones.push({
            type: oscillator.type,
            frequency: oscillator.frequency.value,
            start: when,
            stop: 0,
          });
        },
        stop(when: number) {
          const last = tones.at(-1);
          if (last) last.stop = when;
        },
      };
      return oscillator;
    },
    createGain() {
      const gain = { value: 1 };
      gains.push(gain);
      return {
        gain: {
          get value() {
            return gain.value;
          },
          set value(next: number) {
            gain.value = next;
          },
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn((value: number) => peaks.push(value)),
        },
        connect: vi.fn(),
      };
    },
  };
  return { output, tones, peaks, gains, clipsStarted };
}

describe('createSoundPlayer', () => {
  it('plays nothing, and opens no audio output, while sounds are off', () => {
    const open = vi.fn();
    const player = createSoundPlayer(open, noClip);

    player.play('pet');

    expect(open).not.toHaveBeenCalled();
    expect(player.enabled).toBe(false);
  });

  it('plays the tones of a sound from now, quietly', () => {
    const { output, tones, peaks } = fakeOutput(10);
    const player = createSoundPlayer(() => output, noClip);
    player.setEnabled(true);

    player.play('ritualDone');

    expect(tones.map(({ frequency, start }) => [frequency, start])).toEqual(
      SOUNDS.ritualDone.map(({ frequency, at }) => [frequency, 10 + at]),
    );
    expect(tones.every(({ type }) => type === 'triangle')).toBe(true);
    expect(Math.max(...peaks)).toBeLessThanOrEqual(0.05);
  });

  it('opens one audio output and reuses it', () => {
    const { output } = fakeOutput();
    const open = vi.fn(() => output);
    const player = createSoundPlayer(open, noClip);
    player.setEnabled(true);

    player.play('pet');
    player.play('found');

    expect(open).toHaveBeenCalledOnce();
  });

  it('closes the output when sounds are turned off, cutting what plays', () => {
    const { output } = fakeOutput();
    const open = vi.fn(() => output);
    const player = createSoundPlayer(open, noClip);
    player.setEnabled(true);
    player.play('reminder');

    player.setEnabled(false);
    player.play('reminder');

    expect(output.close).toHaveBeenCalledOnce();
    expect(open).toHaveBeenCalledOnce();
  });

  describe('the caw clip', () => {
    const bytes = new ArrayBuffer(8);
    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

    it('reads the clip from its data string, decodes it and plays it at the clip gain, with no tones', async () => {
      const { output, tones, gains, clipsStarted } = fakeOutput();
      const readClip = vi.fn(() => bytes);
      const player = createSoundPlayer(() => output, readClip);
      player.setEnabled(true);

      player.play('caw');
      await flush();

      expect(readClip).toHaveBeenCalledWith(SAMPLES.caw?.source);
      expect(output.decodeAudioData).toHaveBeenCalledWith(bytes);
      expect(clipsStarted).toEqual([{ decoded: 8 }]);
      expect(tones).toHaveLength(0);
      expect(gains.map(({ value }) => value)).toEqual([SAMPLES.caw?.gain]);
    });

    it('keeps the clip gain low enough for the normalised clip to sit beside the other sounds', () => {
      expect(SAMPLES.caw?.gain).toBeGreaterThan(0);
      expect(SAMPLES.caw?.gain).toBeLessThan(0.2);
      expect(SAMPLES.caw?.source).toMatch(/^data:audio\/wav;base64,/);
    });

    it('uses the cached decode on the second caw', async () => {
      const { output, clipsStarted } = fakeOutput();
      const readClip = vi.fn(() => bytes);
      const player = createSoundPlayer(() => output, readClip);
      player.setEnabled(true);

      player.play('caw');
      await flush();
      player.play('caw');
      await flush();

      expect(readClip).toHaveBeenCalledOnce();
      expect(output.decodeAudioData).toHaveBeenCalledOnce();
      expect(clipsStarted).toHaveLength(2);
    });

    it('stays silent, without throwing, when the clip cannot be read, and tries again later', async () => {
      const { output, clipsStarted } = fakeOutput();
      const readClip = vi
        .fn()
        .mockImplementationOnce(() => {
          throw new Error('bad base64');
        })
        .mockReturnValue(bytes);
      const player = createSoundPlayer(() => output, readClip);
      player.setEnabled(true);

      expect(() => player.play('caw')).not.toThrow();
      await flush();
      expect(clipsStarted).toHaveLength(0);

      player.play('caw');
      await flush();
      expect(clipsStarted).toHaveLength(1);
    });

    it('stays silent when the clip cannot be decoded', async () => {
      const { output, clipsStarted } = fakeOutput();
      vi.mocked(output.decodeAudioData).mockRejectedValueOnce(new Error('bad data'));
      const player = createSoundPlayer(
        () => output,
        () => bytes,
      );
      player.setEnabled(true);

      player.play('caw');
      await flush();

      expect(clipsStarted).toHaveLength(0);
    });

    it('does not play the clip when sounds were turned off while it loaded', async () => {
      const { output, clipsStarted } = fakeOutput();
      const player = createSoundPlayer(
        () => output,
        () => bytes,
      );
      player.setEnabled(true);

      player.play('caw');
      player.setEnabled(false);
      await flush();

      expect(clipsStarted).toHaveLength(0);
    });

    it('plays nothing while sounds are off', async () => {
      const readClip = vi.fn(() => bytes);
      const player = createSoundPlayer(() => fakeOutput().output, readClip);

      player.play('caw');
      await flush();

      expect(readClip).not.toHaveBeenCalled();
    });
  });

  it('has a short sound for every moment', () => {
    for (const tones of Object.values(SOUNDS)) {
      const end = Math.max(...tones.map(({ at, duration }) => at + duration));
      expect(tones.length).toBeGreaterThan(0);
      expect(end).toBeLessThan(0.6);
    }
  });
});
