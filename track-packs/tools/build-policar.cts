import type { Artwork, PackPiece, PieceOptions, Product, Source } from './pack-types.d.ts';
// Design catalogue authoring only. No editor or plugin runtime is implemented.
const fs = require('node:fs'),
  path = require('node:path'),
  G: typeof import('./geometry.ts') = require('./geometry.ts');
const root = path.resolve(__dirname, '../policar');
fs.mkdirSync(path.join(root, 'assets'), { recursive: true });
const pieces: PackPiece[] = [],
  products: Product[] = [],
  art = new Map<string, Artwork>(),
  W = 179,
  S = 90,
  B = 60;
const sources: Source[] = [
  {
    id: 'geometry-2023',
    title: 'Policar dimensional flyer, March 2023',
    url: 'https://www.policar.it/wp-content/uploads/2023/03/A4-_-FLYER-PISTA-WEB-21-03-2023.pdf',
    pages: [1],
    note: 'Dimension diagram visually inspected; source saved in research/policar.',
  },
  {
    id: 'catalogue-2025',
    title: 'Policar / Slot.it spare-parts catalogue, January 2025',
    url: 'https://www.policar.it/wp-content/uploads/2025/02/SPAREPARTS-policarslotit-2024.pdf',
    pages: [28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39],
    note: 'PDF page numbers. Cover identifies January 2025 despite the 2024 filename. Track photographs and captions visually inspected.',
  },
  {
    id: 'manufacturer-track',
    title: 'Policar manufacturer track catalogue and specifications',
    url: 'https://policar.it/policar-track/',
    note: 'Checked 29 October 2026. Lists 90 mm lane spacing, 60 mm borders and product quantities. P058 angle conflicts with both PDFs.',
  },
  {
    id: 'style',
    title: 'SlotForge Timing interface reference',
    url: 'https://github.com/theDutchmanJames/SlotForgeTiming/blob/main/renderer/styles.css',
  },
];
const P = G.path,
  E = G.attrs,
  pt = (r: number, a: number) => G.pt(r, (a * Math.PI) / 180),
  arc = (r: number, a: number) => `M 0 ${-r} A ${r} ${r} 0 0 1 ${pt(r, a)}`;
const rect = (x: number, y: number, w: number, h: number, fill: string, stroke = 'none', rx = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" rx="${rx}"/>`;
const text = (x: number, y: number, s: string, size = 14, color = '#e8e6e1') =>
  `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-family="Segoe UI,sans-serif">${E(s)}</text>`;
const grain =
  '<defs><pattern id="pc-grain" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#181a1c"/><path d="M .5 1 l 1 -.4 M 3 4 l 1.2 .6 M 5 1 l -.5 1" stroke="#3a3c3e" stroke-width=".65"/><circle cx="1" cy="5" r=".5" fill="#090a0b"/></pattern></defs>';
const surface = (d: string) => P(d, 'url(#pc-grain)', '#51555a', 0.8);
const rail = (d: string) => P(d, 'none', '#777f84', 10) + P(d, 'none', '#d2d5d7', 7.4) + P(d, 'none', '#050708', 2.8);
function road(p: SF.PieceParameters): Artwork {
  const g = G.derive(p);
  let body = surface(g.outlineSvgPath);
  for (const l of g.lanePaths) body += rail(l.d);
  for (const c of g.connectors) {
    for (const l of c.lanes)
      body += `<g transform="translate(${l.position}) rotate(${c.outwardAngleDeg})">${rect(0, -8, 24, 16, '#151719', '#484c50', 3)}${rect(3, -4, 15, 8, '#08090a', undefined, 2)}</g>`;
    body += `<g transform="translate(${c.position}) rotate(${c.outwardAngleDeg})">${rect(-18, -p.widthMm / 2 + 4, 10, 5, '#060708', undefined, 1)}${rect(-18, p.widthMm / 2 - 9, 10, 5, '#060708', undefined, 1)}</g>`;
  }
  return { body, bounds: g.boundsMm };
}
const straight = (L = 358, count = 2) =>
  road({ type: 'straight', lengthMm: L, widthMm: count === 1 ? 89.5 : W, laneCount: count, laneSpacingMm: S });
function border(p: SF.PieceParameters): Artwork {
  const g = G.derive(p);
  let body = surface(g.outlineSvgPath);
  const d =
    p.type === 'straight-border'
      ? `M 0 ${B - 3} H ${p.lengthMm}`
      : arc(p.side === 'outer' ? p.innerRadiusMm! + B - 3 : p.innerRadiusMm! + 3, p.angleDeg!);
  body += P(d, 'none', '#090a0b', 5) + P(d, 'none', '#41464b', 1.4);
  return { body, bounds: g.boundsMm };
}
function add(id: string, name: string, category: string, v: Artwork, opts: PieceOptions = {}) {
  const params = opts.params,
    geometry = params
      ? {
          template: params.type,
          parameters: params,
          derived: G.derive(params),
          status: 'published-dimensions-with-derived-offsets',
        }
      : null;
  const isRoad = opts.road ?? !['Straight borders', 'Curve borders', 'End borders', 'Accessories'].includes(category),
    sku = opts.sku || id + '-' + opts.qty;
  const p = {
    id: 'policar:' + id,
    revision: 1,
    name,
    manufacturerSku: sku,
    category,
    kind: opts.kind || 'piece',
    systems: opts.systems || ['policar-modern'],
    asset: `assets/${id}.svg`,
    physicalTrackPieces: opts.trackCount !== undefined ? opts.trackCount : isRoad ? 1 : 0,
    physicalAccessoryPieces: opts.accessoryCount !== undefined ? opts.accessoryCount : isRoad ? 0 : 1,
    geometry,
    preview: {
      status: geometry ? 'published-dimension-model' : 'illustrative-only',
      representation: opts.representation || 'top-view',
      bounds: v.bounds,
      units: geometry ? 'mm' : 'illustrative-coordinate-units',
      connectorArtwork: 'Schematic tongues, clips and recesses; excluded from usable road dimensions.',
    },
    capabilities: {
      preview: true,
      nominalSnap: !!geometry && isRoad,
      nominalBorderFit: !!geometry && !isRoad,
      nominalLaneLength: !!geometry && isRoad,
      exactFit: false,
    },
    mirror: opts.mirror || {
      mode: isRoad ? 'reorient-same-piece' : 'reorient-accessory',
      note: 'Ordinary pieces may be reoriented; preserve endpoint and lane ordering.',
    },
    evidence: {
      sources: ['geometry-2023', 'catalogue-2025', 'manufacturer-track'],
      identity: 'published',
      geometry: geometry ? 'published-envelope-derived-slots' : 'unresolved',
      missing: geometry
        ? [
            'Mould tolerances and exact connector outline',
            ...(isRoad ? ['Independent slot offsets from road edges'] : []),
          ]
        : ['Full occupied outline and attachment geometry', ...(isRoad ? ['Exact slot routes and connectivity'] : [])],
    },
    publishedDimensions: opts.dimensions || {},
    notes: opts.notes || [],
    ...opts.extra,
  };
  pieces.push(p);
  art.set(id, v);
  const [x, y, w, h] = v.bounds;
  fs.writeFileSync(
    path.join(root, p.asset),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x - 28} ${y - 28} ${w + 56} ${h + 56}" role="img"><title>${E(name)}</title><desc>${E(geometry ? 'Published nominal envelope; derived slot offsets and illustrative connector details.' : 'Identification illustration. SVG coordinates are not physical measurements.')}</desc>${grain}${v.body}</svg>`
  );
  products.push({
    sku,
    name,
    // Every policar piece states its retail quantity (the SKU is built from it too).
    contents: [{ pieceId: p.id, quantity: opts.qty! }],
    sourceIds: ['manufacturer-track', 'catalogue-2025'],
    notes: opts.productNotes || [],
  });
  return p;
}
for (const [id, L, count] of [
  ['P008', 358, 2],
  ['P023', 179, 2],
  ['P024', 61.4, 2],
  ['P091', 179, 1],
  ['P092', 61.4, 1],
] as [string, number, number][]) {
  const p = { type: 'straight', lengthMm: L, widthMm: count === 1 ? 89.5 : W, laneCount: count, laneSpacingMm: S };
  add(id, `${count === 1 ? 'Single-lane' : 'Two-lane'} straight · ${L} mm`, 'Straights', road(p), {
    params: p,
    qty: 4,
    dimensions: { lengthMm: L, widthMm: p.widthMm },
    notes: ['Road width from dimensional flyer. Slots centred within the surface; offset from either edge is derived.'],
  });
}
for (const [id, r, a, qty] of [
  ['P009', 1, 45, 4],
  ['P013', 1, 22.5, 4],
  ['P014', 2, 45, 2],
  ['P043', 2, 22.5, 2],
  ['P044', 3, 22.5, 2],
  ['P045', 4, 22.5, 2],
  ['P077', 5, 11.25, 4],
] as [string, number, number, number][]) {
  const p = {
    type: 'curve',
    innerRadiusMm: 89.5 + (r - 1) * W,
    widthMm: W,
    angleDeg: a,
    laneCount: 2,
    laneSpacingMm: S,
  };
  add(id, `R${r} curve · ${a}°`, 'Curves', road(p), {
    params: p,
    qty,
    dimensions: { innerRadiusMm: p.innerRadiusMm, outerRadiusMm: p.innerRadiusMm + W, angleDeg: a },
    notes: [
      'Adjacent road radius families nest at their published edges. 90 mm slot spacing with centred offsets is a nominal model.',
    ],
  });
}
for (const [id, L] of [
  ['P002', 179],
  ['P061', 61.4],
] as [string, number][]) {
  const p: SF.PieceParameters = { type: 'straight-border', lengthMm: L, widthMm: B, side: 'outer' };
  add(id, `Straight border · ${L} mm`, 'Straight borders', border(p), {
    params: p,
    qty: 6,
    dimensions: { lengthMm: L, widthMm: B },
    notes: ['Black textured shoulder with raised outer lip. Guardrails are separate accessories.'],
    extra: { attachment: { type: 'road-edge', lengthMm: L } },
  });
}
for (const [r, innerId, outerId] of [
  [1, 'P051', 'P053'],
  [2, 'P052', 'P054'],
  [3, 'P055', 'P056'],
  [4, 'P057', 'P058'],
  [5, 'P071', 'P072'],
] as [number, string, string][])
  for (const [id, side] of [
    [innerId, 'inner'],
    [outerId, 'outer'],
  ] as [string, 'inner' | 'outer'][]) {
    const roadInner = 89.5 + (r - 1) * W,
      a = r === 5 || id === 'P058' ? 11.25 : 22.5,
      ri = side === 'inner' ? roadInner - B : roadInner + W,
      p = { type: 'curve-border', innerRadiusMm: ri, widthMm: B, angleDeg: a, side },
      conflict = id === 'P058';
    add(id, `R${r} ${side} border${conflict ? ' · angle disputed' : ` · ${a}°`}`, 'Curve borders', border(p), {
      params: conflict ? undefined : p,
      qty: 6,
      dimensions: { widthMm: B, ...(!conflict ? { angleDeg: a } : {}) },
      notes: conflict
        ? [
            '2023 dimension flyer and January 2025 catalogue show 11.25°. Current website says 22.5°. Drawing follows the PDFs; fit and automatic quantity matching remain disabled pending resolution.',
          ]
        : ['60 mm black border; attachment radius derived from the published matching road edge.'],
      extra: {
        attachment: {
          type: 'curve-edge',
          radiusFamily: r,
          side,
          radiusMm: side === 'inner' ? roadInner : roadInner + W,
          angleDeg: conflict ? null : a,
        },
        ...(conflict
          ? {
              conflicts: [
                {
                  field: 'angleDeg',
                  values: [
                    { value: 11.25, sourceIds: ['geometry-2023', 'catalogue-2025'] },
                    { value: 22.5, sourceIds: ['manufacturer-track'] },
                  ],
                  resolution: 'unresolved',
                  illustrationValue: 11.25,
                },
              ],
            }
          : {}),
      },
    });
  }
for (const [id, side, other] of [
  ['P059', 'left', 'P060'],
  ['P060', 'right', 'P059'],
]) {
  let body = surface('M 0 0 H 90 V 60 Q 18 60 0 0 Z') + P('M 3 4 Q 20 57 89 57', 'none', '#464a4f', 2);
  if (side === 'right') body = `<g transform="translate(90 0) scale(-1 1)">${body}</g>`;
  add(
    id,
    `End border · ${side}`,
    'End borders',
    { body, bounds: [0, 0, 90, 60] },
    {
      qty: 6,
      mirror: { mode: 'counterpart', pieceId: 'policar:' + other },
      notes: [
        'Rounded black end cap, drawn from catalogue photographs. Taper length and end attachment are not dimensioned.',
      ],
    }
  );
}
for (const [id, name, L, foreign] of [
  ['P006', 'Ninco adapter', 179, 'ninco'],
  ['P046', 'Polistil / Fleischmann adapter', 61.4, 'polistil-fleischmann-legacy'],
] as [string, string, number, string][]) {
  const v = straight(L);
  v.body += rect(L - 6, 0, 6, W, '#42464a');
  add(id, name, 'Special track', v, {
    qty: 2,
    dimensions: { lengthMm: L, policarWidthMm: W },
    notes: [
      'Published length and Policar width retained. Foreign-end slot positions and connector outline unresolved; picture is schematic.',
    ],
    extra: { endpointSystems: ['policar-modern', foreign] },
  });
}
let cross = straight();
cross.body =
  surface('M 0 0 H 358 V 179 H 0 Z') +
  rail('M 0 44.5 C 140 44.5 218 134.5 358 134.5') +
  rail('M 0 134.5 C 140 134.5 218 44.5 358 44.5') +
  rect(175, 85, 8, 9, '#050708');
add('P027', 'Analogue crossover · 358 mm', 'Special track', cross, {
  qty: 2,
  systems: ['policar-analogue'],
  dimensions: { lengthMm: 358, widthMm: W },
  notes: [
    'Passive slot crossover. Curved transition routes are illustrative; do not substitute straight-piece lane lengths.',
  ],
});
let lc = straight(716);
lc.body +=
  rail('M 42 44.5 C 230 44.5 260 134.5 480 134.5') +
  rail('M 42 134.5 C 230 134.5 260 44.5 480 44.5') +
  P('M 358 0 V 179', 'none', '#5d6165', 1) +
  rect(28, 40, 6, 9, '#050708') +
  rect(28, 130, 6, 9, '#050708');
add('P090', 'oXigen double lane changer · 716 mm', 'Digital track', lc, {
  qty: 1,
  kind: 'assembly',
  trackCount: 2,
  systems: ['policar-oxigen'],
  dimensions: { lengthMm: 716, widthMm: W },
  mirror: { mode: 'forbidden', reason: 'Sensor and flipper travel direction must be preserved.' },
  notes: [
    'Two standard-length road sections form one retail lane-changer assembly. Branch curves, sensors and flippers are illustrative.',
  ],
  productNotes: ['One assembled product; two road sections. Keep purchase quantity separate from physical road count.'],
});
function deadStrip() {
  const v = straight(179);
  for (const y of [44.5, 134.5]) for (const x of [82, 96]) v.body += rect(x, y - 5, 2, 10, '#020304');
  return v;
}
const dead = deadStrip();
dead.body +=
  P('M 110 179 C 110 205 160 205 174 190', 'none', '#ba3036', 2) +
  P('M 120 179 C 120 199 154 199 170 188', 'none', '#111315', 2);
dead.bounds = [0, 0, 179, 207];
add('P098', 'Dead-strip straight with cables · 179 mm', 'Timing and power', dead, {
  qty: 1,
  dimensions: { roadLengthMm: 179, roadWidthMm: W },
  notes: ['Slot interruptions and cable exits illustrated. Cable envelope and sensing breaks not fully dimensioned.'],
});
function device(lanes: number, counter: boolean) {
  let body = '';
  for (let i = 0; i < lanes / 2; i++)
    body += `<g transform="translate(0 ${i * W})">${(counter ? deadStrip() : straight(179)).body}</g>`;
  body += `<g transform="translate(0 ${(lanes / 2) * W})">${border({ type: 'straight-border', lengthMm: 179, widthMm: B, side: 'outer' }).body}</g>`;
  const y = (lanes / 2) * W + B;
  body += P(`M 0 ${y} H 179 L 160 ${y + 70} H 20 Z`, '#111417', '#4c5258', 1);
  body += rect(24, y + 12, 131, 14, counter ? '#373f47' : '#a2a73b', undefined, 2);
  if (counter) body += text(43, y + 23, 'LAP COUNTER', 9);
  else for (const x of [44, 134]) body += `<circle cx="${x}" cy="${y + 48}" r="7" fill="#050607" stroke="#656a70"/>`;
  return { body, bounds: [0, 0, 179, y + 70] };
}
for (const [id, lanes, counter, name] of [
  ['P015', 2, false, 'Analogue powerbase · lanes 1–2'],
  ['P016', 4, false, 'Analogue powerbase · lanes 3–4'],
  ['P096', 2, true, 'Bluetooth lap counter · 2 lanes'],
  ['P097', 4, true, 'Bluetooth lap counter · 4 lanes'],
] as [string, number, boolean, string][])
  add(id, name, 'Timing and power', device(lanes, counter), {
    qty: 1,
    kind: 'assembly',
    trackCount: null,
    accessoryCount: null,
    systems: [counter ? 'policar-timing' : 'policar-analogue'],
    dimensions: counter ? {} : { roadLengthMm: 179 },
    mirror: { mode: 'forbidden', reason: 'Device location, wiring and lane identities must be preserved.' },
    notes: [
      `${lanes}-lane assembly shown as in the catalogue photo. Complete housing footprint, component count and route definitions are unresolved; displayed dimensions must not be used for room-fit checks.`,
    ],
    extra: { displayLaneCount: lanes },
  });
for (const [id, color, name] of [
  ['P020', '#e8e7df', 'White'],
  ['P020g', '#8e969d', 'Grey'],
]) {
  let body = '';
  for (const x of [25, 115, 205]) body += rect(x, 0, 8, 55, color, '#626a71', 2) + rect(x - 9, 51, 26, 7, '#33383e');
  for (const y of [4, 19, 34]) body += rect(0, y, 250, 9, color, '#646b70', 3);
  add(
    id,
    `${name} triple-rail guardrail · 250 mm`,
    'Accessories',
    { body, bounds: [0, 0, 250, 58] },
    {
      qty: 10,
      representation: 'side-view-identification',
      dimensions: { lengthMm: 250 },
      notes: [
        'Side elevation for identification; height, feet and occupied plan-view envelope are unverified. Separate from the black borders.',
      ],
    }
  );
}
let wall = rect(0, 0, 350, 45, '#d7dbe0', '#9da7ae', 2);
for (const x of [25, 145, 265]) wall += P(`M ${x} 40 l 15 -25 v 40 h -35 Z`, '#1b1e22', '#515861', 1);
add(
  'P073',
  'Flexible barrier and clips · 1 metre',
  'Accessories',
  { body: wall, bounds: [0, 0, 350, 55] },
  {
    qty: 6,
    kind: 'accessory-set',
    accessoryCount: null,
    representation: 'side-view-identification',
    dimensions: { barrierLengthMm: 1000 },
    notes: [
      'Catalogue specifies use without borders. Shortened side-view symbol; installed curvature, support footprint and clip count unresolved.',
    ],
  }
);
let bridge = '';
for (const x of [35, 205])
  bridge += rect(x, 35, 23, 100, '#15191e', '#4d555d', 2) + rect(x - 12, 128, 47, 11, '#11151a', '#4d555d', 3);
bridge += rect(0, 12, 280, 28, '#126da7', '#6aa6c8', 3) + rect(0, 43, 280, 9, '#145f8c', '#4583a8');
for (let x = 12; x < 280; x += 22) bridge += P(`M ${x} 17 v 18`, 'none', '#164a70', 3);
add(
  'P010',
  'Bridge support set',
  'Accessories',
  { body: bridge, bounds: [0, 0, 280, 139] },
  {
    qty: 4,
    kind: 'accessory-set',
    accessoryCount: null,
    representation: 'side-view-identification',
    notes: [
      'Blue beams on black pillars, following catalogue photo. Support hardware only: does not add road or lane length. Height, span and constituent counts unresolved.',
    ],
  }
);
for (const [id, name, qty, shape] of [
  ['P007', 'Ninco adapter spare clip', 4, 0],
  ['P074', 'Straight locking clip', 10, 1],
  ['P075', 'Curve locking clip', 10, 2],
  ['P076', 'Intersection locking clip', 20, 3],
] as [string, string, number, number][]) {
  let d =
    shape === 3
      ? 'M 20 0 H 40 V 20 H 60 V 40 H 40 V 60 H 20 V 40 H 0 V 20 H 20 Z'
      : shape === 2
        ? 'M 0 15 Q 30 -5 60 15 V 40 Q 30 20 0 40 Z'
        : 'M 0 10 H 60 V 40 H 45 V 25 H 15 V 40 H 0 Z';
  let body = P(d, '#13171b', '#626970', 1.5) + rect(24, 15, 12, 8, '#07090b');
  add(
    id,
    name,
    'Accessories',
    { body, bounds: [0, 0, 60, 60] },
    {
      qty,
      representation: 'identification-icon',
      notes: ['Schematic hardware symbol based on the catalogue. Size and mounting envelope are not measured.'],
    }
  );
}
const pack = {
  format: 'slotforge.track-pack',
  formatVersion: '0.1-draft',
  id: 'slotforge.policar',
  version: '0.1.0-design',
  title: 'Policar',
  manufacturer: 'Galileo Engineering / Policar',
  date: '2026-10-29',
  units: 'mm',
  status: 'first-design-pack-published-and-illustrative',
  runtime: { containsExecutableCode: false, importerImplemented: false },
  scope: {
    basis:
      'Modern Policar 1:32 track, borders, lane changer, power/timing assemblies and track-mounted hardware listed on the manufacturer site and catalogue pages 28–39.',
    excluded: [
      'Vintage Policar / Polistil pieces beyond adapter identity',
      'Complete starter sets and cosmetic variants',
      'P070 Polistil / Fleischmann powerbase kit pending assembly reference',
      'Loose electrical spares, controllers, power supplies, cables and banners',
    ],
    availability: 'Catalogue coverage is not a stock or availability claim.',
  },
  defaults: {
    trackWidthMm: W,
    singleLaneWidthMm: 89.5,
    laneSpacingMm: S,
    borderWidthMm: B,
    status: 'published-with-derived-slot-offsets',
    slotOffsetsMm: [44.5, 134.5],
    note: '179 mm road width from dimensional flyer; 90 mm lane spacing from manufacturer prose. Centred offsets are derived, not directly dimensioned. Side-by-side modules consequently have a nominal 89 mm inter-module slot gap. Do not silently round width to 180 mm or claim uniform 90 mm spacing across nested modules.',
  },
  visualStyle: {
    road: 'Coarse black textured plastic; plain road without centre dashes',
    slots: 'Paired silver rails and dark guide slots',
    borders: 'Black textured 60 mm shoulders and raised outer lip; no coloured kerbs',
    accessories: 'Separate white/grey triple-rail guardrails, flexible barrier, blue bridge beams on black pillars',
    basis: 'Manufacturer catalogue photos inspected; original SVG interpretations, not copied product photographs',
  },
  sources,
  pieces,
  products,
  precisionPolicy: {
    illustrationsAreNotGeometry: true,
    exactFitAllowed: false,
    unknownLength: null as null,
    unknownCount: null as null,
    nominalLengthsMustBeLabelled: true,
  },
  outstanding: [
    'Resolve P058 angle: 11.25° in PDFs versus 22.5° on website',
    'Confirm exact slot offsets and inter-module slot spacing',
    'Document connector, cap, housing, guardrail and support envelopes',
    'Document special lane routes and assembly component inventories',
    'Add P070 after obtaining a clear assembly reference',
  ],
};
const Approx: typeof import('./approximate.ts') = require('./approximate.ts');
Approx.apply(pack, art, root, id => id.slice(8), grain);
fs.writeFileSync(path.join(root, 'pack.json'), JSON.stringify(pack, null, 2));
fs.writeFileSync(
  path.join(root, 'coverage.json'),
  JSON.stringify(
    {
      scope: pack.scope,
      productCount: products.length,
      drawingCount: pieces.length,
      roadGeometryCount: pieces.filter(p => p.geometry && p.capabilities.nominalLaneLength).length,
      borderGeometryCount: pieces.filter(p => p.capabilities.nominalBorderFit).length,
      coveredProductSkus: products.map(p => p.sku),
      unresolved: pack.outstanding,
    },
    null,
    2
  )
);
fs.copyFileSync(
  path.resolve(__dirname, '../../designs/slotforge-reference.css'),
  path.join(root, 'slotforge-reference.css')
);
function fit(v: Artwork, x: number, y: number, w: number, h: number) {
  const [bx, by, bw, bh] = v.bounds,
    k = Math.min(w / (bw + 56), h / (bh + 56));
  return `<g transform="translate(${x + (w - bw * k) / 2} ${y + (h - bh * k) / 2}) scale(${k}) translate(${-bx} ${-by})">${v.body}</g>`;
}
let board =
  rect(0, 0, 1500, 1080, '#171b21') +
  rect(0, 0, 1500, 64, '#222831') +
  text(28, 41, 'SlotForge Circuit', 22) +
  text(1170, 40, 'TRACK PACKS / POLICAR', 15) +
  text(28, 120, 'Policar', 34) +
  text(28, 153, `${pieces.length} original vector drawings · 90 mm lane spacing · 60 mm black borders`, 17, '#98a0ab');
const featured = [
  ['P008', 'Textured black straights', '358 / 179 / 61.4 mm'],
  ['P014', 'Nested curve families', 'R1 through R5'],
  ['P054', 'Matching black borders', '60 mm wide · separate guardrails'],
  ['P091', 'Single-lane straights', '89.5 mm road width'],
  ['P090', 'oXigen double lane changer', '716 mm assembly · routes illustrative'],
  ['P027', 'Analogue crossover', '358 mm · routes illustrative'],
  ['P016', 'Power and timing bases', 'Housing footprint still unresolved'],
  ['P020', 'Separate triple-rail guardrails', 'White or grey · side-view symbol'],
  ['P010', 'Bridge supports', 'Blue beams · hardware, no road'],
];
for (let i = 0; i < featured.length; i++) {
  const [id, title, sub] = featured[i],
    x = 28 + (i % 3) * 490,
    y = 182 + Math.floor(i / 3) * 270,
    p = pieces.find(p => p.id === 'policar:' + id)!;
  board +=
    rect(x, y, 474, 252, '#222831', '#343b47', 8) +
    text(x + 18, y + 31, title, 20) +
    text(x + 18, y + 56, sub, 14, '#98a0ab') +
    fit(art.get(id)!, x + 20, y + 76, 434, 133) +
    text(
      x + 18,
      y + 232,
      p.manufacturerSku + ' · ' + (p.geometry ? 'Published dimension model' : 'Illustration'),
      12,
      '#e5c66f'
    );
}
board += text(
  28,
  1030,
  'Published dimensions are separated from inferred details. P058 angle conflict and special footprints remain flagged.',
  16,
  '#98a0ab'
);
fs.writeFileSync(
  path.join(root, 'overview.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="1080" viewBox="0 0 1500 1080">${grain}${board}</svg>`
);
let contact =
  rect(0, 0, 1400, Math.ceil(pieces.length / 5) * 220 + 70, '#171b21') +
  text(20, 35, 'POLICAR · complete artwork contact sheet', 23);
pieces.forEach((p, i) => {
  const x = 15 + (i % 5) * 278,
    y = 60 + Math.floor(i / 5) * 220;
  contact +=
    rect(x, y, 266, 208, '#222831', '#343b47', 8) +
    fit(art.get(p.id.slice(8))!, x + 10, y + 10, 246, 145) +
    text(x + 12, y + 178, p.manufacturerSku, 14) +
    text(x + 12, y + 198, p.category, 12, '#98a0ab');
});
fs.writeFileSync(
  path.join(root, 'contact-sheet.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="${Math.ceil(pieces.length / 5) * 220 + 70}">${grain}${contact}</svg>`
);
const groups = [...new Set(pieces.map(p => p.category))];
const cards = (g: string) =>
  pieces
    .filter(p => p.category === g)
    .map(
      p =>
        `<article class="card"><div class="art"><img src="${p.asset}" alt="${E(p.name)}"></div><h3>${E(p.name)}</h3><p class="meta">${p.manufacturerSku} · ${p.geometry ? 'Published dimension model' : 'Illustration only'}</p><p>${E(p.notes.join(' '))}</p><a href="${p.asset}">Open SVG</a> · <a href="#${p.id}">Definition</a></article>`
    )
    .join('');
fs.writeFileSync(
  path.join(root, 'index.html'),
  `<!doctype html><html lang="en" data-theme="dark"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SlotForge Circuit · Policar Track Pack</title><link rel="stylesheet" href="slotforge-reference.css"><style>main{max-width:1500px;margin:auto;padding:24px}a{color:#75b6df}nav a{padding:8px 12px;color:var(--ink);text-decoration:none}nav .selected{border-bottom:3px solid var(--accent)}h2{font-size:24px;margin:0 0 12px}h3{font-size:17px;margin:12px 0 8px}p{color:var(--muted);line-height:1.6}.card{padding:18px;background:var(--panel);border:1px solid var(--line);border-radius:8px}.gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px}.art{height:170px;background:var(--bg);border-radius:6px;padding:14px}.art img{width:100%;height:100%;object-fit:contain}.meta{color:#dfc57b;font-size:13px}.hero{width:100%;height:auto}section{margin:28px 0}.notice{border-left:3px solid #dfc57b}.toc{display:flex;flex-wrap:wrap;gap:18px}details{margin:8px 0;border:1px solid var(--line);border-radius:6px;padding:12px}summary{cursor:pointer}pre{white-space:pre-wrap;word-break:break-word;font-size:12px}.stats{display:flex;gap:32px;flex-wrap:wrap}.stat strong{display:block;font-size:32px}li{margin:8px 0}@media(max-width:650px){header{flex-wrap:wrap}main{padding:12px}}@media print{body{background:white;color:black}.card{background:white;box-shadow:none}.art{background:#eee}header,nav,.toc,details{display:none}p{color:#333}.gallery{grid-template-columns:repeat(2,1fr)}article{break-inside:avoid}}</style><header><h1>SlotForge Circuit</h1><nav><a href="../index.html">Track Packs</a><a class="selected" href="#overview">Policar</a></nav></header><main><section id="overview"><h2>Policar Track Pack</h2><p>Modern 1:32 track · original vector artwork · design draft 0.1.0</p><div class="stats"><div class="stat"><strong>${pieces.length}</strong>Drawings / product definitions</div><div class="stat"><strong>90 mm</strong>Published lane spacing</div><div class="stat"><strong>60 mm</strong>Published border width</div></div></section><img class="hero" src="overview.svg" alt="Policar design overview"><section class="card notice"><h2>Policar’s own appearance and geometry</h2><p>Coarse black track, plain black borders, paired silver rails and separate white or grey guardrails follow the manufacturer photographs. Bridge supports use blue beams and black pillars. All artwork is newly drawn SVG.</p><p>The dimensional flyer supplies 179 mm double-lane width, 89.5 mm single-lane width and the nested radius family. The website gives 90 mm slot spacing. Centred slot offsets are derived: neighbouring modules consequently have a nominal 89 mm inter-module slot gap. Exact slot offsets and manufacturing tolerances remain unverified. Lane spacing stays independent of road width.</p><p>12 road models and 11 border models have published dimensional bases. Other drawings identify the product but cannot establish exact fit or lane length. No app or importer is implemented.</p></section><section class="card notice"><h2>One specification conflict: P058</h2><p>The R4 outer border is 11.25° in the 2023 dimension drawing and January 2025 catalogue, but 22.5° on the current website. The picture follows the PDFs; its geometry and automatic fit remain disabled until this is resolved.</p></section><section><h2>Catalogue</h2><div class="toc">${groups.map(g => `<a href="#${g.replaceAll(' ', '-')}">${g}</a>`).join('')}</div></section>${groups.map(g => `<section id="${g.replaceAll(' ', '-')}"><h2>${g}</h2><div class="gallery">${cards(g)}</div></section>`).join('')}<section class="card"><h2>Sources and coverage</h2><p>Includes the modern track range, borders, selected power/timing assemblies and track-mounted accessories. P070 legacy-system powerbase kit, starter sets and loose electrical spares are outside this first pack. Retail quantities are separate from physical road counts; unresolved assembly counts are null.</p><ul>${sources.map(s => `<li><a href="${s.url}">${E(s.title)}</a>${s.note ? ' — ' + E(s.note) : ''}</li>`).join('')}</ul><p><a href="pack.json">Track Pack data</a> · <a href="coverage.json">Coverage</a> · <a href="validation.json">Validation</a> · <a href="contact-sheet.png">All drawings</a></p></section><section><h2>Piece definitions</h2>${pieces.map(p => `<details id="${p.id}"><summary>${p.manufacturerSku} · ${E(p.name)}</summary><pre>${E(JSON.stringify(p, null, 2))}</pre></details>`).join('')}</section></main></html>`
);
fs.writeFileSync(
  path.join(root, 'README.txt'),
  `Policar Track Pack — design draft 0.1.0\n\nOpen index.html for the gallery; pack.json contains documented definitions.\n43 original SVG drawings and 43 retail products. 12 road geometry models and\n11 border geometry models use published dimensions with derived details.\n\nPublished: 179 mm road, 89.5 mm single lane, 90 mm lane spacing, 60 mm borders.\nDo not round 179 to 180: centred slots imply 89 mm between adjacent modules.\nSlot edge offsets, tolerances and connector outlines remain unverified.\nP058 angle is disputed: PDFs 11.25 degrees; website 22.5 degrees. No fit model.\nSpecial-piece lane paths and accessory footprints are illustrative. Hardware\nside views must never be interpreted as plan-view footprint measurements.\nUnknown assembly counts are null, not zero. P010 supports add no road length.\n\nSee sources, scope and outstanding fields in pack.json. P070 legacy powerbase\nkit, starter sets and loose electrical spares are outside this first pack.\nRebuild: node track-packs/tools/build-policar.cts\nValidate: node track-packs/tools/validate-policar.cts\n\nDesign/research artefact only. No app, importer or installable runtime plugin.\n`
);
console.log(
  JSON.stringify({
    drawings: pieces.length,
    products: products.length,
    geometryModels: pieces.filter(p => p.geometry).length,
  })
);

require('./navigation.cts')(root);
