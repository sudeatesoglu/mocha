// Guards the bundled Adult skin (the raven, #270): it must pass both stages of
// skin validation, or Mocha would fall back to the blocky placeholder. Lives with
// the main-process tests because it reads files with Node APIs, like default-skin.test.ts.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { ANIMATION_NAMES, checkSkinImage, parseSkinManifest } from '@mocha/core';
import { describe, expect, it } from 'vitest';

const SKIN_DIR = join(import.meta.dirname, '../renderer/skins/adult');
const FRONT = ['stare', 'startle', 'gape'] as const;
/** The frames of the sheet where the eye is open and a pupil follows the cursor. */
const OPEN_EYE_FRAMES = [0, 2, 3, 4, 5];
/** Standing blink, sit with the eye shut (sleep), and the front-on frames, whose pupils are in the art. */
const NO_EYE_ANCHOR_FRAMES = [1, 6, 7, 8, 9];
const FRAME = 64;

/** Reads a PNG the sheet generator wrote (8-bit RGBA, filter 0): alpha and red of each pixel. */
function readPixels(png: Buffer): { width: number; at: (x: number, y: number) => number[] } {
  const width = png.readUInt32BE(16);
  const chunks: Buffer[] = [];
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) {
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT') {
      chunks.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
    }
  }
  const raw = inflateSync(Buffer.concat(chunks));
  return {
    width,
    at: (x, y) => [
      ...raw.subarray(y * (width * 4 + 1) + 1 + x * 4, y * (width * 4 + 1) + 5 + x * 4),
    ],
  };
}

/**
 * The sha-256 of sprite.png. A change to the sheet must be deliberate: update
 * this with the new art, and say so in the pull request.
 */
const SPRITE_SHA256 = '64ff8a3fea98c8fc189fbd33343fe7de4eded1d89b0e1836ed1974d07b6a8db7';

describe('adult skin', () => {
  const parsed = parseSkinManifest(
    JSON.parse(readFileSync(join(SKIN_DIR, 'manifest.json'), 'utf8')),
  );
  if (!parsed.ok) throw new Error(parsed.errors.join('; '));
  const manifest = parsed.value;
  const sprite = readFileSync(join(SKIN_DIR, manifest.image));

  it('has a valid manifest with 64 px frames, facing right', () => {
    expect(manifest.frameSize).toEqual({ width: 64, height: 64 });
    expect(manifest.facing).toBe('right');
  });

  it('matches its sprite sheet, so every frame lies inside the sheet', () => {
    const size = { width: sprite.readUInt32BE(16), height: sprite.readUInt32BE(20) };

    expect(size.height).toBe(64);
    expect(checkSkinImage(manifest, size)).toEqual([]);
  });

  it('provides every animation, front-on stare, startle and gape included', () => {
    expect(Object.keys(manifest.animations).sort()).toEqual([...ANIMATION_NAMES].sort());
    for (const name of FRONT) expect(manifest.animations[name]?.loop).toBe(false);
  });

  it('gives the wing frames in the order the flight picks them: up, level, down', () => {
    const fly = manifest.animations.fly;

    expect(fly?.frames.map((frame) => frame.index)).toEqual([3, 5, 4]);
  });

  it('gives the front frames neck and head anchors, so a hat and scarf stay on', () => {
    for (const name of FRONT) {
      for (const frame of manifest.animations[name]?.frames ?? []) {
        expect(frame.anchors?.neck).toBeDefined();
        expect(frame.anchors?.head).toBeDefined();
      }
    }
  });

  const frames = Object.values(manifest.animations).flatMap((animation) => animation?.frames ?? []);

  it('gives every frame feet, a neck and a head, so the shadow and accessories always have an anchor', () => {
    expect(
      frames.every((frame) => frame.anchors?.feet && frame.anchors.neck && frame.anchors.head),
    ).toBe(true);
  });

  it('gives every open-eye frame an eye anchor, so the pupil follows the cursor', () => {
    for (const frame of frames.filter(({ index }) => OPEN_EYE_FRAMES.includes(index))) {
      expect(frame.anchors?.eye).toBeDefined();
    }
  });

  it('gives no eye anchor to a closed eye or to the front-on frames', () => {
    for (const frame of frames.filter(({ index }) => NO_EYE_ANCHOR_FRAMES.includes(index))) {
      expect(frame.anchors?.eye).toBeUndefined();
    }
  });

  it('draws a light iris around every eye anchor, so the pupil and its largest gaze offset stay inside the eye', () => {
    const { width, at } = readPixels(sprite);
    expect(width).toBe(FRAME * 10);
    for (const frame of frames) {
      const eye = frame.anchors?.eye;
      if (!eye) continue;
      // The pupil is 2x2 at the anchor and moves one pixel either way: a 4x4 area.
      for (let y = eye.y - 1; y <= eye.y + 2; y++) {
        for (let x = eye.x - 1; x <= eye.x + 2; x++) {
          const [red = 0, green = 0, blue = 0, alpha = 0] = at(frame.index * FRAME + x, y);
          expect(alpha).toBe(255);
          expect(red + green + blue).toBeGreaterThan(450);
        }
      }
    }
  });

  it('has the sprite sheet it was made with', () => {
    expect(createHash('sha256').update(sprite).digest('hex')).toBe(SPRITE_SHA256);
  });
});
