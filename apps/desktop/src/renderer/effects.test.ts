import { describe, expect, it } from 'vitest';
import { createEffects } from './effects.ts';

const HEAD = { x: 23, y: 5 };
const FEET = { x: 24, y: 46 };
/** The tip of the Adult's beak in the breathing-out frame (64 px sprite). */
const BEAK = { x: 57, y: 13 };

/** Records painted pixels as "color x,y". */
function recordingPainter() {
  const pixels: string[] = [];
  return {
    pixels,
    fillStyle: '' as string,
    fillRect(x: number, y: number) {
      pixels.push(`${this.fillStyle} ${x},${y}`);
    },
  };
}

const topOf = (pixels: string[]) => Math.min(...pixels.map((pixel) => Number(pixel.split(',')[1])));

describe('createEffects', () => {
  it('draws nothing until an effect is added', () => {
    const painter = recordingPainter();

    createEffects().draw(painter, { head: HEAD });

    expect(painter.pixels).toEqual([]);
  });

  it('draws a red heart beside the hat that rises over time', () => {
    const effects = createEffects();
    effects.add('heart');
    const first = recordingPainter();
    effects.draw(first, { head: HEAD });

    effects.update(300);
    const later = recordingPainter();
    effects.draw(later, { head: HEAD });

    expect(first.pixels.every((pixel) => pixel.startsWith('#c2213a'))).toBe(true);
    expect(first.pixels).toHaveLength(11);
    expect(topOf(later.pixels)).toBe(topOf(first.pixels) - 1);
  });

  it('keeps every pixel inside the 48x48 canvas for the default anchors', () => {
    const effects = createEffects();
    effects.add('heart');
    effects.add('stars');
    effects.add('dust');
    effects.add('sparkle');
    for (let t = 0; t < 1_800; t += 50) {
      const painter = recordingPainter();
      effects.draw(painter, { head: HEAD, feet: FEET });
      for (const pixel of painter.pixels) {
        const [x, y] = (pixel.split(' ')[1] ?? '').split(',').map(Number);
        expect(x).toBeGreaterThanOrEqual(0);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThan(48);
        expect(y).toBeLessThan(48);
      }
      effects.update(50);
    }
  });

  it('lights golden twinkles around the hat one after another, each growing and fading', () => {
    const effects = createEffects();
    effects.add('sparkle');
    const counts: number[] = [];
    for (let frame = 0; frame < 12; frame++) {
      const painter = recordingPainter();
      effects.draw(painter, { head: HEAD });
      expect(painter.pixels.every((pixel) => pixel.startsWith('#ffd27a'))).toBe(true);
      counts.push(painter.pixels.length);
      effects.update(150);
    }

    // One twinkle grows 1 → 5 → 9 pixels and fades; the next starts as it fades.
    expect(counts).toEqual([1, 5, 9, 6, 6, 9, 6, 6, 9, 5, 1, 0]);
  });

  it('draws two stars that move around the hat', () => {
    const effects = createEffects();
    effects.add('stars');
    const first = recordingPainter();
    effects.draw(first, { head: HEAD });

    effects.update(150);
    const next = recordingPainter();
    effects.draw(next, { head: HEAD });

    expect(first.pixels).toHaveLength(10); // two five-pixel stars
    expect(next.pixels).not.toEqual(first.pixels);
  });

  it('follows the head anchor', () => {
    const effects = createEffects();
    effects.add('heart');
    const here = recordingPainter();
    const lower = recordingPainter();

    effects.draw(here, { head: HEAD });
    effects.draw(lower, { head: { x: HEAD.x, y: HEAD.y + 2 } });

    expect(topOf(lower.pixels)).toBe(topOf(here.pixels) + 2);
  });

  it('reports a change only when an effect looks different', () => {
    const effects = createEffects();
    effects.add('heart');

    expect(effects.update(100)).toBe(false); // same heart position
    expect(effects.update(200)).toBe(true); // rose by a pixel
  });

  it('removes an effect when it expires, reporting the change', () => {
    const effects = createEffects();
    effects.add('heart');
    effects.update(1_100);

    expect(effects.update(100)).toBe(true);
    const painter = recordingPainter();
    effects.draw(painter, { head: HEAD, feet: FEET });
    expect(painter.pixels).toEqual([]);
  });

  it('restarts an effect that is added again', () => {
    const effects = createEffects();
    effects.add('heart');
    effects.update(1_100);

    effects.add('heart');
    effects.update(1_000);

    const painter = recordingPainter();
    effects.draw(painter, { head: HEAD, feet: FEET });
    expect(painter.pixels).toHaveLength(11);
  });

  it('can be cleared at once', () => {
    const effects = createEffects();
    effects.add('heart');
    effects.add('stars');

    effects.clear();

    const painter = recordingPainter();
    effects.draw(painter, { head: HEAD, feet: FEET });
    expect(painter.pixels).toEqual([]);
  });

  it('kicks up dust at the feet, drifting outward', () => {
    const effects = createEffects();
    effects.add('dust');
    const first = recordingPainter();
    effects.draw(first, { head: HEAD, feet: FEET });

    effects.update(300);
    const later = recordingPainter();
    effects.draw(later, { head: HEAD, feet: FEET });

    const xs = (pixels: string[]) => pixels.map((p) => Number(p.split(' ')[1]?.split(',')[0]));
    expect(first.pixels.every((pixel) => pixel.startsWith('#a8a1a6'))).toBe(true);
    expect(Math.min(...xs(later.pixels))).toBeLessThan(Math.min(...xs(first.pixels)));
    expect(Math.max(...xs(later.pixels))).toBeGreaterThan(Math.max(...xs(first.pixels)));
    expect(Math.max(...first.pixels.map((p) => Number(p.split(',')[1])))).toBe(FEET.y);
  });

  it('draws each effect only when its own anchor exists', () => {
    const effects = createEffects();
    effects.add('heart');
    effects.add('dust');
    const painter = recordingPainter();

    effects.draw(painter, { feet: FEET }); // no head: no heart

    expect(painter.pixels.every((pixel) => pixel.startsWith('#a8a1a6'))).toBe(true);
    expect(painter.pixels.length).toBeGreaterThan(0);
  });

  it('draws nothing when there is no head anchor', () => {
    const effects = createEffects();
    effects.add('heart');
    const painter = recordingPainter();

    effects.draw(painter, {});

    expect(painter.pixels).toEqual([]);
  });

  describe('breath', () => {
    const at = (effects: ReturnType<typeof createEffects>) => {
      const painter = recordingPainter();
      effects.draw(painter, { beak: BEAK });
      return painter.pixels;
    };

    it('is a cloud of two tones: a near-white core inside a pale blue rim', () => {
      const effects = createEffects();
      effects.add('breath');
      effects.update(200);
      const colors = new Set(at(effects).map((pixel) => pixel.split(' ')[0]));

      expect(colors).toEqual(new Set(['#eef6ff', '#a9c8e8']));
    });

    it('starts as a small bright blob at the beak, grows to a 5x4 cloud, then dissolves', () => {
      const effects = createEffects();
      effects.add('breath');
      const sizes: number[] = [];
      for (let step = 0; step < 10; step++) {
        sizes.push(at(effects).length);
        effects.update(200);
      }

      expect(sizes[0]).toBe(9);
      expect(Math.max(...sizes)).toBeGreaterThanOrEqual(16);
      expect(sizes.indexOf(Math.max(...sizes))).toBeGreaterThan(1);
      expect(sizes[9]).toBe(1);
    });

    it('holds each shape for 200 ms', () => {
      const effects = createEffects();
      effects.add('breath');
      const first = at(effects);

      expect(effects.update(100)).toBe(false);
      expect(at(effects)).toEqual(first);
      expect(effects.update(100)).toBe(true);
      expect(at(effects)).not.toEqual(first);
    });

    it('stays within 6 px to the right of the beak and never drops below it', () => {
      const effects = createEffects();
      effects.add('breath');
      for (let step = 0; step < 10; step++) {
        for (const pixel of at(effects)) {
          const [x = 0, y = 0] = (pixel.split(' ')[1] ?? '').split(',').map(Number);
          expect(x).toBeGreaterThan(BEAK.x);
          expect(x - BEAK.x).toBeLessThanOrEqual(6);
          expect(y).toBeLessThanOrEqual(BEAK.y);
        }
        effects.update(200);
      }
    });

    it('lasts two seconds, and is not drawn without a beak anchor', () => {
      const effects = createEffects();
      effects.add('breath');
      const noBeak = recordingPainter();
      effects.draw(noBeak, { head: HEAD, feet: FEET });
      effects.update(1_800);
      const last = at(effects).length;
      effects.update(200);

      expect(noBeak.pixels).toEqual([]);
      expect(last).toBe(1);
      expect(at(effects)).toEqual([]);
    });
  });
});
