import type { Facing, SkinManifest } from '@mocha/core';
import { LOOK_SPRITE_SIZES, type LookName, shownLook } from '../shared/looks.ts';
import { SPRITE_SIZE } from '../shared/overlay.ts';
import { type Appearance, placeholderAppearance, skinAppearance } from './appearance.ts';
import { PLACEHOLDER_ANIMATIONS } from './placeholder-sprite.ts';
import { loadSkin, type SkinImage } from './skin-loader.ts';
import adultManifest from './skins/adult/manifest.json';
import adultSpriteUrl from './skins/adult/sprite.png';
import babyManifest from './skins/baby/manifest.json';
import babySpriteUrl from './skins/baby/sprite.png';

// The looks that ship inside the app, each with its manifest and the files
// that manifest may name. A look comes from the LOOKS list only; nothing from
// the settings or a page ever becomes a path here.
interface BundledLook {
  manifest: unknown;
  /** The files the manifest may name, by name. */
  files: Readonly<Record<string, string>>;
}

export const BUNDLED_LOOKS: Readonly<Record<LookName, BundledLook>> = {
  baby: { manifest: babyManifest, files: { 'sprite.png': babySpriteUrl } },
  adult: { manifest: adultManifest, files: { 'sprite.png': adultSpriteUrl } },
};

/** Loads a file of a bundled skin; any other name is refused. */
export function loadBundledFile<I>(
  fileName: string,
  loadImage: (url: string) => Promise<I>,
  files: Readonly<Record<string, string>>,
): Promise<I> {
  const url = Object.hasOwn(files, fileName) ? files[fileName] : undefined;
  return url ? loadImage(url) : Promise.reject(new Error('not part of the skin'));
}

/** How Mocha looks: the drawing and the animations that go with it. */
export interface MochaLook<I> {
  appearance: Appearance<I>;
  animations: SkinManifest['animations'];
  /** The way the art faces; flights the other way show it mirrored. */
  facing: Facing;
  /** Pixels per side of one frame; the overlay window is this times the scale. */
  spriteSize: number;
}

/**
 * Loads a bundled look for any window that draws Mocha. The name goes through
 * `shownLook`, so an unknown or unavailable look is Baby. The manifest must
 * have the frame size main builds the window from (LOOK_SPRITE_SIZES).
 * Graceful degradation: a broken skin is reported, and Mocha appears as the
 * built-in placeholder instead of disappearing.
 */
export async function loadLook<I extends SkinImage>(
  look: LookName | undefined,
  loadImage: (url: string) => Promise<I>,
  report: (message: string) => void,
): Promise<MochaLook<I>> {
  const name = shownLook(look);
  const bundled = BUNDLED_LOOKS[name];
  const size = LOOK_SPRITE_SIZES[name];
  const skin = await loadSkin(
    bundled.manifest,
    (fileName) => loadBundledFile(fileName, loadImage, bundled.files),
    { width: size, height: size },
  );
  if (skin.ok) {
    return {
      appearance: skinAppearance(skin.skin),
      animations: skin.skin.manifest.animations,
      facing: skin.skin.manifest.facing,
      spriteSize: skin.skin.manifest.frameSize.width,
    };
  }
  const message = `The ${name} skin is invalid, using the placeholder: ${skin.errors.join('; ')}`;
  report(message.slice(0, 2_000));
  // The placeholder is drawn facing left, like the bundled art.
  return {
    appearance: placeholderAppearance(),
    animations: PLACEHOLDER_ANIMATIONS,
    facing: 'left',
    spriteSize: SPRITE_SIZE,
  };
}
