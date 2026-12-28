import type { SoundKind } from '../shared/sounds.ts';
import { SAMPLES, SOUNDS } from './sound-recipes.ts';

/** The part of the Web Audio API the player uses; AudioContext fits it. */
export interface AudioOutput {
  readonly currentTime: number;
  readonly destination: unknown;
  createOscillator(): {
    type: string;
    frequency: { value: number };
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
  createBufferSource(): {
    buffer: unknown;
    connect(target: unknown): unknown;
    start(when?: number): void;
  };
  decodeAudioData(data: ArrayBuffer): Promise<unknown>;
  close(): Promise<void>;
}

/** Turns the clip the build put in the script (a base64 data string) into its bytes. */
export type ClipReader = (source: string) => ArrayBuffer;

/** Quiet on purpose: Mocha sits beside the user's work. */
const VOLUME = 0.05;
/** Fades in and out, so tones do not click. */
const FADE = 0.01;

/**
 * Plays Mocha's sounds, only while sounds are on. The audio output is made
 * on the first sound and closed when sounds are turned off, which also
 * cuts a sound that is still playing.
 */
export function createSoundPlayer(openOutput: () => AudioOutput, readClip: ClipReader) {
  let enabled = false;
  let output: AudioOutput | undefined;
  /** Each clip is fetched and decoded once; a failure is not kept, so the next play tries again. */
  const clips = new Map<string, Promise<unknown>>();

  function decodeClip(from: AudioOutput, source: string): Promise<unknown> {
    let clip = clips.get(source);
    if (clip === undefined) {
      clip = Promise.resolve()
        .then(() => readClip(source))
        .then((bytes) => from.decodeAudioData(bytes))
        .catch(() => {
          clips.delete(source);
          return undefined;
        });
      clips.set(source, clip);
    }
    return clip;
  }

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
      const sample = SAMPLES[kind];
      if (sample !== undefined) {
        const to = output;
        void decodeClip(to, sample.source).then((buffer) => {
          // Silent when the clip could not be read, or sounds were turned off meanwhile.
          if (buffer === undefined || output !== to) return;
          const source = to.createBufferSource();
          source.buffer = buffer;
          const level = to.createGain();
          level.gain.value = sample.gain;
          source.connect(level);
          level.connect(to.destination);
          source.start();
        });
        return;
      }
      const start = output.currentTime;
      for (const tone of SOUNDS[kind as Exclude<SoundKind, 'caw'>]) {
        const begin = start + tone.at;
        const end = begin + tone.duration;
        const oscillator = output.createOscillator();
        oscillator.type = tone.wave;
        oscillator.frequency.value = tone.frequency;
        const gain = output.createGain();
        gain.gain.setValueAtTime(0, begin);
        gain.gain.linearRampToValueAtTime(VOLUME, begin + FADE);
        gain.gain.linearRampToValueAtTime(0, end);
        oscillator.connect(gain);
        gain.connect(output.destination);
        oscillator.start(begin);
        oscillator.stop(end + FADE);
      }
    },
  };
}
