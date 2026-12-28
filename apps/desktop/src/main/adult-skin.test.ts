// Guards the bundled Adult skin (the raven, #270): it must pass both stages of
// skin validation, or Mocha would fall back to the blocky placeholder. Lives with
// the main-process tests because it reads files with Node APIs, like default-skin.test.ts.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ANIMATION_NAMES, checkSkinImage, parseSkinManifest } from '@mocha/core';
import { describe, expect, it } from 'vitest';

const SKIN_DIR = join(import.meta.dirname, '../renderer/skins/adult');
const FRONT = ['stare', 'startle', 'gape'] as const;

/**
 * The sha-256 of sprite.png. A change to the sheet must be deliberate: update
 * this with the new art, and say so in the pull request.
 */
const SPRITE_SHA256 = '93cef3bc66d259ac78ab5ea6f07a8882938fdecad95ed937df0ca78ef4232a19';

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

  it('gives the front frames no eye anchor, so no pupil is drawn on the art', () => {
    const frames = Object.values(manifest.animations).flatMap(
      (animation) => animation?.frames ?? [],
    );

    expect(frames.some((frame) => frame.anchors?.eye !== undefined)).toBe(false);
  });

  it('gives every frame feet and a neck, so the shadow and accessories always have an anchor', () => {
    const frames = Object.values(manifest.animations).flatMap(
      (animation) => animation?.frames ?? [],
    );

    expect(frames.every((frame) => frame.anchors?.feet && frame.anchors.neck)).toBe(true);
  });

  it('has the sprite sheet it was made with', () => {
    expect(createHash('sha256').update(sprite).digest('hex')).toBe(SPRITE_SHA256);
  });
});
