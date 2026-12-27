import { describe, expect, it, vi } from 'vitest';
import { createSoundPlayer } from './sound-player.ts';
import { SOUNDS } from './sound-recipes.ts';

/** An audio output that records what is played, at a fixed time. */
function fakeOutput(currentTime = 10) {
  const tones: { type: string; frequency: number; start: number; stop: number }[] = [];
  const peaks: number[] = [];
  const glides: { from: number; begin: number; to: number; end: number }[] = [];
  const filters: { type: string; frequency: number; Q: number }[] = [];
  const gains: { value: number }[] = [];
  const output = {
    currentTime,
    destination: 'speakers',
    close: vi.fn(async () => {}),
    createOscillator() {
      const oscillator = {
        type: '',
        frequency: {
          value: 0,
          setValueAtTime: vi.fn((value: number, when: number) => {
            oscillator.frequency.value = value;
            glides.push({ from: value, begin: when, to: 0, end: 0 });
          }),
          exponentialRampToValueAtTime: vi.fn((value: number, when: number) => {
            const last = glides.at(-1);
            if (last) {
              last.to = value;
              last.end = when;
            }
          }),
        },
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
    createBiquadFilter() {
      const filter = { type: '', frequency: { value: 0 }, Q: { value: 0 }, connect: vi.fn() };
      filters.push({
        get type() {
          return filter.type;
        },
        get frequency() {
          return filter.frequency.value;
        },
        get Q() {
          return filter.Q.value;
        },
      });
      return filter;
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
  return { output, tones, peaks, glides, filters, gains };
}

describe('createSoundPlayer', () => {
  it('plays nothing, and opens no audio output, while sounds are off', () => {
    const open = vi.fn();
    const player = createSoundPlayer(open);

    player.play('pet');

    expect(open).not.toHaveBeenCalled();
    expect(player.enabled).toBe(false);
  });

  it('plays the tones of a sound from now, quietly', () => {
    const { output, tones, peaks } = fakeOutput(10);
    const player = createSoundPlayer(() => output);
    player.setEnabled(true);

    player.play('ritualDone');

    expect(tones.map(({ frequency, start }) => [frequency, start])).toEqual(
      SOUNDS.ritualDone.map(({ frequency, at }) => [frequency, 10 + at]),
    );
    expect(tones.every(({ type }) => type === 'triangle')).toBe(true);
    expect(Math.max(...peaks)).toBeLessThanOrEqual(0.05);
  });

  it('plays a caw: two detuned sawtooth voices that glide down through a band-pass', () => {
    const { output, tones, glides, filters } = fakeOutput(10);
    const player = createSoundPlayer(() => output);
    player.setEnabled(true);

    player.play('caw');

    const voices = tones.filter(({ type }) => type === 'sawtooth');
    expect(voices).toHaveLength(2);
    expect(voices[0]?.frequency).not.toBe(voices[1]?.frequency);
    expect(glides).toHaveLength(2);
    for (const { from, begin, to, end } of glides) {
      expect(to).toBeLessThan(from);
      expect(begin).toBe(10);
      expect(end).toBeCloseTo(10.24);
    }
    expect(filters).toHaveLength(2);
    expect(
      filters.every(({ type, frequency, Q }) => type === 'bandpass' && frequency === 1200 && Q > 0),
    ).toBe(true);
  });

  it('gives the caw a rattle and a level of its own, never above 0.2 per tone', () => {
    const { output, tones, peaks, gains } = fakeOutput();
    const player = createSoundPlayer(() => output);
    player.setEnabled(true);

    player.play('caw');

    // Per voice: a pulse at 70 Hz next to the voice itself.
    expect(tones.filter(({ type }) => type === '')).toHaveLength(2);
    expect(tones.filter(({ frequency, type }) => type === '' && frequency === 70)).toHaveLength(2);
    expect(gains.some(({ value }) => value === 0.4)).toBe(true);
    expect(gains.some(({ value }) => value === 0.6)).toBe(true);
    expect(Math.max(...peaks)).toBeGreaterThan(0.05);
    expect(Math.max(...peaks)).toBeLessThanOrEqual(0.2);
    for (const tone of SOUNDS.caw) expect(tone.volume).toBeLessThanOrEqual(0.2);
  });

  it('plays the other sounds as before: no glide, filter or rattle', () => {
    const { output, glides, filters, gains } = fakeOutput();
    const player = createSoundPlayer(() => output);
    player.setEnabled(true);

    for (const kind of ['pet', 'reminder', 'ritualDone', 'found', 'comment'] as const) {
      player.play(kind);
    }

    expect(glides).toHaveLength(0);
    expect(filters).toHaveLength(0);
    expect(gains.every(({ value }) => value === 1)).toBe(true);
  });

  it('opens one audio output and reuses it', () => {
    const { output } = fakeOutput();
    const open = vi.fn(() => output);
    const player = createSoundPlayer(open);
    player.setEnabled(true);

    player.play('pet');
    player.play('found');

    expect(open).toHaveBeenCalledOnce();
  });

  it('closes the output when sounds are turned off, cutting what plays', () => {
    const { output } = fakeOutput();
    const open = vi.fn(() => output);
    const player = createSoundPlayer(open);
    player.setEnabled(true);
    player.play('reminder');

    player.setEnabled(false);
    player.play('reminder');

    expect(output.close).toHaveBeenCalledOnce();
    expect(open).toHaveBeenCalledOnce();
  });

  it('has a short sound for every moment', () => {
    for (const tones of Object.values(SOUNDS)) {
      const end = Math.max(...tones.map(({ at, duration }) => at + duration));
      expect(tones.length).toBeGreaterThan(0);
      expect(end).toBeLessThan(0.6);
    }
  });
});
