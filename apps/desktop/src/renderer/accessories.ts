import type { ItemId, Look } from '@mocha/core';
import { type LookName, shownLook } from '../shared/looks.ts';
import type { PixelPainter } from './placeholder-sprite.ts';

interface Point {
  x: number;
  y: number;
}

/** Where accessories attach; one whose anchor is missing is not drawn. */
export interface AccessoryAnchors {
  head?: Point | undefined;
  neck?: Point | undefined;
}

// Colors from the ink palette and its glows (docs/skins.md).
const COLORS = {
  E: '#2fa37a', // eerie green
  G: '#ffd27a', // warm glow
  L: '#a8a1a6', // light gray
  R: '#c2213a', // blood red
  r: '#7a1020', // dark red
  W: '#f2eee6', // paper white
  // Adult only, so its five items differ and still show on the dark raven.
  V: '#b98cf0', // lilac, the bow tie
  v: '#6a46a8', // dark lilac
  T: '#3fc7b8', // teal, the feather's vane
  t: '#1d7d78', // dark teal
} as const;

interface Art {
  anchor: keyof AccessoryAnchors;
  /** Top-left of the picture, relative to the anchor. */
  x: number;
  y: number;
  /** Rows of color keys; '.' is transparent. */
  rows: readonly string[];
}

type LookArt = Partial<Record<ItemId, Art>>;

/**
 * Baby's accessories, drawn in code until the artist's versions replace them
 * (ADR-0010), at the 48 px scale. Baby faces left: the front is at low x.
 */
const BABY_ART: LookArt = {
  // A band around the neck, tied at the front, with the ends hanging down.
  redScarf: {
    anchor: 'neck',
    x: -3,
    y: -1,
    rows: [
      '...RRRRRRRRRRRRRRR',
      '..RRRrRRRRRRRRRRRr',
      '.RRrRrrrrrrrrrrrr.',
      'RRr.R.............',
      'RR..RR............',
      '.R...R............',
    ],
  },
  bowTie: { anchor: 'neck', x: -3, y: -1, rows: ['RR.RR', 'RRrRR', 'RR.RR'] },
  // A thin chain down to a crescent moon resting on the chest.
  moonPendant: {
    anchor: 'neck',
    x: 0,
    y: 0,
    rows: ['L...', '.L..', '..L.', '..L.', '.WW.', 'WG..', 'W...', '.WW.'],
  },
  // A red feather tucked into the back of the hat band.
  hatFeather: {
    anchor: 'head',
    x: 5,
    y: -4,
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
  // A small flower with a leaf at the front of the hat band.
  hatFlower: { anchor: 'head', x: -6, y: 3, rows: ['.WW..', 'WGGW.', 'WGGW.', '.WWEE', '...E.'] },
};

/**
 * Adult's accessories, drawn for the 64 px raven, which faces right. They are
 * symmetric, so they sit the same on the front-on frames, and they hang from
 * the neck anchor, so they do not depend on which way the neck points.
 * Hat items rest on the crown: the head anchor is the top of the crown.
 */
const ADULT_ART: LookArt = {
  // A band around the neck with a knot and a point hanging at the front.
  redScarf: {
    anchor: 'neck',
    x: -7,
    y: 0,
    rows: [
      '.RRRRRRRRRRRRR.',
      'RRRRRRRRRRRRRRR',
      'rrRRRRRRRRRRRrr',
      '..rRRRRrRRRRr..',
      '....rRRRRRr....',
      '.....rRRRr.....',
      '......rRr......',
    ],
  },
  bowTie: {
    anchor: 'neck',
    x: -5,
    y: 0,
    rows: ['VV.......VV', 'VVVV.v.VVVV', 'VVVVvvvVVVV', 'VVVV.v.VVVV', 'VV.......VV'],
  },
  // A thin chain down to a crescent moon resting on the chest.
  moonPendant: {
    anchor: 'neck',
    x: -5,
    y: 0,
    rows: [
      'L.........L',
      '.L.......L.',
      '..L.....L..',
      '...L...L...',
      '....L.L....',
      '.....L.....',
      '....WWW....',
      '...WWG.....',
      '...WG......',
      '...WWG.....',
      '....WWW....',
    ],
  },
  // A teal feather with a pale quill, tucked into the crown and sweeping back.
  hatFeather: {
    anchor: 'head',
    x: -22,
    y: -3,
    rows: [
      '.tWWTTT..........',
      '..tWWTTTT........',
      '...ttWWTTT.......',
      '...tttWWTTTT.....',
      '....ttttWWTTT....',
      '.....tttttWWT....',
      '.......ttttWWW...',
      '.........ttttWWW.',
      '...............WW',
    ],
  },
  // A flower with a leaf on the crown.
  hatFlower: {
    anchor: 'head',
    x: -3,
    y: -2,
    rows: ['..WWW..', '.WWGWW.', 'WWGGGWW', '.WWGWWE', '..WWWEE'],
  },
};

const ART: Readonly<Record<LookName, LookArt>> = { baby: BABY_ART, adult: ADULT_ART };

/**
 * Draws what Mocha wears at its anchors: the neck first, then the hat. Each
 * look has its own art, drawn for its own sprite size; an unknown look wears
 * Baby's. The look is required (even if undefined) so that a caller cannot forget it.
 */
export function drawAccessories(
  painter: PixelPainter,
  anchors: AccessoryAnchors,
  look: Look,
  skinLook: LookName | undefined,
): void {
  const arts = ART[shownLook(skinLook)];
  for (const id of [look.neck, look.hat]) {
    const art = id ? arts[id] : undefined;
    const at = art && anchors[art.anchor];
    if (!art || !at) continue;
    art.rows.forEach((row, dy) => {
      [...row].forEach((key, dx) => {
        if (key === '.') return;
        painter.fillStyle = COLORS[key as keyof typeof COLORS];
        painter.fillRect(at.x + art.x + dx, at.y + art.y + dy, 1, 1);
      });
    });
  }
}
