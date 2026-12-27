import type { SoundKind } from '../shared/sounds.ts';
import { SOUNDS } from './sound-recipes.ts';

/** The part of the Web Audio API the player uses; AudioContext fits it. */
export interface AudioOutput {
  readonly currentTime: number;
  readonly destination: unknown;
  createOscillator(): {
    type: string;
    frequency: {
      value: number;
      setValueAtTime(value: number, when: number): unknown;
      exponentialRampToValueAtTime(value: number, when: number): unknown;
    };
    connect(target: unknown): unknown;
    start(when: number): void;
    stop(when: number): void;
  };
  createGain(): {
    gain: {
      value: number;
      setValueAtTime(value: number, when: number): unknown;
      linearRampToValueAtTime(value: number, when: number): unknown;
    };
    connect(target: unknown): unknown;
  };
  createBiquadFilter(): {
    type: string;
    frequency: { value: number };
    Q: { value: number };
    connect(target: unknown): unknown;
  };
  close(): Promise<void>;
}

/** Quiet on purpose: Mocha sits beside the user's work. */
const VOLUME = 0.05;
/** How narrow the band-pass of a filtered tone is. */
const FILTER_Q = 1.5;
/** A rattle swings the loudness between these shares of the level. */
const RATTLE_BASE = 0.6;
const RATTLE_DEPTH = 0.4;
/** Fades in and out, so tones do not click. */
const FADE = 0.01;

/**
 * Plays Mocha's sounds, only while sounds are on. The audio output is made
 * on the first sound and closed when sounds are turned off, which also
 * cuts a sound that is still playing.
 */
export function createSoundPlayer(openOutput: () => AudioOutput) {
  let enabled = false;
  let output: AudioOutput | undefined;

  return {
    get enabled() {
      return enabled;
    },
    setEnabled(next: boolean): void {
      enabled = next;
      if (!next && output) {
        void output.close();
        output = undefined;
      }
    },
    play(kind: SoundKind): void {
      if (!enabled) return;
      output ??= openOutput();
      const start = output.currentTime;
      for (const tone of SOUNDS[kind]) {
        const begin = start + tone.at;
        const end = begin + tone.duration;
        const oscillator = output.createOscillator();
        oscillator.type = tone.wave;
        if (tone.endFrequency === undefined) {
          oscillator.frequency.value = tone.frequency;
        } else {
          oscillator.frequency.setValueAtTime(tone.frequency, begin);
          oscillator.frequency.exponentialRampToValueAtTime(tone.endFrequency, end);
        }
        const gain = output.createGain();
        gain.gain.setValueAtTime(0, begin);
        gain.gain.linearRampToValueAtTime(tone.volume ?? VOLUME, begin + FADE);
        gain.gain.linearRampToValueAtTime(0, end);
        oscillator.connect(gain);
        // The chain after the fade: a rattle, then a filter, then the speakers.
        let last: { connect(target: unknown): unknown } = gain;
        if (tone.rattle !== undefined) {
          const rattle = output.createGain();
          rattle.gain.value = RATTLE_BASE;
          const swing = output.createGain();
          swing.gain.value = RATTLE_DEPTH;
          const pulse = output.createOscillator();
          pulse.frequency.value = tone.rattle;
          pulse.connect(swing);
          swing.connect(rattle.gain);
          pulse.start(begin);
          pulse.stop(end + FADE);
          last.connect(rattle);
          last = rattle;
        }
        if (tone.filter !== undefined) {
          const filter = output.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.value = tone.filter;
          filter.Q.value = FILTER_Q;
          last.connect(filter);
          last = filter;
        }
        last.connect(output.destination);
        oscillator.start(begin);
        oscillator.stop(end + FADE);
      }
    },
  };
}
