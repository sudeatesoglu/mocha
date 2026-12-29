import { BARE_LOOK, ITEMS } from '@mocha/core';
import { describe, expect, it } from 'vitest';
import { drawAccessories } from './accessories.ts';
import adultManifest from './skins/adult/manifest.json';

const ANCHORS = { head: { x: 23, y: 5 }, neck: { x: 16, y: 25 } };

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

const xy = (pixels: string[]) =>
  pixels.map((pixel) => (pixel.split(' ')[1] ?? '').split(',').map(Number) as [number, number]);

describe('drawAccessories', () => {
  it('draws nothing when Mocha wears nothing', () => {
    const painter = recordingPainter();

    drawAccessories(painter, ANCHORS, BARE_LOOK, 'baby');

    expect(painter.pixels).toEqual([]);
  });

  it('draws a neck accessory around the neck anchor', () => {
    const painter = recordingPainter();

    drawAccessories(painter, ANCHORS, { neck: 'bowTie', hat: null }, 'baby');

    expect(painter.pixels).toHaveLength(13);
    expect(painter.pixels[0]).toBe('#c2213a 13,24');
    expect(painter.pixels).toContain('#7a1020 15,25'); // the knot
  });

  it('draws a hat accessory around the head anchor, after the neck', () => {
    const painter = recordingPainter();

    drawAccessories(painter, ANCHORS, { neck: 'bowTie', hat: 'hatFlower' }, 'baby');

    expect(painter.pixels.at(-1)).toBe('#2fa37a 20,12'); // the flower's leaf
    expect(painter.pixels).toContain('#ffd27a 18,9'); // its heart
  });

  it('follows the anchors as Mocha moves', () => {
    const still = recordingPainter();
    const moved = recordingPainter();

    drawAccessories(still, ANCHORS, { neck: 'redScarf', hat: 'hatFeather' }, 'baby');
    drawAccessories(
      moved,
      { head: { x: 25, y: 1 }, neck: { x: 18, y: 21 } },
      { neck: 'redScarf', hat: 'hatFeather' },
      'baby',
    );

    expect(xy(moved.pixels)).toEqual(xy(still.pixels).map(([x, y]) => [x + 2, y - 4]));
  });

  it('skips an accessory whose anchor the frame does not have', () => {
    const painter = recordingPainter();

    drawAccessories(painter, { head: ANCHORS.head }, { neck: 'redScarf', hat: null }, 'baby');

    expect(painter.pixels).toEqual([]);
  });

  it('has art for every accessory, and stays inside the 48x48 canvas', () => {
    for (const item of ITEMS.filter(({ kind }) => kind === 'accessory')) {
      const painter = recordingPainter();
      const look =
        item.slot === 'neck' ? { neck: item.id, hat: null } : { neck: null, hat: item.id };

      drawAccessories(painter, ANCHORS, look, 'baby');

      expect(painter.pixels.length).toBeGreaterThan(0);
      for (const [x, y] of xy(painter.pixels)) {
        expect([x, y].every((value) => value >= 0 && value < 48)).toBe(true);
      }
    }
  });

  it('draws nothing for an item that is not worn, such as decor', () => {
    const painter = recordingPainter();

    drawAccessories(painter, ANCHORS, { neck: 'fern', hat: null }, 'baby');

    expect(painter.pixels).toEqual([]);
  });

  it("draws Baby's art exactly as before, whether the look is named or not", () => {
    // Pictures of what the first accessories drew at ANCHORS, taken before Adult got its own art.
    const baby: Record<string, { x: number; y: number; rows: string[] }> = {
      redScarf: {
        x: 13,
        y: 24,
        rows: [
          '...RRRRRRRRRRRRRRR',
          '..RRRrRRRRRRRRRRRr',
          '.RRrRrrrrrrrrrrrr.',
          'RRr.R.............',
          'RR..RR............',
          '.R...R............',
        ],
      },
      bowTie: { x: 13, y: 24, rows: ['RR.RR', 'RRrRR', 'RR.RR'] },
      moonPendant: {
        x: 16,
        y: 25,
        rows: ['L...', '.L..', '..L.', '..L.', '.WW.', 'WG..', 'W...', '.WW.'],
      },
      hatFeather: {
        x: 28,
        y: 1,
        rows: [
          '......RR',
          '.....RRr',
          '....RRr.',
          '...RRr..',
          '..RRr...',
          '.RRr....',
          '.Rr.....',
          'Rr......',
          'r.......',
        ],
      },
      hatFlower: { x: 17, y: 8, rows: ['.WW..', 'WGGW.', 'WGGW.', '.WWEE', '...E.'] },
    };
    const keys: Record<string, string> = {
      '#2fa37a': 'E',
      '#ffd27a': 'G',
      '#a8a1a6': 'L',
      '#c2213a': 'R',
      '#7a1020': 'r',
      '#f2eee6': 'W',
    };
    for (const [id, picture] of Object.entries(baby)) {
      for (const skinLook of ['baby', undefined] as const) {
        const painter = recordingPainter();
        const hat = id.startsWith('hat');

        drawAccessories(
          painter,
          ANCHORS,
          { neck: hat ? null : (id as never), hat: hat ? (id as never) : null },
          skinLook,
        );

        const rows = picture.rows.map((row) => row.replace(/[^.]/g, '.'));
        const drawn = painter.pixels.map((pixel) => {
          const [color = '', at = ''] = pixel.split(' ');
          const [x = 0, y = 0] = at.split(',').map(Number);
          return { x, y, key: keys[color] };
        });
        for (const { x, y, key } of drawn) {
          const row = [...(rows[y - picture.y] ?? '')];
          row[x - picture.x] = key ?? '?';
          rows[y - picture.y] = row.join('');
        }
        expect(rows).toEqual(picture.rows);
      }
    }
  });

  it('gives Adult its own art, drawn inside the 64 px frame on every frame', () => {
    const anchorsOfFrames = Object.values(adultManifest.animations).flatMap((animation) =>
      animation.frames.map((frame) => frame.anchors),
    );
    const items = ITEMS.filter(({ kind }) => kind === 'accessory');

    expect(items).toHaveLength(5);
    for (const anchors of anchorsOfFrames) {
      for (const item of items) {
        const painter = recordingPainter();
        const look =
          item.slot === 'neck' ? { neck: item.id, hat: null } : { neck: null, hat: item.id };

        drawAccessories(painter, anchors, look, 'adult');

        expect(painter.pixels.length).toBeGreaterThan(0);
        for (const [x, y] of xy(painter.pixels)) {
          expect([x, y].every((value) => value >= 0 && value < 64)).toBe(true);
        }
      }
    }
  });

  it('draws Adult art that differs from Baby art', () => {
    const baby = recordingPainter();
    const adult = recordingPainter();

    drawAccessories(baby, ANCHORS, { neck: 'bowTie', hat: null }, 'baby');
    drawAccessories(adult, ANCHORS, { neck: 'bowTie', hat: null }, 'adult');

    expect(adult.pixels).not.toEqual(baby.pixels);
  });
});

describe('the look the Tower passes (#292)', () => {
  it("draws Adult's own art, not Baby's, when the look is Adult", () => {
    const worn = { neck: 'redScarf', hat: 'hatFeather' } as const;
    const baby = recordingPainter();
    const adult = recordingPainter();
    const unnamed = recordingPainter();

    drawAccessories(baby, ANCHORS, worn, 'baby');
    drawAccessories(adult, ANCHORS, worn, 'adult');
    drawAccessories(unnamed, ANCHORS, worn, undefined);

    expect(adult.pixels).not.toEqual(baby.pixels);
    expect(unnamed.pixels).toEqual(baby.pixels); // what the Tower drew by mistake for Adult
  });
});
