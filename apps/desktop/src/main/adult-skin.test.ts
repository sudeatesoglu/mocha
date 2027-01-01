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
const OPEN_EYE_FRAMES = [0, 2, 3, 4, 5, 10, 11, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24];
/**
 * Standing blink, sit with the eye shut (sleep), the front-on frames and the head turned back
 * (lookFar): their pupils are in the art or the eye is shut.
 */
const NO_EYE_ANCHOR_FRAMES = [1, 6, 7, 8, 9, 12];
const FRAME_COUNT = 48;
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
const SPRITE_SHA256 = 'c490a9459d0d8999f97bd027e438a498ad54b71a0e7d63af2557cfda179dcc54';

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
    expect(width).toBe(FRAME * FRAME_COUNT);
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

  it('uses every frame of the sheet, and only frames that exist', () => {
    const used = new Set(frames.map((frame) => frame.index));

    expect([...used].sort((a, b) => a - b)).toEqual(
      Array.from({ length: FRAME_COUNT }, (_, i) => i),
    );
  });

  it('breathes on the ritual rhythm: 12 s, in 3, hold 3, out 3, hold 3', () => {
    const breathe = manifest.animations.breathe;

    expect(breathe?.loop).toBe(true);
    expect(breathe?.frames.reduce((total, frame) => total + frame.durationMs, 0)).toBe(12000);
  });

  it('hops in three frames: crouch, up, land', () => {
    const hop = manifest.animations.hop;

    expect(hop?.loop).toBe(false);
    expect(hop?.frames.map((frame) => frame.index)).toEqual([15, 16, 17]);
  });

  it('shows the Stretch ritual its own poses, not the standing frame', () => {
    const indexes = (name: 'shoulderRoll' | 'reachUp' | 'leanLeft' | 'leanRight') =>
      manifest.animations[name]?.frames.map((frame) => frame.index);

    expect(indexes('shoulderRoll')).toEqual([0, 20, 21, 20, 0]);
    expect(indexes('reachUp')).toEqual([0, 22]);
    expect(indexes('leanLeft')).toEqual([0, 23, 0]);
    expect(indexes('leanRight')).toEqual([0, 24, 0]);
  });

  it('tilts for 1.8 s and comes back to the neutral head for 1.2 s, each way', () => {
    for (const [name, tilt] of [
      ['tiltLeft', 14],
      ['tiltRight', 13],
    ] as const) {
      const animation = manifest.animations[name];

      expect(animation?.loop).toBe(true);
      expect(animation?.frames.map((frame) => [frame.index, frame.durationMs])).toEqual([
        [tilt, 1800],
        [0, 1200],
      ]);
    }
  });

  it('leans the body by moving the head anchors with it', () => {
    const head = (index: number) =>
      frames.find((frame) => frame.index === index)?.anchors?.head?.x ?? 0;

    expect(head(23)).toBeLessThan(head(0));
    expect(head(24)).toBeGreaterThan(head(0));
  });

  it('keeps every head anchor at least 3 px below the top of the frame, so the hat fits above the crown', () => {
    for (const frame of frames) expect(frame.anchors?.head?.y).toBeGreaterThanOrEqual(3);
  });

  it('raises ragged feathers above the crown of the standing frame, without moving the head anchor', () => {
    const { at } = readPixels(sprite);
    const crown = manifest.animations.idle.frames[0]?.anchors?.head;
    const rows = [0, 1, 2].map((y) =>
      Array.from({ length: FRAME }, (_, x) => at(x, y)[3]).filter((alpha) => alpha === 255),
    );

    expect(crown?.y).toBe(3);
    expect(rows.every((row) => row.length > 0)).toBe(true);
    expect(rows[0]?.length).toBeLessThan(rows[2]?.length ?? 0);
  });

  it('dances with its eyes shut or on the turned-back head, so no pupil is drawn', () => {
    for (const name of ['danceNod', 'danceSway', 'danceHop', 'headBob', 'easeOff'] as const) {
      for (const { anchors } of manifest.animations[name]?.frames ?? []) {
        expect(anchors?.eye).toBeUndefined();
      }
    }
  });

  it('eases off once, and loops the dances and the head-bob', () => {
    for (const name of ['danceNod', 'danceSway', 'danceHop', 'headBob'] as const) {
      expect(manifest.animations[name]?.loop).toBe(true);
    }
    expect(manifest.animations.easeOff?.loop).toBe(false);
  });

  it('has the sprite sheet it was made with', () => {
    expect(createHash('sha256').update(sprite).digest('hex')).toBe(SPRITE_SHA256);
  });
});
