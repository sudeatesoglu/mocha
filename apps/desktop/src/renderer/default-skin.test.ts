import { describe, expect, it, vi } from 'vitest';
import { AVAILABLE_LOOKS } from '../shared/looks.ts';
import { BUNDLED_LOOKS, loadBundledFile, loadLook } from './default-skin.ts';
import { PLACEHOLDER_ANIMATIONS } from './placeholder-sprite.ts';

/** The sprite sheet's real size: 61 frames of 48x48. */
const sheet = { width: 61 * 48, height: 48 };

describe('loadBundledFile', () => {
  it('loads a file the skin lists, by its bundled URL', async () => {
    const load = vi.fn(async (url: string) => url);

    await expect(
      loadBundledFile('sprite.png', load, { 'sprite.png': '/assets/s.png' }),
    ).resolves.toBe('/assets/s.png');
  });

  it('refuses any other file name', async () => {
    const load = vi.fn();

    await expect(
      loadBundledFile('../../secret.png', load, { 'sprite.png': '/s.png' }),
    ).rejects.toThrow('not part of the skin');
    expect(load).not.toHaveBeenCalled();
  });
});

describe('BUNDLED_LOOKS', () => {
  it('has every look that can be shown, and only names the looks list knows', () => {
    for (const look of AVAILABLE_LOOKS) expect(BUNDLED_LOOKS[look]).toBeDefined();
  });

  it('never serves names that only exist on Object.prototype', async () => {
    const load = vi.fn();

    await expect(loadBundledFile('__proto__', load, {})).rejects.toThrow('not part of the skin');
    await expect(loadBundledFile('constructor', load, {})).rejects.toThrow('not part of the skin');
  });
});

describe('loadLook', () => {
  it('uses the bundled skin when it loads', async () => {
    const report = vi.fn();

    const look = await loadLook('baby', async () => sheet, report);

    expect(look.animations.idle.frames.length).toBeGreaterThan(0);
    expect(look.animations).not.toBe(PLACEHOLDER_ANIMATIONS);
    expect(look.facing).toBe('left'); // the bundled art faces left
    expect(look.spriteSize).toBe(48); // from the manifest
    expect(report).not.toHaveBeenCalled();
  });

  it('shows baby for a look that is not available or not given', async () => {
    const report = vi.fn();

    for (const look of ['adult', undefined] as const) {
      const shown = await loadLook(look, async () => sheet, report);
      expect(shown.spriteSize).toBe(48);
      expect(shown.animations).not.toBe(PLACEHOLDER_ANIMATIONS);
    }
    expect(report).not.toHaveBeenCalled();
  });

  it('refuses a sheet whose frames are not the size the window is built from', async () => {
    const report = vi.fn();

    const look = await loadLook('baby', async () => ({ width: 61 * 64, height: 64 }), report);

    expect(look.animations).toBe(PLACEHOLDER_ANIMATIONS);
    expect(report).toHaveBeenCalledWith(expect.stringContaining('baby skin is invalid'));
  });

  it('falls back to the placeholder and reports why when the image fails', async () => {
    const report = vi.fn();

    const look = await loadLook('baby', () => Promise.reject(new Error('offline')), report);

    expect(look.animations).toBe(PLACEHOLDER_ANIMATIONS);
    expect(look.facing).toBe('left');
    expect(look.spriteSize).toBe(48); // the placeholder is drawn at 48 px
    expect(report).toHaveBeenCalledWith(expect.stringContaining('using the placeholder'));
  });
});
