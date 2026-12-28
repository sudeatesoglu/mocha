// Renders the README's animated images with the app's own animator, appearance
// and effects, so they always show what the app really draws. Output is APNG:
// unlike GIF it has partial transparency, which the ground shadow needs.
//
// Run after changing a skin: pnpm --filter @mocha/desktop generate:readme-art
// (on Node 24: another Node version compresses the PNGs to other bytes). An
// optional argument writes the images to that folder instead of the README's.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { createPetAnimator, gazeOffset, parseSkinManifest } from '@mocha/core';
import { drawAccessories } from '../src/renderer/accessories.ts';
import { skinAppearance } from '../src/renderer/appearance.ts';
import { createBreathPuff } from '../src/renderer/breath-puff.ts';
import { createEffects } from '../src/renderer/effects.ts';

const SKINS_DIR = join(import.meta.dirname, '../src/renderer/skins');
const OUT_DIR = process.argv[2] ?? join(import.meta.dirname, '../../../docs/assets/readme');
/** The looks the README shows, by the name of their skin folder: the frame size of each. */
const LOOKS = { baby: 48, adult: 64 };
const STEP_MS = 50; // the same step as the app's game loop
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// --- reading the sprite sheet ---

/** Decodes an 8-bit RGBA, non-interlaced PNG. */
function decodePng(file) {
  const png = readFileSync(file);
  let width = 0;
  let height = 0;
  const data = [];
  for (let at = 8; at < png.length; ) {
    const length = png.readUInt32BE(at);
    const type = png.toString('latin1', at + 4, at + 8);
    const body = png.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      if (body[8] !== 8 || body[9] !== 6 || body[12] !== 0) {
        throw new Error('the sprite sheet must be an 8-bit RGBA, non-interlaced PNG');
      }
    }
    if (type === 'IDAT') data.push(body);
    at += length + 12;
  }

  const raw = inflateSync(Buffer.concat(data));
  const stride = width * 4;
  const pixels = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i++) {
      const value = raw[y * (stride + 1) + 1 + i];
      const left = i >= 4 ? pixels[y * stride + i - 4] : 0;
      const up = y > 0 ? pixels[(y - 1) * stride + i] : 0;
      const corner = y > 0 && i >= 4 ? pixels[(y - 1) * stride + i - 4] : 0;
      const estimate = left + up - corner;
      const distances = [left, up, corner].map((n) => Math.abs(estimate - n));
      const paeth = [left, up, corner][distances.indexOf(Math.min(...distances))];
      const predictor = [0, left, up, (left + up) >> 1, paeth][filter];
      pixels[y * stride + i] = value + predictor;
    }
  }
  return { width, height, data: pixels };
}

// --- a software canvas with the calls the app's drawing code uses ---

function parseColor(style) {
  if (style.startsWith('#')) {
    const n = Number.parseInt(style.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
  }
  const [r, g, b, a] = style.match(/[\d.]+/g).map(Number);
  return [r, g, b, Math.round(a * 255)];
}

function createCanvas(size) {
  const pixels = new Uint8Array(size * size * 4);

  function blend(x, y, [r, g, b, a]) {
    if (x < 0 || y < 0 || x >= size || y >= size || a === 0) return;
    const at = (y * size + x) * 4;
    const under = pixels[at + 3];
    const alpha = a + (under * (255 - a)) / 255;
    const mix = (top, bottom) => (top * a + (bottom * under * (255 - a)) / 255) / alpha;
    pixels[at] = mix(r, pixels[at]);
    pixels[at + 1] = mix(g, pixels[at + 1]);
    pixels[at + 2] = mix(b, pixels[at + 2]);
    pixels[at + 3] = alpha;
  }

  return {
    pixels,
    fillStyle: '#000000',
    fillRect(x, y, width, height) {
      const color = parseColor(this.fillStyle);
      for (let dy = 0; dy < height; dy++) {
        for (let dx = 0; dx < width; dx++) blend(x + dx, y + dy, color);
      }
    },
    drawImage(image, sx, sy, width, height, dx, dy) {
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const at = ((sy + y) * image.width + sx + x) * 4;
          blend(dx + x, dy + y, [...image.data.subarray(at, at + 4)]);
        }
      }
    },
  };
}

/**
 * Adds a 1px paper-white outline around dark pixels, so the black raven reads
 * on dark pages. Bright effects (z's, stars, the heart) need no outline, and
 * it would turn small ones into blobs.
 */
function withHalo(pixels, size) {
  const result = pixels.slice();
  const solid = (x, y) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return false;
    const at = (y * size + x) * 4;
    const brightness = (pixels[at] + pixels[at + 1] + pixels[at + 2]) / 3;
    return pixels[at + 3] >= 128 && brightness < 60;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const at = (y * size + x) * 4;
      if (pixels[at + 3] >= 128) continue;
      if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) {
        result.set([0xf2, 0xee, 0xe6, 255], at);
      }
    }
  }
  return result;
}

// --- encoding ---

function scaled(pixels, frameSize, scale) {
  const size = frameSize * scale;
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    const start = y * (size * 4 + 1);
    for (let x = 0; x < size; x++) {
      const from = (Math.floor(y / scale) * frameSize + Math.floor(x / scale)) * 4;
      rows.set(pixels.subarray(from, from + 4), start + 1 + x * 4);
    }
  }
  return deflateSync(rows, { level: 9 });
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** Encodes frames ({ pixels, ms }) as a looping APNG. */
function encodeApng(frames, frameSize, scale) {
  const size = frameSize * scale;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const animation = Buffer.alloc(8);
  animation.writeUInt32BE(frames.length, 0); // the second field, 0, loops forever

  let sequence = 0;
  const parts = [PNG_SIGNATURE, chunk('IHDR', header), chunk('acTL', animation)];
  frames.forEach(({ pixels, ms }, index) => {
    const control = Buffer.alloc(26);
    control.writeUInt32BE(sequence++, 0);
    control.writeUInt32BE(size, 4);
    control.writeUInt32BE(size, 8);
    control.writeUInt16BE(ms, 20);
    control.writeUInt16BE(1000, 22); // the delay is in milliseconds
    control[24] = 1; // clear before the next frame, or transparency piles up
    parts.push(chunk('fcTL', control));
    const data = scaled(pixels, frameSize, scale);
    if (index === 0) {
      parts.push(chunk('IDAT', data));
    } else {
      const number = Buffer.alloc(4);
      number.writeUInt32BE(sequence++);
      parts.push(chunk('fdAT', Buffer.concat([number, data])));
    }
  });
  parts.push(chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(parts);
}

// --- scenes ---

/** A seeded generator, so repeated runs produce identical files. */
function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

/**
 * Steps the app's own code for `durationMs`, merging identical frames.
 * `timeline` plays animations at given times, like a ritual's steps, and
 * `look` is what Mocha wears. `skin` is the loaded skin of the look shown.
 */
function renderScene(skin, { durationMs, start, timeline = [], look, gazeAt, seed = 1 }) {
  const appearance = skinAppearance(skin);
  const size = skin.manifest.frameSize.width;
  const facesRight = skin.manifest.facing === 'right';
  const breathPuff = createBreathPuff(skin.manifest.animations);
  const animator = createPetAnimator(skin.manifest.animations, { random: seededRandom(seed) });
  const effects = createEffects();
  start?.(animator, effects);

  const frames = [];
  for (let t = 0; t < durationMs; t += STEP_MS) {
    for (const [at, name] of timeline) if (at === t) animator.play(name);
    const canvas = createCanvas(size);
    const eye = appearance.eyeCenter(animator.frame);
    const gaze = gazeAt && eye ? gazeOffset(eye, gazeAt(t)) : { x: 0, y: 0 };
    appearance.draw(canvas, { frame: animator.frame, hovered: false, gaze });
    if (look) {
      const anchors = {
        head: appearance.head(animator.frame),
        neck: appearance.neck(animator.frame),
      };
      drawAccessories(canvas, anchors, look, skin.name);
    }
    effects.draw(canvas, {
      head: appearance.head(animator.frame),
      feet: appearance.feet(animator.frame),
      // The cloud of an out-breath drifts to the right of the beak (see the renderer's index.ts).
      beak: facesRight ? appearance.beak(animator.frame) : undefined,
    });

    const last = frames.at(-1);
    if (last && Buffer.compare(last.pixels, canvas.pixels) === 0) {
      last.ms += STEP_MS;
    } else {
      frames.push({ pixels: canvas.pixels, ms: STEP_MS });
    }
    animator.update(STEP_MS);
    if (breathPuff.update(animator.current, STEP_MS)) effects.add('breath');
    effects.update(STEP_MS);
  }
  return frames;
}

const SCENES = {
  hero: { scale: 5, durationMs: 9_000, seed: 7 },
  pet: {
    scale: 3,
    durationMs: 2_400,
    start: (animator, effects) => {
      animator.play('hop');
      effects.add('heart');
    },
  },
  dizzy: {
    scale: 3,
    durationMs: 2_400,
    start: (animator, effects) => {
      animator.play('dizzy');
      effects.add('stars');
    },
  },
  watch: {
    scale: 3,
    durationMs: 3_200,
    // The cursor circles Mocha, so the pupil looks all the way around.
    gazeAt: (t) => {
      const angle = (t / 3_200) * 2 * Math.PI;
      return { x: 24 + 30 * Math.cos(angle), y: 20 + 30 * Math.sin(angle) };
    },
  },
  sleep: { scale: 3, durationMs: 2_400, start: (animator) => animator.play('sleep') },
  // One whole loop of each, so the images repeat without a jump.
  focus: { scale: 3, durationMs: 8_100, start: (animator) => animator.setFocus(true) },
  breathe: { scale: 3, durationMs: 12_000, timeline: [[0, 'breathe']] },
  // A few stretch steps, shortened.
  stretch: {
    scale: 3,
    durationMs: 9_000,
    timeline: [
      [0, 'shoulderRoll'],
      [2_500, 'reachUp'],
      [5_000, 'leanLeft'],
      [7_000, 'leanRight'],
    ],
  },
  tired: { scale: 3, durationMs: 11_250, start: (animator) => animator.setTired(true) },
  // Keeping the user company in the browser: one whole loop of each.
  readAlong: {
    scale: 3,
    durationMs: 4_200,
    start: (animator) => animator.setBrowsing('readAlong'),
  },
  movie: { scale: 3, durationMs: 7_400, start: (animator) => animator.setBrowsing('watch') },
  music: { scale: 3, durationMs: 2_400, start: (animator) => animator.setBrowsing('bob') },
  shiny: { scale: 3, durationMs: 1_800, start: (animator) => animator.setBrowsing('shiny') },
  // Dressed up in things Mocha found: one idle breath, then a hop.
  dressed: {
    scale: 3,
    durationMs: 2_400,
    look: { neck: 'redScarf', hat: 'hatFeather' },
    timeline: [[1_600, 'hop']],
  },
  // The Adult look. Its art is 64 px, so its images are a size larger.
  'adult-hero': { skin: 'adult', scale: 4, durationMs: 9_000, seed: 7 },
  // One idle breath, then a hop, in a feather and a scarf.
  'adult-dressed': {
    skin: 'adult',
    scale: 3,
    durationMs: 3_600,
    look: { neck: 'redScarf', hat: 'hatFeather' },
    timeline: [[3_200, 'hop']],
  },
  // One whole 12 s breath, with the cloud on the out-breath.
  'adult-breathe': {
    skin: 'adult',
    scale: 3,
    durationMs: 12_000,
    timeline: [[0, 'breathe']],
  },
  // The shrug, the reach, a lean and a tilt, each for about one round.
  'adult-stretch': {
    skin: 'adult',
    scale: 3,
    durationMs: 11_500,
    timeline: [
      [0, 'shoulderRoll'],
      [2_500, 'reachUp'],
      [4_900, 'leanLeft'],
      [8_500, 'tiltLeft'],
    ],
  },
};

// --- main ---

const SKINS = {};
for (const name of Object.keys(LOOKS)) {
  const dir = join(SKINS_DIR, name);
  const parsed = parseSkinManifest(JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')));
  if (!parsed.ok) throw new Error(`invalid ${name} skin: ${parsed.errors.join('; ')}`);
  const { frameSize } = parsed.value;
  if (frameSize.width !== LOOKS[name])
    throw new Error(`the ${name} frames are not ${LOOKS[name]} px`);
  SKINS[name] = { name, manifest: parsed.value, image: decodePng(join(dir, parsed.value.image)) };
}

mkdirSync(OUT_DIR, { recursive: true });
for (const [name, scene] of Object.entries(SCENES)) {
  const skin = SKINS[scene.skin ?? 'baby'];
  const size = LOOKS[skin.name];
  const frames = renderScene(skin, scene);
  const dark = frames.map(({ pixels, ms }) => ({ pixels: withHalo(pixels, size), ms }));
  writeFileSync(join(OUT_DIR, `${name}-light.png`), encodeApng(frames, size, scene.scale));
  writeFileSync(join(OUT_DIR, `${name}-dark.png`), encodeApng(dark, size, scene.scale));
  process.stdout.write(`${name}: ${frames.length} frames\n`);
}
