// Guards the bundled default skin: it must always pass both validation
// stages, or Mocha would fall back to the blocky placeholder. Lives with the
// main-process tests because it reads files with Node APIs.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ANIMATION_NAMES, checkSkinImage, parseSkinManifest } from '@mocha/core';
import { describe, expect, it } from 'vitest';
import { LOOK_SPRITE_SIZES } from '../shared/looks.ts';

const SKIN_DIR = join(import.meta.dirname, '../renderer/skins/baby');

/** Width and height from a PNG's IHDR chunk. */
function pngSize(file: string) {
  const png = readFileSync(file);
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

describe('baby skin', () => {
  const parsed = parseSkinManifest(
    JSON.parse(readFileSync(join(SKIN_DIR, 'manifest.json'), 'utf8')),
  );

  it('has a valid manifest', () => {
    expect(parsed.ok ? [] : parsed.errors).toEqual([]);
  });

  it('matches its sprite sheet', () => {
    if (!parsed.ok) throw new Error('manifest is invalid');
    const size = pngSize(join(SKIN_DIR, parsed.value.image));

    expect(checkSkinImage(parsed.value, size)).toEqual([]);
  });

  it('uses the frame size the Baby window is built from', () => {
    if (!parsed.ok) throw new Error('manifest is invalid');
    const size = LOOK_SPRITE_SIZES.baby;

    expect(parsed.value.frameSize).toEqual({ width: size, height: size });
  });

  // A change to the art must be deliberate: update these, and say so in the pull request.
  it('has the sheet and manifest the generator wrote', () => {
    const sha = (file: string) =>
      createHash('sha256')
        .update(readFileSync(join(SKIN_DIR, file)))
        .digest('hex');

    expect(sha('sprite.png')).toBe(
      'afd3f6279811655ae9f4aea1708bfd2c95821aefd03895f55ea55a62d4cae4bc',
    );
    expect(sha('manifest.json')).toBe(
      '0181e0fd7d25691cb9995000254ef8a17cc08c0af9fa0773ab04754b335bf418',
    );
  });

  it('provides every animation, so no state falls back to idle', () => {
    if (!parsed.ok) throw new Error('manifest is invalid');
    // Baby has no front-on frames; stare, startle and gape come with the
    // Adult skin (#270, #275), and a skin without them shows its base pose.
    const awaitingArt = ['stare', 'startle', 'gape'];
    const expected = ANIMATION_NAMES.filter((name) => !awaitingArt.includes(name));

    expect(Object.keys(parsed.value.animations).sort()).toEqual([...expected].sort());
  });

  it('gives every frame feet, so the shadow and dust always have an anchor', () => {
    if (!parsed.ok) throw new Error('manifest is invalid');
    const frames = Object.values(parsed.value.animations).flatMap(
      (animation) => animation?.frames ?? [],
    );

    expect(frames.every((frame) => frame.anchors?.feet !== undefined)).toBe(true);
  });

  it('gives every frame a neck, so a worn accessory never disappears', () => {
    if (!parsed.ok) throw new Error('manifest is invalid');
    const frames = Object.values(parsed.value.animations).flatMap(
      (animation) => animation?.frames ?? [],
    );

    expect(frames.every((frame) => frame.anchors?.neck !== undefined)).toBe(true);
  });
});
