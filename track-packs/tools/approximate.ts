// Dimensions for the pieces whose exact measurements were never published: special track, borders,
// power bases and trackside items. Each is an approximation from the catalogue drawing, the published
// lengths and the pack's own grid, so these pieces place, snap and measure like every other piece.
// design-gallery.cts applies them to the packs when they are built.

import * as G from './geometry.ts';
import type { Artwork, PackPiece } from './pack-types.d.ts';
type P = SF.PieceParameters;
/** A two-lane road's slot offsets from its left edge. */
const offsets = (w: number, sp: number) => [(w - sp) / 2, (w + sp) / 2];
const lanes = (w: number, sp: number) => ({ laneCount: 2, laneSpacingMm: sp, widthMm: w });
const straight = (L: number, w: number, sp: number, extra: Partial<P> = {}): P => ({
  type: 'straight',
  lengthMm: L,
  ...lanes(w, sp),
  ...extra,
});
const curve = (r: number, a: number, w: number, sp: number, extra: Partial<P> = {}): P => ({
  type: 'curve',
  innerRadiusMm: r,
  angleDeg: a,
  ...lanes(w, sp),
  ...extra,
});
/** Slots that swap sides along the piece. */
const crossover = (L: number, w: number, sp: number, extra: Partial<P> = {}): P => {
  const [a, b] = offsets(w, sp);
  return straight(L, w, sp, {
    laneRoutes: [
      [
        [0, a],
        [1, b],
      ],
      [
        [0, b],
        [1, a],
      ],
    ],
    ...extra,
  });
};
/** Slots drawn together in the middle of the piece and apart again (a squeeze or chicane). */
const pinch = (base: P, narrow: number): P => {
  const w = base.widthMm,
    [a, b] = offsets(w, base.laneSpacingMm!),
    c = w / 2;
  return {
    ...base,
    laneRoutes: [
      [
        [0, a],
        [0.3, c - narrow / 2],
        [0.7, c - narrow / 2],
        [1, a],
      ],
      [
        [0, b],
        [0.3, c + narrow / 2],
        [0.7, c + narrow / 2],
        [1, b],
      ],
    ],
  };
};
/** Slots that run from the usual spacing at the start to `narrow` at the end (or the other way). */
const narrowing = (L: number, w: number, sp: number, narrow: number, out = false, extra: Partial<P> = {}): P => {
  const [a, b] = offsets(w, sp),
    c = w / 2,
    n = [c - narrow / 2, c + narrow / 2];
  return straight(L, w, out ? narrow : sp, {
    laneRoutes: [
      [
        [0, out ? n[0] : a],
        [1, out ? a : n[0]],
      ],
      [
        [0, out ? n[1] : b],
        [1, out ? b : n[1]],
      ],
    ],
    ...extra,
  });
};
const changer = (L: number, w: number, sp: number, mode: 'left' | 'right' | 'both', extra: Partial<P> = {}): P =>
  straight(L, w, sp, {
    laneChange: mode,
    switchStartMm: Math.round(L * 0.12),
    switchEndMm: Math.round(L * 0.88),
    detail: 'sensors',
    ...extra,
  });
/** A road that swings out sideways by `shift` and back over its length (an S-bend chicane). */
function sBend(L: number, shift: number, w: number, sp: number, extra: Partial<P> = {}): P {
  const a = 2 * Math.atan(shift / (L / 2)),
    r = L / (4 * Math.sin(a)),
    deg = Number(((a * 180) / Math.PI).toFixed(4)),
    rr = Number(r.toFixed(3));
  return {
    type: 'track',
    roads: [
      {
        x: 0,
        y: w / 2,
        angleDeg: 0,
        widthMm: w,
        laneCount: 2,
        laneSpacingMm: sp,
        parts: [
          [rr, deg],
          [rr, -deg],
          [rr, -deg],
          [rr, deg],
        ],
      },
    ],
    widthMm: w,
    ...extra,
  };
}
/** A road made of parts, starting at the origin heading right ([length] or [centre radius, angle]). */
const road = (parts: number[][], w: number, lane: Partial<P>, extra: Partial<P> = {}): P => ({
  type: 'track',
  roads: [{ x: 0, y: w / 2, angleDeg: 0, widthMm: w, parts, ...lane }],
  widthMm: w,
  ...extra,
});
/** A pit lane entry (or exit): the main road with a single lane branching off to its own end beside it. */
function pit(L: number, w: number, sp: number, laneW: number, exit = false, side: 1 | -1 = 1, leavesMm = 0): P {
  const y = side > 0 ? w + laneW / 2 : -laneW / 2,
    far = side > 0 ? w + laneW : -laneW,
    // The branch side widens from the main road out to the branch's own end.
    outline =
      side > 0
        ? exit
          ? [
              [0, 0],
              [L, 0],
              [L, w],
              [L * 0.85, w],
              [L * 0.45, far],
              [0, far],
            ]
          : [
              [0, 0],
              [L, 0],
              [L, far],
              [L * 0.55, far],
              [L * 0.15, w],
              [0, w],
            ]
        : exit
          ? [
              [0, far],
              [L * 0.45, far],
              [L * 0.85, 0],
              [L, 0],
              [L, w],
              [0, w],
            ]
          : [
              [0, 0],
              [L * 0.15, 0],
              [L * 0.55, far],
              [L, far],
              [L, w],
              [0, w],
            ];
  return {
    type: 'track',
    roads: [{ x: 0, y: w / 2, angleDeg: 0, widthMm: w, laneCount: 2, laneSpacingMm: sp, parts: [[L]] }],
    spurs: [
      { road: 0, lane: side > 0 ? 1 : 0, at: exit ? 0.78 : 0.22, end: exit ? [0, y, 180] : [L, y, 0], widthMm: laneW },
    ],
    outline,
    widthMm: w,
    detail: 'pit',
    // Drawn from photos: the outer edge follows the branch in a smooth S from where it leaves.
    // An exit is the entry seen in a mirror across the road.
    ...(leavesMm
      ? {
          spurs: [
            exit
              ? { road: 0, lane: side > 0 ? 1 : 0, at: 1 - leavesMm / L, end: [0, y, 180], widthMm: laneW }
              : { road: 0, lane: side > 0 ? 1 : 0, at: leavesMm / L, end: [L, y, 0], widthMm: laneW },
          ],
          outline: [
            ...(side > 0
              ? [
                  [0, 0],
                  [L, 0],
                ]
              : [
                  [L, w],
                  [0, w],
                ]),
            ...(side > 0 ? edgeS(leavesMm, L, w, w + laneW).reverse() : [[0, 0], ...edgeS(leavesMm, L, 0, -laneW)]),
            ...(side > 0 ? [[0, w]] : []),
          ].map(([x, v]) => [exit ? L - x : x, v]),
        }
      : {}),
  };
}
/** Points of an edge that runs sideways from y0 to y1 between x0 and x1, in a smooth S. */
const edgeS = (x0: number, x1: number, y0: number, y1: number): number[][] =>
  Array.from({ length: 21 }, (_, i) => {
    const t = i / 20;
    return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t * t * (3 - 2 * t)].map(v => Number(v.toFixed(3)));
  });
/** A pit lane kit as one piece: the main road with a single-lane pit lane beside it, out and back. */
function pitKit(L: number, w: number, sp: number, laneW: number): P {
  const y = w + laneW / 2,
    far = w + laneW,
    a = L * 0.3,
    b = L * 0.7;
  return {
    type: 'track',
    roads: [
      { x: 0, y: w / 2, angleDeg: 0, widthMm: w, laneCount: 2, laneSpacingMm: sp, parts: [[L]] },
      { x: a, y, angleDeg: 0, widthMm: laneW, laneCount: 1, parts: [[b - a]] },
    ],
    spurs: [
      { road: 0, lane: 1, at: 0.1, end: [a, y, 0], widthMm: laneW },
      { road: 0, lane: 1, at: 0.9, end: [b, y, 180], widthMm: laneW },
    ],
    outline: [
      [0, 0],
      [L, 0],
      [L, w],
      [L * 0.85, w],
      [b, far],
      [a, far],
      [L * 0.15, w],
      [0, w],
    ],
    widthMm: w,
    detail: 'pit',
  };
}
/** Two roads crossing at right angles, each `L` long; the last argument is where they cross. */
function crossing(L: number, w: number, sp: number, extra: Partial<P> = {}, [m, k] = [L / 2, L / 2]): P {
  const h = w / 2;
  return {
    type: 'track',
    roads: [
      { x: 0, y: k, angleDeg: 0, widthMm: w, laneCount: 2, laneSpacingMm: sp, parts: [[L]] },
      { x: m, y: 0, angleDeg: 90, widthMm: w, laneCount: 2, laneSpacingMm: sp, parts: [[L]] },
    ],
    outline: [
      [m - h, 0],
      [m + h, 0],
      [m + h, k - h],
      [L, k - h],
      [L, k + h],
      [m + h, k + h],
      [m + h, L],
      [m - h, L],
      [m - h, k + h],
      [0, k + h],
      [0, k - h],
      [m - h, k - h],
    ],
    widthMm: w,
    detail: 'hazard',
    ...extra,
  };
}
/** Two two-lane roads side by side (four lanes), with a housing below when `box` is given. */
function pair(L: number, w: number, sp: number, extra: Partial<P> = {}): P {
  return {
    type: 'track',
    roads: [0, 1].map(i => ({
      x: 0,
      y: w / 2 + i * w,
      angleDeg: 0,
      widthMm: w,
      laneCount: 2,
      laneSpacingMm: sp,
      parts: [[L]],
    })),
    outline: [
      [0, 0],
      [L, 0],
      [L, 2 * w],
      [0, 2 * w],
    ],
    widthMm: w,
    ...extra,
  };
}
const border = (L: number, w: number, extra: Partial<P> = {}): P => ({
  type: 'straight-border',
  lengthMm: L,
  widthMm: w,
  side: 'outer',
  ...extra,
});
const curveBorder = (r: number, a: number, w: number, side: 'inner' | 'outer', extra: Partial<P> = {}): P => ({
  type: 'curve-border',
  innerRadiusMm: r,
  angleDeg: a,
  widthMm: w,
  side,
  ...extra,
});
const item = (L: number, w: number, detail: string, extra: Partial<P> = {}): P => ({
  type: 'scenery',
  lengthMm: L,
  widthMm: w,
  detail,
  ...extra,
});
const RED = '#d52b32',
  WHITE = '#eeeae4',
  GREY = '#8d949b';
/** A housing beside the road, below it: [x, y, width, height] and its label. */
const box = (x: number, y: number, w: number, h: number, label = '') => ({ box: [x, y, w, h], label });

// Carrera Evolution / Digital: 198 mm road, 99 mm slot spacing and 99 mm borders. Real straights
// measure 198 and 198.5 mm, a full R1 circle is 79.2 cm across, and the shop photos scale to 198 as well.
const CW = 198,
  CS = 99;
const diagonal = { switchStartMm: 83, switchEndMm: 679, switchEaseMm: 48 };
const carrera: Record<string, P> = {
  '20574': curve(198, 30, CW, CS, { detail: 'banked' }),
  '20575': curve(396, 30, CW, CS, { detail: 'banked' }),
  '20576': curve(594, 30, CW, CS, { detail: 'banked' }),
  '20579': curve(792, 15, CW, CS, { detail: 'banked' }),
  '20569': curveBorder(148, 30, 50, 'inner'),
  '20564': curveBorder(396, 30, 99, 'outer'),
  '20594': curveBorder(346, 30, 50, 'inner'),
  '20565': curveBorder(594, 30, 99, 'outer'),
  '20595': curveBorder(544, 30, 50, 'inner'),
  '20566': curveBorder(792, 30, 99, 'outer'),
  '20596': curveBorder(742, 15, 50, 'inner'),
  '20580': curveBorder(990, 15, 99, 'outer'),
  '20598-left': border(200, 99, { taper: 'out' }),
  '20598-right': border(200, 99, { taper: 'in' }),
  '20599-left': border(200, 50, { taper: 'out' }),
  '20599-right': border(200, 50, { taper: 'in' }),
  '20600-left': border(200, 99, { taper: 'out', narrowMm: 50 }),
  '20600-right': border(200, 99, { taper: 'in', narrowMm: 50 }),
  '20587-concave': straight(345, CW, CS, { detail: 'rise' }),
  '20587-convex': straight(345, CW, CS, { detail: 'crest' }),
  '20597-concave': border(345, 99),
  '20597-convex': border(345, 99),
  '20517': crossover(345, CW, CS),
  // Straight lane changers, measured from top views: a straight diagonal from 131 to 631 mm, with a short bend at each end.
  '30343': changer(690, CW, CS, 'left', diagonal),
  '30345': changer(690, CW, CS, 'right', diagonal),
  '30347': changer(690, CW, CS, 'both', diagonal),
  // Curve switches: a straight approach and an R1 60° bend (centre radius 297 mm). The slot leaves its lane 110 mm
  // into the straight and joins the other at the end of the bend, measured from a top view of photos of 30362 and 30363.
  '30362': road(
    [[345], [297, -60]],
    CW,
    { laneCount: 2, laneSpacingMm: CS, changes: [[0, 1, 0.167, 1, 0.22]] },
    { detail: 'sensors' }
  ),
  '30363': road(
    [[345], [297, -60]],
    CW,
    { laneCount: 2, laneSpacingMm: CS, changes: [[1, 0, 0.167, 1, 0.16]] },
    { detail: 'sensors' }
  ),
  '30364': road(
    [[345], [297, 60]],
    CW,
    { laneCount: 2, laneSpacingMm: CS, changes: [[1, 0, 0.167, 1, 0.22]] },
    { detail: 'sensors' }
  ),
  '30365': road(
    [[345], [297, 60]],
    CW,
    { laneCount: 2, laneSpacingMm: CS, changes: [[0, 1, 0.167, 1, 0.16]] },
    { detail: 'sensors' }
  ),
  '20516': pinch(straight(690, CW, CS), 40),
  '30350': pinch(straight(690, CW, CS, { detail: 'sensors' }), 30),
  '30351': pinch(straight(690, CW, CS, { detail: 'sensors' }), 30),
  '30373': sBend(1035, 99, CW, CS, { detail: 'kerbs' }),
  '30356-entry': pit(345, CW, CS, 99),
  '30356-exit': pit(345, CW, CS, 99, true),
  '30352': straight(345, CW, CS, { detail: 'finish', ...box(40, 204, 120, 72, 'CONTROL UNIT') }),
  '30360': straight(345, CW, CS, box(110, 202, 125, 26, 'ADAPTER')),
  '30370': straight(345, CW, CS, { detail: 'finish' }),
  '30371': straight(345, CW, CS, { detail: 'sensors' }),
  '20518': straight(345, CW, CS, { detail: 'finish', ...box(40, 204, 120, 72, 'POWER') }),
  '20515': straight(345, CW, CS, { detail: 'finish', ...box(40, 204, 120, 72, 'EVOLUTION') }),
  '30344': straight(345, CW, CS, { detail: 'finish', ...box(40, 204, 120, 72, 'BLACK BOX') }),
  '30358': border(172.5, 99),
  '30359': border(172.5, 99),
  '20602-entry': border(345, 99, { taper: 'in', narrowMm: 30 }),
  '20602-middle': border(345, 99),
  '20602-exit': border(345, 99, { taper: 'out', narrowMm: 30 }),
  '20603-entry': border(345, 99, { taper: 'in', narrowMm: 30 }),
  '20603-exit': border(345, 99, { taper: 'out', narrowMm: 30 }),
  '20604-entry': border(345, 99, { taper: 'in', narrowMm: 30 }),
  '20604-middle': border(345, 99),
  '20604-exit': border(345, 99, { taper: 'out', narrowMm: 30 }),
  // Entry, a standard straight and exit: three times 345 mm.
  '30356': pitKit(1035, CW, CS, 99),
  // Hairpin kit: in, a tight turn with the slots drawn together, and out again.
  '20613': road(
    [[258.75], [198, 180], [258.75]],
    CW,
    {
      laneCount: 2,
      laneSpacingMm: CS,
      laneRoutes: [
        [
          [0, 49.5],
          [0.3, 69.3],
          [0.7, 69.3],
          [1, 49.5],
        ],
        [
          [0, 148.5],
          [0.3, 128.7],
          [0.7, 128.7],
          [1, 148.5],
        ],
      ],
    },
    { detail: 'kerbs' }
  ),
  '30353': item(180, 110, 'display', { label: 'DRIVER' }),
  '30354': item(300, 60, 'lights'),
  '30355': item(180, 110, 'display', { label: '8.380' }),
  '30357': item(120, 120, 'tower', { label: 'P1' }),
};
// AFX / Tomy: 76.2 mm road, 34.925 mm slot spacing.
const AW = 76.2,
  AS = 34.925;
const afx: Record<string, P> = {
  '70612': crossover(228.6, AW, AS),
  '70604': pinch(straight(228.6, AW, AS), 16),
  '70636': straight(381, AW, AS, box(90, 79, 200, 30, 'TERMINAL')),
  '70622': curve(152.4, 45, AW, AS, { detail: 'banked' }),
  '70625': curve(228.6, 45, AW, AS, { detail: 'banked' }),
  // One solid piece: both ends side by side, the road swinging out a little before the turn.
  '70614': road([[30], [77.012, -25], [50, 230], [77.012, -25], [30]], AW, { laneCount: 2, laneSpacingMm: AS }),
  // S-bends whose ends lie one road width apart sideways; the size is estimated from the product photo.
  '70617-left': road(
    [
      [190.5, -36.8699],
      [190.5, 36.8699],
    ],
    AW,
    { laneCount: 2, laneSpacingMm: AS },
    { detail: 'kerbs' }
  ),
  '70617-right': road(
    [
      [190.5, 36.8699],
      [190.5, -36.8699],
    ],
    AW,
    { laneCount: 2, laneSpacingMm: AS },
    { detail: 'kerbs' }
  ),
};
// Carrera GO!!!: 114 mm road, 60 mm slot spacing.
const GW = 114,
  GS = 60;
const go: Record<string, P> = {
  '61609': crossover(228, GW, GS),
  '61610': pinch(straight(228, GW, GS), 24),
  '61616': crossing(342, GW, GS),
  // A turnout: a second road leaves the straight at 45°, measured from a top view. Mirror it for the other hand.
  '61618': {
    ...road([[342]], GW, { laneCount: 2, laneSpacingMm: GS }),
    spurs: [
      { road: 0, lane: 0, at: 0.26, end: [299.213, 155.787, 45], widthMm: GW },
      { road: 0, lane: 1, at: 0.26, end: [256.787, 198.213, 45], widthMm: GW },
    ],
    outline: [
      [0, 0],
      [342, 0],
      [342, 114],
      [295.6, 114],
      [318.305, 136.695],
      [237.695, 217.305],
      [167.6, 147.4],
      [143.6, 129],
      [116.5, 118],
      [87, 114],
      [0, 114],
    ],
  },
  '61530': straight(114, GW, GS, { detail: 'finish', ...box(8, 117, 98, 30, 'POWER') }),
  // Two parts of about 230 mm bending opposite ways, with parallel ends; the angle is estimated from a photo.
  '61647': road(
    [
      [585.7, -22.5],
      [585.7, 22.5],
    ],
    GW,
    { laneCount: 2, laneSpacingMm: GS },
    { detail: 'kerbs' }
  ),
  '61645': curve(342, 45, GW, GS),
  '61612': curve(114, 45, GW, GS, { detail: 'banked' }),
  '61646': curve(228, 45, GW, GS, { detail: 'banked' }),
  '61651': item(240, 12, 'rail', { tint: WHITE }),
  '61604': item(220, 50, 'support', { tint: '#c4cdd6' }),
  '61613': item(180, 150, 'loop', { tint: '#c4cdd6' }),
};
// Carrera Hybrid: 250 mm slotless road; cars follow a driving line down the middle.
const HW = 250,
  slotless = { laneOffsetsMm: [125], slotless: true as const };
const hybridLeft = (r: number, a: number): P => road([[r + HW / 2, -a]], HW, slotless);
const hybrid: Record<string, P> = {
  A: { type: 'straight', lengthMm: 433, widthMm: HW, ...slotless, detail: 'finish' },
  B: { type: 'straight', lengthMm: 433, widthMm: HW, ...slotless },
  C: hybridLeft(250, 60),
  D: { type: 'curve', innerRadiusMm: 250, angleDeg: 60, widthMm: HW, ...slotless },
  G: hybridLeft(1000, 30),
  H: { type: 'curve', innerRadiusMm: 1000, angleDeg: 30, widthMm: HW, ...slotless },
  'R1-30-L': hybridLeft(250, 30),
  'R1-30-R': { type: 'curve', innerRadiusMm: 250, angleDeg: 30, widthMm: HW, ...slotless },
  E: hybridLeft(100, 180),
  F: { type: 'curve', innerRadiusMm: 100, angleDeg: 180, widthMm: HW, ...slotless },
  I: { type: 'straight', lengthMm: 433, widthMm: HW, ...slotless, detail: 'chevrons' },
};
// Fleischmann Auto-Rallye: 180 mm road, 90 mm slot spacing.
const FW = 180,
  FS = 90;
const fleischmann: Record<string, P> = {
  '3115': straight(370, FW, FS, box(120, 183, 130, 28, 'POWER')),
  // 3121 brings the slots together, 3122 keeps them there; 60 mm is scaled from the catalogue drawing.
  '3121': narrowing(185, FW, FS, 60),
  '3122': straight(185, FW, 60),
  '3120': crossing(180, FW, FS),
  '3151': curve(275, 30, FW, FS, { detail: 'banked' }),
  '3152': curve(455, 30, FW, FS, { detail: 'banked' }),
  '3400': item(240, 12, 'rail', { tint: WHITE }),
  '3401': item(220, 40, 'support', { tint: GREY }),
  '3150': item(80, 40, 'support', { tint: GREY }),
};
// Ninco: 180 mm road, 90 mm slot spacing, 50 mm striped borders.
const NW = 180,
  NS = 90,
  stripes = { detail: 'stripes' };
const ninco: Record<string, P> = {
  '10203': border(200, 50, stripes),
  '10204': border(100, 50, stripes),
  '10205': curveBorder(11.37, 45, 50, 'inner', stripes),
  '10206': curveBorder(241.37, 45, 50, 'outer', stripes),
  '10207': curveBorder(191.37, 45, 50, 'inner', stripes),
  '10208': curveBorder(421.37, 22.5, 50, 'outer', stripes),
  '10209': curveBorder(371.37, 22.5, 50, 'inner', stripes),
  '10210': curveBorder(601.37, 22.5, 50, 'outer', stripes),
  '10211': curveBorder(551.37, 22.5, 50, 'inner', stripes),
  '10212': curveBorder(781.37, 11.25, 50, 'outer', stripes),
  '10223': curveBorder(961.37, 11.25, 50, 'outer', stripes),
  '10216-in': border(100, 50, { taper: 'in', ...stripes }),
  '10216-out': border(100, 50, { taper: 'out', ...stripes }),
  // One usual end and one narrow end; 78 mm is scaled from the catalogue drawing.
  '10110': narrowing(200, NW, NS, 78, false, { detail: 'chevrons' }),
  '10111': crossover(400, NW, NS, { detail: 'chevrons' }),
  '10118': straight(400, NW, NS, box(160, 183, 80, 30, 'POWER')),
  '10416': straight(400, NW, NS, box(160, 183, 80, 30, 'POWER')),
  '10413': straight(200, NW, NS, box(60, 183, 80, 30, 'WI-CO')),
  '40210': straight(200, NW, NS, box(60, 183, 80, 30, 'WI-CO')),
  '40207': changer(400, NW, NS, 'both'),
  // Curved lane changer on the footprint of an R2 90° bend (centre radius 331.37 mm).
  '40208': road(
    [[331.37, 90]],
    NW,
    {
      laneCount: 2,
      laneSpacingMm: NS,
      changes: [
        [0, 1, 0.15, 0.75],
        [1, 0, 0.15, 0.75],
      ],
    },
    { detail: 'sensors' }
  ),
  '40204': pair(800, NW, NS, { detail: 'sensors' }),
  '40203': pitKit(1200, NW, NS, 90),
  '40206': straight(200, NW, NS, { detail: 'sensors' }),
  '40205': straight(400, NW, NS, box(150, 183, 100, 40, 'TOWER')),
  'barrier-red': item(220, 12, 'rail', { tint: RED }),
  'barrier-white': item(220, 12, 'rail', { tint: WHITE }),
  'barrier-grey': item(220, 12, 'rail', { tint: GREY }),
  '10220': item(252, 10, 'mesh'),
  '10252': item(250, 16, 'stone'),
  '10213': item(45, 42, 'clip'),
  '10217': item(76, 40, 'support', { tint: RED }),
  '10221': item(280, 40, 'support', { tint: GREY }),
  '10222': item(235, 40, 'support', { tint: RED }),
  '10409': item(290, 40, 'gantry', { tint: '#2a2e33' }),
};
// Policar: 179 mm road, 90 mm slot spacing, 60 mm borders.
const PW = 179,
  PS = 90;
const policar: Record<string, P> = {
  P058: curveBorder(805.5, 11.25, 60, 'outer'),
  P059: border(90, 60, { taper: 'out' }),
  P060: border(90, 60, { taper: 'in' }),
  // Adapters: the far end is the other brand's road, so it joins that brand's pieces.
  // Both brands space their slots 45 mm either side of the middle, so only the end changes.
  P006: { ...straight(179, PW, PS), endFamily: 'slotforge.ninco', endWidthMm: 180 },
  P046: { ...straight(61.4, PW, PS), endFamily: 'slotforge.fleischmann-auto-rallye', endWidthMm: 180 },
  P027: crossover(358, PW, PS),
  P090: changer(716, PW, PS, 'both'),
  P098: straight(179, PW, PS, { detail: 'gap', ...box(60, 182, 60, 24, '') }),
  P015: straight(179, PW, PS, box(20, 183, 139, 120, 'POWER')),
  P016: pair(179, PW, PS, box(20, 362, 139, 120, 'POWER')),
  P096: straight(179, PW, PS, { detail: 'finish', ...box(20, 183, 139, 120, 'LAPS') }),
  P097: pair(179, PW, PS, { detail: 'finish', ...box(20, 362, 139, 120, 'LAPS') }),
  P020: item(250, 14, 'rail', { tint: WHITE }),
  P020g: item(250, 14, 'rail', { tint: GREY }),
  P073: item(1000, 10, 'wall', { tint: WHITE }),
  P010: item(280, 40, 'support', { tint: '#2f6fb3' }),
  P007: item(30, 20, 'clip'),
  P074: item(30, 20, 'clip'),
  P075: item(30, 20, 'clip'),
  P076: item(30, 20, 'clip'),
};
// ScaleAuto: 200 mm road, 100 mm slot spacing, 48 mm borders.
const SW = 200,
  SS = 100;
const scaleauto: Record<string, P> = {
  'SC-10117-left': border(100, 48, { taper: 'out' }),
  'SC-10117-right': border(100, 48, { taper: 'in' }),
  'SC-10002': straight(400, SW, SS, box(140, 203, 120, 28, 'POWER')),
  // German-system adapter: the far end joins Carrera track (also 200 mm wide, 100 mm spacing).
  'SC-10011': { ...straight(200, SW, SS), endFamily: 'slotforge.carrera-evolution-digital', endWidthMm: 200 },
  'SC-10017': changer(800, SW, SS, 'both'),
  'SC-10018': crossover(800, SW, SS),
  'SC-10019': pitKit(1600, SW, SS, 100),
  'SC-10120-white': item(200, 8, 'rail', { tint: WHITE }),
  'SC-10120-red': item(200, 8, 'rail', { tint: RED }),
  'SC-10121-white': item(200, 10, 'rail', { tint: WHITE }),
  'SC-10121-red': item(200, 10, 'rail', { tint: RED }),
  'SC-10122-white': item(200, 12, 'rail', { tint: WHITE }),
  'SC-10122-red': item(200, 12, 'rail', { tint: RED }),
  'SC-10118-orange': item(94, 20, 'clip', { tint: '#e38324' }),
  'SC-10118-white': item(94, 20, 'clip', { tint: WHITE }),
  'SC-10119': item(30, 30, 'clip'),
  'SC-10130': item(30, 30, 'clip'),
  'SC-10131': item(30, 30, 'clip'),
  'SC-10119C': item(350, 8, 'wall', { tint: WHITE }),
};
// Scalextric Sport: 156 mm road, 78 mm slot spacing, 60 mm borders with barriers.
const XW = 156,
  XS = 78,
  barrier = { detail: 'barrier' };
/** A 350 mm straight with one slot straight at `still` and the other running from `from` to `to`. */
const sideSwipe = (still: number, from: number, to: number): P => ({
  type: 'straight',
  lengthMm: 350,
  widthMm: XW,
  laneOffsetsMm: [still, from],
  laneRoutes: [
    [
      [0, still],
      [1, still],
    ],
    [
      [0, from],
      [1, to],
    ],
  ],
});
const scalextric: Record<string, P> = {
  C8223: border(175, 60, barrier),
  'C8233-lead-in': border(350, 63, { taper: 'in' }),
  'C8233-lead-out': border(350, 63, { taper: 'out' }),
  C8240: curveBorder(214, 45, 60, 'outer', barrier),
  C8225: curveBorder(154, 45, 60, 'inner', barrier),
  C8228: curveBorder(370, 45, 60, 'outer', barrier),
  C8280: curveBorder(154, 22.5, 60, 'inner', barrier),
  C8239: curveBorder(370, 22.5, 60, 'outer', barrier),
  C8281: curveBorder(310, 22.5, 60, 'inner', barrier),
  C8224: curveBorder(526, 22.5, 60, 'outer', barrier),
  C8282: curveBorder(466, 22.5, 60, 'inner', barrier),
  C8238: curveBorder(682, 22.5, 60, 'outer', barrier),
  C8279: curveBorder(1, 180, 57, 'inner'),
  C7017: { type: 'curve', innerRadiusMm: 370, angleDeg: 22.5, widthMm: 78, laneCount: 1 },
  // The side-swipe system: the outer slot runs straight on, the inner one moves towards it; the hairpin keeps them there.
  C8201: { type: 'curve', innerRadiusMm: 58, angleDeg: 90, widthMm: XW, laneOffsetsMm: [70.5, 117], detail: 'kerbs' },
  'C8246-in': sideSwipe(39, 117, 85.5),
  'C8246-out': sideSwipe(39, 85.5, 117),
  C8203: curve(214, 90, XW, XS, {
    laneRoutes: [
      [
        [0, 39],
        [1, 117],
      ],
      [
        [0, 117],
        [1, 39],
      ],
    ],
  }),
  // One end has the ring connectors of Classic track.
  C8222: { ...straight(175, XW, XS), endFamily: 'slotforge.scalextric-classic', endWidthMm: XW },
  C7036: changer(525, XW, XS, 'both'),
  // Entry and exit, 525 mm each.
  // Each kit holds a separate entry and exit, so the pit lane between them can be any length.
  // The real pieces widen from one lane to two; drawn with the lane beside them, so they fit a two-lane road.
  'C7014-entry': pit(525, XW, XS, 78, false, -1, 210),
  'C7014-exit': pit(525, XW, XS, 78, true, -1, 210),
  'C7015-entry': pit(525, XW, XS, 78, false, 1, 210),
  'C7015-exit': pit(525, XW, XS, 78, true, 1, 210),
  C8296: curve(214, 45, XW, XS, { detail: 'banked' }),
  C8297: curve(370, 45, XW, XS, { detail: 'banked' }),
  // Two 233 mm straights, one passing over the other.
  C8295: crossing(233, XW, XS, { detail: undefined }),
  // The roads cross off centre: 116 mm from one end, 293 mm from the other.
  C8210: crossing(409, XW, XS, undefined, [293, 116]),
  C8211: straight(175, XW, XS, { detail: 'jump' }),
};
// SCX: 160 mm road, 80 mm slot spacing, curves in 160 mm steps from a 60 mm inner radius. Measured from the
// catalogue photo of the 360 mm straight; the sizes and lengths of the catalogue sets agree.
const KW = 160,
  KS = 80;
const scx: Record<string, P> = {
  U10297X200: straight(360, KW, KS),
  U10298X200: straight(180, KW, KS),
  U10323X200: straight(80, KW, KS),
  U10399X200: { type: 'straight', lengthMm: 360, widthMm: 80, laneCount: 1 },
  U10301X200: curve(60, 45, KW, KS),
  U10296X200: curve(220, 45, KW, KS),
  U10322X200: curve(380, 22.5, KW, KS),
  U10401X100: curve(540, 22.5, KW, KS),
  U10400X200: { type: 'curve', innerRadiusMm: 140, angleDeg: 45, widthMm: 80, laneCount: 1 },
  U10475X200: crossover(360, KW, KS),
  U10364X200: straight(180, KW, KS),
  U10360X400: straight(360, KW, KS, { detail: 'finish', ...box(140, 163, 80, 38, 'POWER') }),
  U10327X200: curveBorder(220, 45, 48, 'outer', barrier),
  U10326X200: curveBorder(380, 45, 48, 'outer', barrier),
  U10473X200: curveBorder(540, 22.5, 48, 'outer', barrier),
  U10474X200: curveBorder(700, 22.5, 48, 'outer', barrier),
  U10488X200: border(180, 48, barrier),
  'U10325X200-in': border(180, 51, { taper: 'in' }),
  'U10325X200-out': border(180, 51, { taper: 'out' }),
  U10324X200: item(180, 12, 'rail', { tint: RED }),
  U10299X200: curveBorder(380, 45, 10, 'outer', { detail: 'wall', tint: RED }),
  U10591X100: item(3000, 10, 'wall', { tint: RED }),
  U10295X200: item(192, 30, 'support', { tint: RED }),
  'U10434X200-in': narrowing(360, KW, KS, 40, false, { detail: 'kerbs' }),
  'U10434X200-out': narrowing(360, KW, KS, 40, true, { detail: 'kerbs' }),
  U10398X100: pinch(curve(220, 180, KW, KS, { detail: 'kerbs' }), 40),
  U10537X100: curve(220, 180, KW, KS, { detail: 'banked' }),
  // The bridge is four sections, two of each kind; their length is estimated from the picture on the box.
  'U10538X100-rise': straight(360, KW, KS, { detail: 'rise' }),
  'U10538X100-crest': straight(360, KW, KS, { detail: 'crest' }),
  E10288X200: changer(360, KW, KS, 'both'),
  // Each real piece widens from one lane to two; drawn with the lane beside it, so it fits a two-lane road.
  'E10403X200-left': pit(360, KW, KS, 80, false, -1, 50),
  'E10403X200-right': pit(360, KW, KS, 80, false, 1, 50),
  E10291X200: straight(360, KW, KS, { detail: 'pit' }),
  E10292X200: straight(360, KW, KS, { detail: 'finish', ...box(140, 163, 80, 50, 'ADVANCE') }),
  E10478X100: pinch(straight(360, KW, KS, { detail: 'kerbs' }), 40),
  U10590X100: item(340, 40, 'lights', { tint: GREY }),
  A10593X100: item(180, 60, 'display', { label: '000' }),
};
// Polistil 1/32: 175 mm road, 90 mm slot spacing; radii as in build-additional-packs.cts.
const PO = 175,
  POS = 90;
const polistil: Record<string, P> = {
  A12: straight(300, PO, POS, box(110, 178, 80, 30, 'POWER')),
  A26: straight(300, PO, POS, { detail: 'finish', ...box(110, 178, 80, 30, 'LAP') }),
  A219: straight(300, PO, POS, { detail: 'finish' }),
  A27: crossover(300, PO, POS),
  A21: pinch(straight(300, PO, POS, { detail: 'kerbs' }), 40),
  A206: pit(300, PO, POS, 90),
  A207: pit(300, PO, POS, 90, true),
  A16: curve(172.31, 60, PO, POS, { detail: 'banked' }),
  A15: curve(347.31, 30, PO, POS, { detail: 'banked' }),
  A20: item(300, 12, 'rail', { tint: WHITE }),
  A10: item(120, 40, 'support', { tint: GREY }),
};
// SCX Compact 1:43: 114 mm road, 57 mm slot spacing; radii as in build-additional-packs.cts.
const SC = 114,
  SCS = 57;
const scxCompact: Record<string, P> = {
  connection: straight(114, SC, SCS, box(22, 117, 70, 40, 'POWER')),
  C10275: straight(114, SC, SCS, { detail: 'finish', ...box(12, 117, 90, 90, 'LAP') }),
  C10472: crossover(342, SC, SCS),
  C10471: curve(114, 45, SC, SCS, { detail: 'banked' }),
  C10380: item(342, 114, 'loop', { tint: GREY }),
  C10520: item(230, 90, 'support', { tint: '#4aa3d8' }),
};
const TABLE: Record<string, Record<string, P>> = {
  carrera,
  'afx-racing': afx,
  'carrera-go': go,
  'carrera-hybrid': hybrid,
  'fleischmann-auto-rallye': fleischmann,
  polistil,
  'scx-compact': scxCompact,
  ninco,
  policar,
  scaleauto,
  scalextric,
  scx,
};
/** The approximate dimensions of a pack piece (by its id, e.g. 'carrera:20517'), or null. */
function approximate(id: string): P | null {
  const at = id.indexOf(':'),
    p = TABLE[id.slice(0, at)]?.[id.slice(at + 1)];
  return p ? structuredClone(p) : null;
}
const NOTE = 'Dimensions approximated from the catalogue drawing, published lengths and the pack grid.';
/**
 * Gives a built pack's pieces without geometry their approximate dimensions: their geometry, their
 * picture (written to the asset file), and the gallery artwork (art, keyed by key(piece id)).
 */
/** Each pack's look: its road texture and border colour, and whether it has kerbs and centre dashes. */
const STYLES: Record<string, G.RenderStyle> = {
  'slotforge.policar': { road: 'url(#pc-grain)', border: 'url(#pc-grain)', kerb: false, dashes: false },
  'slotforge.ninco': { road: 'url(#ninco-grain)', border: 'url(#ninco-grain)', kerb: false, dashes: false },
  'slotforge.scaleauto-pro-track': { road: 'url(#sa-grain)', border: 'url(#sa-grain)', kerb: false, dashes: false },
  'slotforge.scalextric-sport-digital': { road: 'url(#sc-grain)', border: '#b69d70', dashes: false },
  'slotforge.scx': { road: 'url(#scx-grain)', border: '#b8323a', dashes: false },
  'slotforge.afx-racing': { road: '#1c1e20', dashes: false },
  'slotforge.carrera-go': { road: '#303236' },
  'slotforge.carrera-hybrid': { road: '#272b2e', dashes: false },
  'slotforge.fleischmann-auto-rallye': { road: '#262829', dashes: false },
  'slotforge.polistil': { road: '#2b2d2f', dashes: false },
  'slotforge.scx-compact': { road: '#2a2c2e', dashes: false },
};
function apply(
  pack: { id: string; pieces: PackPiece<unknown>[] },
  art: Map<string, Artwork | { body: string; boundsMm: number[] }>,
  root: string,
  key = (id: string) => id,
  /** The pack's own SVG patterns (its road textures), for the piece pictures. */
  defs = ''
): void {
  const fs = process.getBuiltinModule('node:fs'),
    path = process.getBuiltinModule('node:path');
  for (const piece of pack.pieces) {
    const q = piece.geometry ? null : approximate(piece.id);
    if (!q) continue;
    const { body, ...derived } = G.render(q, STYLES[pack.id]);
    piece.geometry = {
      template: q.type,
      parameters: q,
      derived,
      status: 'approximate',
      parameterEvidence: NOTE,
    };
    piece.preview = { ...piece.preview, status: 'approximate-model', bounds: derived.boundsMm };
    piece.capabilities = {
      ...piece.capabilities,
      preview: true,
      nominalSnap: derived.connectors.length > 0,
      nominalLaneLength: derived.lanePaths.length > 0,
    };
    piece.evidence = { ...piece.evidence, geometry: 'approximate' } as PackPiece<unknown>['evidence'];
    piece.notes = [NOTE];
    art.set(key(piece.id), { body, bounds: derived.boundsMm, boundsMm: derived.boundsMm });
    fs.writeFileSync(path.join(root, piece.asset), G.svg(body, derived.boundsMm, piece.name, NOTE, defs));
  }
}
/** Adds the estimated pieces and the look of a pack described in more-systems.ts. */
function register(id: string, pieces: Record<string, P>, style: G.RenderStyle): void {
  TABLE[id] = pieces;
  STYLES['slotforge.' + id] = style;
}
export {
  approximate,
  apply,
  register,
  TABLE,
  straight,
  curve,
  crossover,
  pinch,
  narrowing,
  changer,
  crossing,
  road,
  border,
  curveBorder,
  item,
  box,
  RED,
  WHITE,
  GREY,
};
