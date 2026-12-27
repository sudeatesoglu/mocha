import type { SoundKind } from '../shared/sounds.ts';
import cawUrl from './sounds/caw.wav?url';

/** One tone of a sound: its pitch, when it starts and how long it lasts, in seconds. */
export interface Tone {
  frequency: number;
  at: number;
  duration: number;
  wave: 'sine' | 'triangle' | 'square' | 'sawtooth';
}

// Pitches of the notes used, in Hz.
const C5 = 523.25;
const E5 = 659.25;
const G5 = 783.99;
const A5 = 880;
const C6 = 1046.5;
const E6 = 1318.51;
const G6 = 1567.98;

/**
 * Mocha's chiptune sounds as data: short, quiet phrases made from tones,
 * synthesized at play time. The caw is the one recording, in SAMPLES below.
 */
export const SOUNDS: Readonly<Record<Exclude<SoundKind, 'caw'>, readonly Tone[]>> = {
  // Two quick rising chirps.
  pet: [
    { frequency: A5, at: 0, duration: 0.06, wave: 'triangle' },
    { frequency: E6, at: 0.07, duration: 0.07, wave: 'triangle' },
  ],
  // A soft call, falling: time for a break, no alarm.
  reminder: [
    { frequency: G5, at: 0, duration: 0.14, wave: 'sine' },
    { frequency: E5, at: 0.18, duration: 0.2, wave: 'sine' },
  ],
  // A rising arpeggio: done together.
  ritualDone: [
    { frequency: C5, at: 0, duration: 0.12, wave: 'triangle' },
    { frequency: E5, at: 0.12, duration: 0.12, wave: 'triangle' },
    { frequency: G5, at: 0.24, duration: 0.2, wave: 'triangle' },
  ],
  // A tiny two-note chirp, falling: a word from Mocha, not a call.
  comment: [
    { frequency: E6, at: 0, duration: 0.05, wave: 'triangle' },
    { frequency: C6, at: 0.06, duration: 0.07, wave: 'triangle' },
  ],
  // High twinkles, like the sparkle on the desktop.
  found: [
    { frequency: C6, at: 0, duration: 0.08, wave: 'sine' },
    { frequency: G6, at: 0.09, duration: 0.08, wave: 'sine' },
    { frequency: E6, at: 0.18, duration: 0.14, wave: 'sine' },
  ],
};

/** A sound that is a recorded clip, not synthesized tones. */
export interface Sample {
  /** Where the built app serves the clip from: a file of the app, never a data: URL. */
  url: string;
  /**
   * How loud the clip plays, 0 to 1. The clip is normalised to -3 dBFS, so this
   * one number sets its loudness: 0.087 puts its RMS where the old synthesized
   * caw had it. Change only this to make the caw louder or softer.
   */
  gain: number;
}

/** The sounds played from a recording; the raven call (see docs/skins.md, Credits). */
export const SAMPLES: Readonly<Partial<Record<SoundKind, Sample>>> = {
  caw: { url: cawUrl, gain: 0.087 },
};
