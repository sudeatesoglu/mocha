import type { PixelPainter } from './placeholder-sprite.ts';

/** Short-lived decorations drawn on top of Mocha, attached to an anchor. */
export type EffectKind = 'heart' | 'stars' | 'dust' | 'sparkle' | 'breath';

export interface Point {
  x: number;
  y: number;
}

/** Where effects can attach; an effect whose anchor is missing is not drawn. */
export interface EffectAnchors {
  head?: Point | undefined;
  feet?: Point | undefined;
  /** Tip of the beak, for art that faces right (the cloud drifts to the right of it). */
  beak?: Point | undefined;
}

interface EffectSpec {
  anchor: keyof EffectAnchors;
  durationMs: number;
  /** How often the effect's look changes; redraws happen only then. */
  frameMs: number;
  /** Pixels to paint for animation frame `n`, relative to the anchor; a pixel may have its own colour. */
  pixels(n: number): readonly (readonly [dx: number, dy: number, color?: string])[];
  /** The colour of pixels that name none. */
  color: string;
}

// biome-ignore format: laid out as the pixel grid it draws
const HEART_SHAPE = [
  [1, 0], [3, 0],
  [0, 1], [1, 1], [2, 1], [3, 1], [4, 1],
  [1, 2], [2, 2], [3, 2],
  [2, 3],
] as const;

// biome-ignore format: laid out as the pixel grid it draws
const STAR_SHAPE = [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]] as const;

// biome-ignore format: laid out as the pixel grid it draws
const PUFF_SHAPE = [[1, -1], [0, 0], [1, 0], [2, 0]] as const;

// biome-ignore format: laid out as the pixel grids they draw
const TWINKLE_SHAPES = [
  [[0, 0]],
  [[0, -1], [-1, 0], [0, 0], [1, 0], [0, 1]],
  [[0, -2], [0, -1], [-2, 0], [-1, 0], [0, 0], [1, 0], [2, 0], [0, 1], [0, 2]],
] as const;

/** A twinkle's size in each frame of its life: it grows, then fades. */
const TWINKLE_GROWTH = [0, 1, 2, 1, 0] as const;

/** Where the twinkles of a sparkle light up around the hat, one after another. */
const TWINKLE_SPOTS = [
  [-9, 4],
  [10, -1],
  [-4, -3],
] as const;
const mirrored = (shape: readonly (readonly [number, number])[]) =>
  shape.map(([x, y]) => [-x, y] as const);

/** Four stations around the hat; stars move one station per frame. */
const ORBIT = [
  [-10, 2],
  [-5, -4],
  [4, -4],
  [9, 2],
] as const;

/** Orbit station `i`, wrapping around. */
const station = (i: number) =>
  // The modulo keeps the index in range; TypeScript cannot see that.
  ORBIT[i % ORBIT.length] as (typeof ORBIT)[number];

/** The two tones of the breath: a near-white core and a pale blue rim, so it reads on dark and light. */
const BREATH_CORE = '#eef6ff';
const BREATH_RIM = '#a9c8e8';

/**
 * The out-breath as a cloud, one grid per 200 ms, 2 s in all: it starts as a small bright
 * blob at the beak, grows to 5x4 while it rises, then shrinks and dissolves.
 * W is core, B is rim; each grid is [dx, dy, rows] from the beak anchor, and
 * none reaches further than 6 px to the right of it.
 */
// biome-ignore format: laid out as the pixel grids they draw
const BREATH_STEPS = [
  [1, -2, ['WWW', 'WWW', 'WWW']],
  [1, -3, ['BWWB', 'WWWW', 'WWWW', 'BWWB']],
  [2, -4, ['.BWWB', 'BWWWW', 'WWWWB', 'BWWB.']],
  [2, -5, ['.BWWB', 'BWWWW', 'WWWWB', 'BWWB.']],
  [2, -6, ['BWWWB', 'WWWWW', '.BWWB', '..B..']],
  [2, -6, ['BWWB.', 'WWWWB', '.BWB.']],
  [3, -7, ['BWB', 'WWB', '.B.']],
  [3, -7, ['B.B', '.WB', 'B..']],
  [4, -8, ['B.', '.B']],
  [4, -8, ['B']],
] as const;

/** The cloud of step `n` as pixels. */
const breathPixels = (n: number) => {
  // An effect ends before its tenth step; TypeScript cannot see that.
  const [ox, oy, rows] = BREATH_STEPS[n] as (typeof BREATH_STEPS)[number];
  return rows.flatMap((row, y) =>
    [...row].flatMap((cell, x) =>
      cell === '.' ? [] : [[ox + x, oy + y, cell === 'W' ? BREATH_CORE : BREATH_RIM] as const],
    ),
  );
};

const offset = (shape: readonly (readonly [number, number])[], ox: number, oy: number) =>
  shape.map(([x, y]) => [x + ox, y + oy] as const);

const EFFECTS: Record<EffectKind, EffectSpec> = {
  // A heart beside the hat, rising one pixel every 300 ms (the canvas has
  // no room above the hat).
  heart: {
    anchor: 'head',
    durationMs: 1_200,
    frameMs: 300,
    color: '#c2213a',
    pixels: (n) => offset(HEART_SHAPE, 9, -1 - n),
  },
  // Two stars circling the hat on opposite sides.
  stars: {
    anchor: 'head',
    durationMs: 1_800,
    frameMs: 150,
    color: '#ffd27a',
    pixels: (n) =>
      [0, 2].flatMap((phase) => {
        const [x, y] = station(n + phase);
        return offset(STAR_SHAPE, x, y);
      }),
  },
  // Mocha found something: twinkles light up around the hat one after
  // another, each growing and fading.
  sparkle: {
    anchor: 'head',
    durationMs: 1_800,
    frameMs: 150,
    color: '#ffd27a',
    pixels: (n) =>
      TWINKLE_SPOTS.flatMap(([x, y], i) => {
        // Each twinkle starts three frames after the one before it.
        const size = TWINKLE_GROWTH[n - i * 3];
        return size === undefined ? [] : offset(TWINKLE_SHAPES[size], x, y);
      }),
  },
  // The out-breath of the Breathe ritual: a small pale cloud leaves the beak,
  // drifts up and away, and dissolves.
  breath: {
    anchor: 'beak',
    durationMs: 2_000,
    frameMs: 200,
    color: BREATH_CORE,
    pixels: breathPixels,
  },
  // Two puffs kicked up at the feet, drifting outward and upward.
  dust: {
    anchor: 'feet',
    durationMs: 600,
    frameMs: 150,
    color: '#a8a1a6',
    pixels: (n) => [
      ...offset(mirrored(PUFF_SHAPE), -5 - n, -Math.floor(n / 2)),
      ...offset(PUFF_SHAPE, 6 + n, -Math.floor(n / 2)),
    ],
  },
};

export interface Effects {
  /** Starts an effect, restarting it if it is already showing. */
  add(kind: EffectKind): void;
  /** Ages effects; returns true if anything visible changed. */
  update(stepMs: number): boolean;
  /** Paints active effects at their anchors (an effect is skipped without its anchor). */
  draw(painter: PixelPainter, anchors: EffectAnchors): void;
  /** Removes every effect at once. */
  clear(): void;
}

export function createEffects(): Effects {
  const active = new Map<EffectKind, number>(); // kind -> age in ms

  return {
    add(kind) {
      active.set(kind, 0);
    },

    clear() {
      active.clear();
    },

    update(stepMs) {
      let changed = false;
      for (const [kind, age] of active) {
        const spec = EFFECTS[kind];
        const next = age + stepMs;
        if (next >= spec.durationMs) {
          active.delete(kind);
          changed = true;
        } else {
          if (Math.floor(next / spec.frameMs) !== Math.floor(age / spec.frameMs)) changed = true;
          active.set(kind, next);
        }
      }
      return changed;
    },

    draw(painter, anchors) {
      for (const [kind, age] of active) {
        const spec = EFFECTS[kind];
        const at = anchors[spec.anchor];
        if (!at) continue;
        for (const [dx, dy, color] of spec.pixels(Math.floor(age / spec.frameMs))) {
          painter.fillStyle = color ?? spec.color;
          painter.fillRect(at.x + dx, at.y + dy, 1, 1);
        }
      }
    },
  };
}
