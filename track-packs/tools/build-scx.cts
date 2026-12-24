import type { Artwork, PackPiece, PieceOptions, Product, ProductComponent, Source } from './pack-types.d.ts';
// Static design-pack authoring. All drawing coordinates are illustrative, not millimetres.
const fs = require('node:fs'),
  path = require('node:path'),
  G: typeof import('./geometry.ts') = require('./geometry.ts'),
  publish = require('./design-gallery.cts');
const root = path.resolve(__dirname, '../scx'),
  pieces: PackPiece[] = [],
  products: Product[] = [],
  art = new Map<string, Artwork>();
fs.mkdirSync(path.join(root, 'assets'), { recursive: true });
const P = G.path,
  E = G.attrs,
  W = 160,
  S = 80,
  shared = ['scx-classic-original-analogue', 'scx-advance'];
const rect = (x: number, y: number, w: number, h: number, c: string, stroke = 'none', rx = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${c}" stroke="${stroke}"/>`;
const txt = (x: number, y: number, s: string, z = 14, c = '#eef0ee') =>
  `<text x="${x}" y="${y}" font-family="Segoe UI,sans-serif" font-size="${z}" fill="${c}">${E(s)}</text>`;
const defs =
  '<defs><pattern id="scx-grain" width="7" height="7" patternUnits="userSpaceOnUse"><rect width="7" height="7" fill="#424f60"/><circle cx="1.5" cy="2" r=".45" fill="#647183"/><circle cx="5" cy="5" r=".4" fill="#283643"/></pattern></defs>';
const surface = (d: string) => P(d, 'url(#scx-grain)', '#83909e', 0.8),
  rail = (d: string) => P(d, 'none', '#9aa2aa', 8) + P(d, 'none', '#e3e5e3', 6) + P(d, 'none', '#18212c', 2.4);
const pt = (r: number, a: number) => G.pt(r, (a * Math.PI) / 180),
  arc = (r: number, a: number) => `M 0 ${-r} A ${r} ${r} 0 0 1 ${pt(r, a)}`;
const sp = (L = 360, n = 2) => ({
  type: 'straight',
  lengthMm: L,
  widthMm: n === 1 ? S : W,
  laneCount: n,
  laneSpacingMm: S,
});
const cp = (r = 2, a = 45, n = 2) => ({
  type: 'curve',
  innerRadiusMm: 60 + (r - 1) * W + (n === 1 ? S : 0),
  widthMm: n === 1 ? S : W,
  angleDeg: a,
  laneCount: n,
  laneSpacingMm: S,
});
// G is reused only as an SVG drawing helper: none of its assumed dimensions enter pack.geometry.
function loops(g: SF.PieceGeometry) {
  return g.connectors
    .map(
      c =>
        `<g transform="translate(${c.position}) rotate(${c.outwardAngleDeg})">` +
        c.lanes
          .map(l => {
            const offset = Math.hypot(...l.position.map((v, i) => v - c.position[i]));
            const j = c.lanes.indexOf(l),
              y = (c.lanes.length === 1 ? 0 : j === 0 ? -offset : offset) - 12;
            return P(`M 0 ${y - 4} L 13 ${y - 5} Q 23 ${y} 13 ${y + 5} L 0 ${y + 4}`, 'none', '#a9b0b4', 2);
          })
          .join('') +
        '</g>'
    )
    .join('');
}
function road(p: SF.PieceParameters = sp()): Artwork {
  const g = G.derive(p);
  return { body: surface(g.outlineSvgPath) + loops(g) + g.lanePaths.map(l => rail(l.d)).join(''), bounds: g.boundsMm };
}
function add(id: string, name: string, category: string, v: Artwork, o: PieceOptions = {}) {
  const isRoad = o.road ?? !['Borders', 'Barriers', 'Supports', 'Trackside devices'].includes(category);
  const p = {
    id: 'scx:' + id,
    revision: 1,
    name,
    manufacturerSku: o.sku || id,
    category,
    kind: o.kind || 'piece',
    systems: o.systems || shared,
    asset: `assets/${id}.svg`,
    physicalTrackPieces: o.trackCount !== undefined ? o.trackCount : isRoad ? 1 : 0,
    physicalAccessoryPieces: o.accessoryCount !== undefined ? o.accessoryCount : isRoad ? 0 : 1,
    geometry: null as null,
    publishedDimensions: o.dimensions || {},
    preview: {
      status: o.provisional ? 'provisional-family-illustration' : 'illustrative-only',
      representation: o.representation || 'top-view',
      bounds: v.bounds,
      units: 'illustrative-coordinate-units',
      connectorArtwork: 'Open arrowhead loops are identification artwork; mating geometry is unresolved.',
    },
    capabilities: {
      preview: true,
      nominalSnap: false,
      nominalLaneLength: false,
      nominalBorderFit: false,
      exactFit: false,
    },
    mirror: o.mirror || {
      mode: isRoad ? 'reorient-same-piece' : 'reorient-accessory',
      note: 'Preserve slot identities; this does not authorize mirrored electronics.',
    },
    evidence: {
      sources: o.sources || ['scx-2026'],
      identity: 'published',
      appearance: o.provisional ? 'family-based-provisional' : 'catalogue-photo-based',
      geometry: 'incomplete',
      missing: [
        'Verified occupied outline and attachment dimensions',
        ...(isRoad ? ['Verified slot offsets and complete route geometry'] : []),
      ],
    },
    notes: o.notes || [],
    ...o.extra,
  };
  pieces.push(p);
  art.set(p.id, v);
  const [x, y, w, h] = v.bounds;
  fs.writeFileSync(
    path.join(root, p.asset),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x - 25} ${y - 25} ${w + 50} ${h + 50}" role="img"><title>${E(name)}</title><desc>Identification drawing only. Coordinates are not physical measurements. ${E(p.notes.join(' '))}</desc>${defs}${v.body}</svg>`
  );
  if (o.product !== false) product(o.sku || id, name, [component(id, o.qty ?? null)], o.productNotes || []);
  return p;
}
const component = (id: string, quantity: number | null): ProductComponent => ({ pieceId: 'scx:' + id, quantity });
function product(sku: string, name: string, contents: ProductComponent[], notes: string[] = []) {
  products.push({ sku, name, contents, sourceIds: ['scx-2026'], notes });
}
const fixed = {
  mode: 'forbidden',
  reason: 'Directional hardware: do not mirror sensors, switching mechanisms or device housings.',
};
const sources: Source[] = [
  {
    id: 'scx-2026',
    title: 'SCX manufacturer catalogue 2026, printed pp. 6–7 and 49–61',
    url: 'https://www.gaugemasterretail.com/media/downloads/SCX_Catalogue_2026.pdf',
    note: 'Manufacturer publication hosted by distributor; product photographs visually inspected. Box dimensions and STD carton quantities are not piece dimensions or retail contents.',
  },
  {
    id: 'scx-2024',
    title: 'SCX manufacturer catalogue 2024, printed pp. 49–56',
    url: 'https://www.slotcar-union.com/img/cms/gallery/catalogues/SCX%20Catalog%202024.pdf',
    note: 'Confirms standard R2 curve angle of 45 degrees.',
  },
  {
    id: 'scx-2021',
    title: 'SCX manufacturer catalogue 2021, pp. 40–46',
    url: 'https://www.gaugemasterretail.com/media/downloads/SCXCatalogue2021_11_15.pdf',
    note: 'Also inspected the user-provided 63-page SCX Catalog 2021.pdf. Page 44 calls U10323X200 90 mm; page 41 lists U10327X200 as 4+4.',
  },
  {
    id: 'community-thread',
    title: 'SCX Universal track pieces length — community measurements',
    url: 'https://www.slotcarillustrated.com/forum/scale-racing/digital/97585-scx-universal-track-pieces-length',
    note: 'User supplied the measurement excerpt on 29 October 2026; direct access blocked by site verification. Approximate dimensions and legacy codes are preserved as community reports, not manufacturer specifications.',
  },
  {
    id: 'style',
    title: 'SlotForge Timing visual style',
    url: 'https://github.com/theDutchmanJames/SlotForgeTiming/blob/main/renderer/styles.css',
  },
];
for (const [id, L, n, q] of [
  ['U10297X200', 360, 2, 2],
  ['U10298X200', 180, 2, 2],
  ['U10323X200', 80, 2, 2],
  ['U10399X200', 360, 1, 4],
] as [string, number, number, number][])
  add(
    id,
    `${n === 1 ? 'Single-lane s' : 'S'}traight · ${L} mm${L === 80 ? ' catalogue label' : ''}`,
    'Straights',
    road(sp(L, n)),
    {
      qty: q,
      dimensions: {
        lengthMm: L,
        laneCount: n,
        status: L === 80 ? 'conflicting-catalogue-labels' : 'published-partial',
      },
      sources: L === 80 ? ['scx-2026', 'scx-2021', 'community-thread'] : ['scx-2026'],
      notes: [
        L === 80
          ? '2026 says 80 mm; 2021 says 90 mm for this same SKU. The community thread distinguishes closing 80 mm from quarter 90 mm, but does not resolve the modern SKU. Do not use for fit or length totals.'
          : 'Published length is retained independently of unverified road width and slot spacing.',
      ],
      extra:
        L === 80
          ? {
              conflicts: [
                {
                  field: 'lengthMm',
                  values: [
                    { sourceId: 'scx-2026', value: 80 },
                    { sourceId: 'scx-2021', value: 90 },
                  ],
                  resolution: null,
                },
              ],
            }
          : {},
    }
  );
for (const [id, r, a, q] of [
  ['U10301X200', 1, 45, 2],
  ['U10296X200', 2, 45, 2],
  ['U10322X200', 3, 22.5, 2],
  ['U10401X100', 4, 22.5, 8],
] as [string, number, number, number][])
  add(id, `R${r} curve · ${a}°`, 'Curves', road(cp(r, a)), {
    qty: q,
    dimensions: {
      radiusFamily: r,
      angleDeg: a,
      status: r === 2 ? 'manufacturer-published-angle' : 'community-reported-angle',
      innerRadiusMm: null,
      outerRadiusMm: null,
    },
    sources: r === 2 ? ['scx-2026', 'scx-2024', 'community-thread'] : ['scx-2026', 'community-thread'],
    notes: [
      `R${r} identity and retail quantity from current catalogue. ${a}° angle ${r === 2 ? 'confirmed by the 2024 manufacturer catalogue' : 'inferred from community-reported pieces per semicircle'}. Drawn radius and width are illustrative; nesting is not verified.`,
    ],
  });
add('U10400X200', 'Single-lane outer half of inner curve', 'Curves', road(cp(1, 45, 1)), {
  qty: 4,
  dimensions: { laneCount: 1 },
  notes: [
    'Single-lane curve identity follows catalogue. Angle, slot radius and relationship to the current R1 mould remain unverified.',
  ],
});
function crossed(digital = false) {
  const p = sp(),
    g = G.derive(p);
  let body = surface(g.outlineSvgPath) + loops(g);
  if (digital) body += g.lanePaths.map(l => rail(l.d)).join('');
  body += rail('M 0 42.5 C 130 42.5 230 127.5 360 127.5') + rail('M 0 127.5 C 130 127.5 230 42.5 360 42.5');
  if (digital) body += P('M 92 42.5 l 24 0 M 244 127.5 l 24 0', 'none', '#2e3541', 4);
  return { body, bounds: g.boundsMm };
}
add('U10475X200', 'Universal passive crossover', 'Special track', crossed(), {
  qty: 2,
  notes: [
    'Fixed crossed slots. This is distinct from the Advance switch, which also has straight-through routes. Curve transitions are illustrative.',
  ],
});
let adapter = road(sp(180));
adapter.body = surface('M 0 0 L 180 8 V 162 L 0 170 Z') + rail('M 0 42.5 L 180 46') + rail('M 0 127.5 L 180 124');
for (const y of [42.5, 127.5])
  adapter.body +=
    P(`M 0 ${y - 4} L -14 ${y - 5} Q -22 ${y} -14 ${y + 5} L 0 ${y + 4}`, 'none', '#a9b0b4', 2) +
    P(`M 180 ${y} h 10`, 'none', '#24282c', 8) +
    `<circle cx="195" cy="${y}" r="7" fill="#32363b" stroke="#848c94"/>`;
add('U10364X200', 'Universal to legacy-black adapter', 'Special track', adapter, {
  qty: 2,
  systems: ['scx-classic-original-analogue'],
  extra: { endpointSystems: ['scx-universal-grey', 'scx-legacy-black'] },
  notes: [
    'Grey Universal to older black SCX track. The manufacturer explicitly excludes legacy black track from Advance compatibility. The tapered drawing does not establish exact endpoint spacing.',
  ],
});
function finish(body: string, x = 165) {
  for (let row = 0; row < 2; row++)
    for (let y = 0; y < W; y += 10) body += rect(x + row * 10, y, 10, 10, (y / 10 + row) % 2 ? '#eaeae5' : '#202b36');
  return body;
}
let terminal = road();
terminal.body =
  finish(terminal.body) +
  P('M 90 22 h 28 v 41 h -28 M 230 107 h 28 v 41 h -28', 'none', '#e6e8e4', 2) +
  rect(130, 170, 90, 42, '#cb3039', '#ec777b', 4);
for (const x of [147, 184]) terminal.body += rect(x, 197, 12, 6, '#18232c');
terminal.bounds = [0, 0, 360, 212];
add('U10360X400', 'Original terminal track', 'Power and timing', terminal, {
  qty: 1,
  systems: ['scx-classic-original-analogue'],
  mirror: fixed,
  notes: [
    'Grid markings, finish line and red side power pod follow catalogue appearance. Full housing footprint and road length remain unresolved.',
  ],
});
function shoulder(r: number | null = null, a = 45, striped = true): Artwork {
  const p: SF.PieceParameters =
      r === null
        ? { type: 'straight-border', lengthMm: 180, widthMm: 48, side: 'outer' }
        : { type: 'curve-border', innerRadiusMm: 55 + r * W, widthMm: 48, angleDeg: a, side: 'outer' },
    g = G.derive(p);
  let body = P(g.outlineSvgPath, r !== null && r <= 2 ? '#a93b45' : '#929ba3', '#c0c5c7', 0.8),
    kerb = r === null ? 'M 0 9 H 180' : arc(p.innerRadiusMm! + 9, a),
    wall = r === null ? 'M 0 45 H 180' : arc(p.innerRadiusMm! + 45, a);
  if (striped) body += P(kerb, 'none', '#ededdf', 15) + P(kerb, 'none', '#d73940', 15, 'stroke-dasharray="14 14"');
  body += P(wall, 'none', '#5a636e', 7) + P(wall, 'none', '#c4c8c9', 4);
  return { body, bounds: g.boundsMm };
}
for (const [id, r, a, q] of [
  ['U10327X200', 1, 45, null],
  ['U10326X200', 2, 45, 4],
  ['U10473X200', 3, 22.5, 4],
  ['U10474X200', 4, 22.5, null],
] as [string, number, number, number | null][])
  add(id, `R${r} border with barrier${r === 4 ? ' · provisional' : ''}`, 'Borders', shoulder(r, a), {
    sources: r <= 2 ? ['scx-2026', 'scx-2021'] : ['scx-2026'],
    qty: q,
    kind: 'border-barrier-assembly',
    accessoryCount: null,
    provisional: r === 4,
    notes: [
      r === 4
        ? 'Catalogue has a coming-soon placeholder, so this is a provisional R3-family illustration, not confirmed R4 appearance.'
        : r <= 2
          ? 'Red shoulder, red/white trackside kerb and grey wall follow the clear 2021 catalogue photograph for this same SKU.'
          : 'Grey shoulder, striped trackside kerb and grey wall follow the current catalogue photograph.',
      'Radius-family name refers to the road; border width, angle and mounting position are unverified.',
      ...(q === null
        ? [
            r === 1
              ? '2021 lists 4+4; 2026 prints +4. Component allocation remains unresolved.'
              : 'Catalogue lists 4+4; component allocation remains unresolved.',
          ]
        : []),
    ],
    extra: {
      attachment: { radiusFamily: r, side: 'outer-illustrated-not-verified', status: 'unverified' },
      ...(r === 4 ? { releaseEvidence: '2026 catalogue placeholder; no current stock claim' } : {}),
    },
  });
add('U10488X200', '180 mm straight border with barrier', 'Borders', shoulder(), {
  qty: 4,
  kind: 'border-barrier-assembly',
  accessoryCount: null,
  dimensions: { lengthMm: 180 },
  notes: [
    'Grey shoulder, red/white kerb and grey solid wall. Published length is 180 mm; width, wall thickness and mounts are unresolved.',
  ],
});
for (const hand of ['in', 'out']) {
  let body =
    P('M 0 0 H 180 V 48 H 95 Z', '#a93b45', '#c0c5c7', 0.8) +
    P('M 95 7 H 180', 'none', '#eae9df', 13) +
    P('M 95 7 H 180', 'none', '#d6383d', 13, 'stroke-dasharray="14 14"') +
    P('M 95 46 H 180', 'none', '#c4c8c9', 5);
  if (hand === 'out') body = `<g transform="translate(180 0) scale(-1 1)">${body}</g>`;
  add(
    'U10325X200-' + hand,
    `Tapering border · lead-${hand}`,
    'Borders',
    { body, bounds: [0, 0, 180, 51] },
    {
      sku: 'U10325X200',
      sources: ['scx-2026', 'scx-2021'],
      product: false,
      kind: 'border-barrier-assembly',
      accessoryCount: null,
      mirror: { mode: 'counterpart', pieceId: 'scx:U10325X200-' + (hand === 'in' ? 'out' : 'in') },
      notes: [
        'Angular red taper and short grey wall follow the clearer 2021 product photograph. Two orientations are shown; catalogue 2+2 allocation and installed dimensions remain unresolved.',
      ],
    }
  );
}
product(
  'U10325X200',
  'Tapering border and barrier set',
  [component('U10325X200-in', null), component('U10325X200-out', null)],
  ['Published 2+2 retained as a description; do not interpret master carton quantity as retail contents.']
);
add(
  'U10324X200',
  'Red straight barrier · 180 mm',
  'Barriers',
  {
    body:
      rect(0, 0, 180, 24, '#d52c35', '#f16a6b', 2) +
      P('M 3 6 H 177 M 3 16 H 177', 'none', '#ed5056', 1.5) +
      [15, 85, 155].map(x => rect(x, 24, 5, 12, '#c12b33')).join(''),
    bounds: [0, 0, 180, 36],
  },
  {
    qty: 8,
    dimensions: { lengthMm: 180 },
    representation: 'side-elevation-identification',
    notes: ['Side elevation shows moulded ribs and mounting clips. Height and installed footprint are unverified.'],
  }
);
add(
  'U10299X200',
  'Red standard-curve barrier',
  'Barriers',
  {
    body: P(arc(395, 45), 'none', '#b31d29', 10) + P(arc(395, 45), 'none', '#e3353e', 6),
    bounds: G.derive({ type: 'curve-border', innerRadiusMm: 390, widthMm: 10, angleDeg: 45, side: 'outer' }).boundsMm,
  },
  {
    qty: 8,
    dimensions: { angleDeg: 45, radiusFamily: 2 },
    sources: ['scx-2026', 'scx-2021'],
    notes: ['Curved red barrier for standard 45-degree track. Mounting radius and thickness remain unresolved.'],
  }
);
add(
  'U10591X100',
  'Flexible barrier · 3 m roll',
  'Barriers',
  {
    body:
      P('M 0 40 C 80 -10 150 90 230 40 S 360 -10 400 40', 'none', '#b8212c', 26) +
      P('M 0 34 C 80 -16 150 84 230 34 S 360 -16 400 34', 'none', '#ee4148', 3) +
      txt(50, 43, 'SCX', 17) +
      txt(240, 32, 'SCX', 17),
    bounds: [0, -7, 400, 95],
  },
  {
    qty: 1,
    dimensions: { unrolledLengthMm: 3000 },
    notes: [
      'Shortened ribbon symbol; the published 3 m is unrolled material length, not installed road length or a fixed footprint.',
    ],
  }
);
add(
  'U10295X200',
  'Bridge elevation support',
  'Supports',
  {
    body:
      P('M 0 70 L 32 10 H 160 L 192 70 H 171 L 149 30 H 43 L 21 70 Z', '#d72f39', '#f07176', 2) +
      P('M 25 62 H 166', 'none', '#ec4b53', 5),
    bounds: [0, 10, 192, 60],
  },
  {
    qty: 6,
    representation: 'front-elevation-identification',
    notes: ['Red bridge support frame; six per retail package. No road included; span and height unresolved.'],
  }
);
function chicane(out = false) {
  const outline = 'M 0 0 H 50 Q 120 0 180 35 H 360 V 135 H 180 Q 120 170 50 170 H 0 Z';
  let body =
    surface(outline) +
    rail('M 0 42.5 C 120 42.5 140 68 210 68 H 360') +
    rail('M 0 127.5 C 120 127.5 140 102 210 102 H 360');
  if (out) body = `<g transform="translate(360 0) scale(-1 1)">${body}</g>`;
  return { body, bounds: [0, 0, 360, 170] };
}
for (const hand of ['in', 'out'])
  add(
    'U10434X200-' + hand,
    `Grand Chicane · ${hand === 'in' ? 'entry' : 'exit'}`,
    'Special track',
    chicane(hand === 'out'),
    {
      sku: 'U10434X200',
      product: false,
      mirror: { mode: 'counterpart', pieceId: 'scx:U10434X200-' + (hand === 'in' ? 'out' : 'in') },
      notes: [
        'Narrowing slot pair and sculpted edges follow box photography. Entry/exit drawings represent the pictured two-part set; lengths and narrowed spacing remain unresolved.',
      ],
    }
  );
product(
  'U10434X200',
  'Grand Chicane',
  [component('U10434X200-in', 1), component('U10434X200-out', 1)],
  ['Two sections shown on the 2026 product box.']
);
let sliding = road(cp(1, 180));
sliding.body =
  surface(G.derive(cp(1, 180)).outlineSvgPath) +
  rail(arc(128, 180)) +
  rail(arc(153, 180)) +
  P(arc(219, 180), 'none', '#d2323a', 6) +
  P(arc(63, 180), 'none', '#a4abb0', 8);
add('U10398X100', 'Sliding chicane curve set', 'Special track', sliding, {
  kind: 'assembly',
  qty: 1,
  trackCount: null,
  accessoryCount: null,
  notes: [
    'Illustrative U-shaped slippery chicane assembly with narrowed slots and red barriers. Complete inventory, slot transitions and footprint remain unresolved.',
  ],
});
let bank = road(cp(2, 180));
bank.body +=
  P(arc(390, 180), 'none', '#a6afb4', 18) +
  P(arc(381, 180), 'none', '#ebebe2', 9) +
  P(arc(381, 180), 'none', '#d43c42', 9, 'stroke-dasharray="20 20"');
for (const a of [35, 90, 145]) {
  const [x, y] = pt(395, a);
  bank.body += P(`M ${x} ${y} l 17 12 l -17 20 l -10 -25 Z`, '#adb6ba', '#d7dcdd');
}
bank.bounds = [0, -415, 430, 840];
add('U10537X100', 'Banked curve set', 'Special track', bank, {
  kind: 'assembly',
  qty: 1,
  trackCount: null,
  accessoryCount: null,
  representation: 'schematic-top-view-with-supports',
  notes: [
    'Banking, grey walls and supports identified from catalogue image. Illustration does not define banking angle, projected footprint, height profile or lane lengths.',
  ],
});
let bridge = road(sp(600));
bridge.body =
  rect(130, -35, 50, 240, '#c22a35', '#ee6b70') + rect(420, -35, 50, 240, '#c22a35', '#ee6b70') + bridge.body;
for (const y of [4, 166])
  bridge.body +=
    P(`M 0 ${y} H 600`, 'none', '#c4cacb', 8) +
    P(`M 0 ${y + (y === 4 ? 9 : -9)} H 600`, 'none', '#eeeeE4', 9) +
    P(`M 0 ${y + (y === 4 ? 9 : -9)} H 600`, 'none', '#d43c42', 9, 'stroke-dasharray="20 20"');
for (const x of [180, 300, 420]) bridge.body += P(`M ${x} 0 V 170`, 'none', '#89939d', 0.7);
bridge.bounds = [0, -35, 600, 240];
for (const part of ['rise', 'crest'])
  add('U10538X100-' + part, 'Bridge section · ' + part, 'Special track', bridge, {
    sku: 'U10538X100',
    product: false,
    notes: [
      'The box shows four track sections, two of each kind, with two supports and barriers. Section length and height are not published.',
    ],
  });
product('U10538X100', 'Complete bridge set', [component('U10538X100-rise', 2), component('U10538X100-crest', 2)]);
add('E10288X200', 'Advance double lane changer', 'Advance track', crossed(true), {
  qty: null,
  systems: ['scx-advance'],
  mirror: fixed,
  notes: [
    'Crossed switching branches alongside straight-through routes. Retail count, switch positions and lane geometry remain unresolved.',
  ],
});
for (const hand of ['left', 'right']) {
  let body =
    surface('M 0 0 H 360 V 170 H 290 Q 160 170 100 130 Q 40 95 0 85 Z') +
    rail('M 0 42.5 C 130 42.5 200 127.5 360 127.5') +
    rail('M 0 42.5 H 360');
  if (hand === 'right') body = `<g transform="translate(360 170) rotate(180)">${body}</g>`;
  add(
    'E10403X200-' + hand,
    `Advance turnout · ${hand}`,
    'Advance track',
    { body, bounds: [0, 0, 360, 170] },
    {
      sku: 'E10403X200',
      product: false,
      systems: ['scx-advance'],
      mirror: {
        mode: 'forbidden',
        reason:
          'Published left/right kit members are distinct; their exact direction and ports must be documented before mirroring.',
        relatedPieceId: 'scx:E10403X200-' + (hand === 'left' ? 'right' : 'left'),
      },
      notes: [
        'Schematic of one member of the published left/right turnout pair. Exact branching mechanism, port assignment and occupied outline remain unresolved.',
      ],
    }
  );
}
product(
  'E10403X200',
  'Advance left and right turnout tracks',
  [component('E10403X200-left', null), component('E10403X200-right', null)],
  ['Catalogue identifies both hands; exact quantity allocation awaits explicit inventory.']
);
let pit = road();
for (const y of [42.5, 127.5]) {
  for (let x = 20; x < 125; x += 18) pit.body += P(`M ${x} ${y - 18} l 10 18 l -10 18`, 'none', '#e4b53f', 4);
  pit.body += txt(285, y + 5, 'BOX', 18, '#e4b53f');
}
pit.body += rect(230, 170, 70, 25, '#c7343d', '#ec7479', 3);
pit.bounds = [0, 0, 360, 195];
add('E10291X200', 'Advance pit-lane track set', 'Advance track', pit, {
  qty: 1,
  kind: 'assembly',
  trackCount: null,
  accessoryCount: null,
  systems: ['scx-advance'],
  mirror: fixed,
  notes: [
    'Yellow BOX lettering and chevrons identify pit sections. Drawing represents the kit, not its full layout or an asserted inventory.',
  ],
});
let bluetooth = road();
bluetooth.body =
  finish(bluetooth.body) + rect(130, 170, 95, 62, '#7d7c87', '#c3c5c9', 5) + rect(140, 180, 75, 10, '#9b98a4');
bluetooth.bounds = [0, 0, 360, 232];
add('E10292X200', 'Advance Bluetooth connection track', 'Power and timing', bluetooth, {
  qty: 1,
  systems: ['scx-advance'],
  mirror: fixed,
  notes: ['Checkered line and grey side electronics housing. Housing and sensor footprint remain unverified.'],
});
let ac = chicane();
ac.body += P('M 0 10 H 100 M 200 150 H 360', 'none', '#c3c7c9', 8);
for (let x = 120; x < 270; x += 23)
  ac.body += `<circle cx="${x}" cy="23" r="10" fill="#e5e5de" stroke="#bd2930" stroke-width="5"/>`;
ac.bounds = [0, 0, 360, 170];
add('E10478X100', 'Advance chicane set', 'Advance track', ac, {
  qty: 1,
  kind: 'assembly',
  trackCount: null,
  accessoryCount: null,
  systems: ['scx-advance'],
  mirror: fixed,
  notes: [
    'Barrel obstacles and grey walls follow product artwork. This is a kit identification image; component inventory and exact slot routes are unresolved.',
  ],
});
let light =
  rect(10, 100, 65, 15, '#7f8990') +
  rect(285, 100, 65, 15, '#7f8990') +
  P('M 35 100 V 5 H 325 V 100', 'none', '#87929a', 22) +
  rect(50, -2, 260, 23, '#a9323b', '#d16a70', 4);
for (let x = 130; x < 240; x += 22) light += `<circle cx="${x}" cy="11" r="6" fill="#ff514d"/>`;
add(
  'U10590X100',
  'Starlight gantry',
  'Trackside devices',
  { body: light, bounds: [10, -8, 340, 123] },
  {
    qty: 1,
    representation: 'front-elevation-identification',
    mirror: fixed,
    notes: [
      'Grey/red arch and red start lights from catalogue. Front elevation is not an installed footprint; road is not included in this drawing.',
    ],
  }
);
let counter =
  rect(25, 120, 130, 20, '#929da3', '#c3cbd0', 4) +
  P('M 80 120 L 65 50 M 110 120 L 115 50', 'none', '#6d7980', 10) +
  rect(0, 0, 180, 60, '#959da3', '#d6d9d8', 2) +
  rect(8, 0, 164, 6, '#b22b36');
for (const x of [15, 110])
  counter +=
    rect(x, 28, 55, 20, '#1c252d', undefined, 2) +
    txt(x + 6, 44, '000', 16, '#f55c58') +
    txt(x + 18, 22, x === 15 ? '1' : '2', 18, '#b92e37');
add(
  'A10593X100',
  'Electronic lap counter',
  'Trackside devices',
  { body: counter, bounds: [0, 0, 180, 140] },
  {
    qty: 1,
    kind: 'device',
    trackCount: null,
    accessoryCount: null,
    systems: ['scx-classic-original-analogue'],
    representation: 'front-elevation-identification',
    mirror: fixed,
    notes: [
      '2026 catalogue Q3 announcement. Side scoreboard shown in elevation; supplied road/sensor inventory and mounted footprint are unresolved.',
    ],
  }
);
const pack = {
  format: 'slotforge.track-pack',
  formatVersion: '0.1-draft',
  id: 'slotforge.scx',
  version: '0.1.0-design',
  title: 'SCX Universal / Classic / Advance',
  manufacturer: 'SCX',
  date: '2026-10-29',
  units: 'mm',
  status: 'first-design-pack-geometry-pending',
  runtime: { containsExecutableCode: false, importerImplemented: false },
  scope: {
    basis:
      'Modern grey 1:32 Universal track shared by Classic/Original analogue and Advance, plus selected track-mounted devices, borders and elevation hardware from the 2026 catalogue.',
    availability:
      'Catalogue coverage, including announced products; no claim of current stock or final release appearance.',
    excluded: [
      'Compact 1:43',
      'Full legacy black-track catalogue',
      'Earlier Digital/WOS electronics and electrical compatibility',
      'Complete racing sets, conversion bundles, cars, controllers, transformers and spare car parts',
      'Rally workshop tent and other decorative scenery',
      'Historical 90 mm quarter-straight SKU mapping pending verification',
    ],
  },
  defaults: {
    trackWidthMm: null as null,
    laneSpacingMm: null as null,
    slotOffsetsMm: null as null,
    status: 'unverified',
    note: 'SCX publishes no road width or slot spacing. The pieces use 160 and 80 mm, measured from the 2026 catalogue photo of the 360 mm straight; the lengths and sizes of the catalogue sets agree.',
  },
  sources,
  pieces,
  products,
  visualStyle: {
    road: 'Blue-grey fine texture, paired silver rails, open-loop end connectors; no centreline on ordinary track',
    borders:
      'Red R1/R2 shoulders and angular tapers from 2021 close-ups; grey straight/R3 shoulders, grey walls and red/white trackside kerbs',
    hardware: 'Red standalone barriers and elevation frames; grey/red timing devices',
  },
  communityMeasurements: {
    sourceId: 'community-thread',
    status: 'user-supplied-excerpt-unverified-legacy-mapping',
    straightLengthsMm: { standard: 360, half: 180, quarter: 90, closing: 80 },
    reportedSemicircleDiametersInches: { R1: 17, R2: 30.75, R3: 42.5, R4: 54, banked: 36 },
    derivedSemicircleDiametersMm: { R1: 431.8, R2: 781.05, R3: 1079.5, R4: 1371.6, banked: 914.4 },
    piecesPerSemicircle: { R1: 4, R2: 4, R3: 8, R4: 8, banked: 4 },
    legacyReferences: {
      R1: 'B02011X200',
      R3: 'B02026X200',
      R4: 'B10017X200',
      innerCurveBorders: 'B02029X200',
      R3Borders: 'B02030X200',
    },
    note: 'Diameter reference edge is not specified. Adjacent half-diameter increments are 174.625, 149.225 and 146.05 mm, so these approximations do not establish one consistent nesting width. Reported inside/outside lengths are not labelled radii. Do not derive slot spacing from these values.',
  },
  sourceIssues: [
    {
      field: 'Physical geometry',
      detail:
        'Road width, slot spacing, radii, connector moulds and border footprints remain unresolved. All SVGs are identification illustrations; no snapping or lane-length geometry is enabled.',
    },
    {
      field: '80 mm versus 90 mm',
      detail:
        '2026 labels U10323X200 80 mm, while the user-provided 2021 catalogue labels it 90 mm. Community notes identify closing 80 mm and quarter 90 mm as distinct, without resolving this modern SKU.',
    },
    {
      field: 'Community measurements',
      detail:
        'The user-provided forum excerpt helps establish curve angles and historical references. Approximate diameters are retained with their provenance, not converted into a supposedly exact nesting grid.',
    },
    {
      field: 'Border quantities',
      detail:
        '2+2, 4+4 and the R1 +4 label do not establish allocation between shoulders, walls or end pieces. Unresolved counts stay null. STD units are carton quantities.',
    },
    {
      field: 'R4 border appearance',
      detail:
        'U10474X200 has a coming-soon placeholder in the 2026 catalogue. Its family-based illustration is provisional.',
    },
    {
      field: 'System identity',
      detail:
        'Modern Universal grey track is shared by analogue and Advance. The legacy-black adapter is analogue only. Hornby Scalextric and SCX remain separate systems.',
    },
  ],
  precisionPolicy: {
    illustrationsAreNotGeometry: true,
    exactFitAllowed: false,
    unknownLength: null as null,
    unknownCount: null as null,
    nominalLengthsMustBeLabelled: true,
  },
  outstanding: [
    'Published modern width and slot spacing',
    'Verified curve radii and nesting grid',
    'Resolve short-straight catalogue conflict and legacy SKU mapping',
    'Border dimensions, hands and component allocations',
    'Digital route definitions, housing envelopes and kit inventories',
    'Final R4 border appearance',
  ],
};
publish({
  root,
  pack,
  art,
  defs,
  introduction: [
    'Modern SCX has blue-grey road, silver rails and open-loop connectors. This pack includes the shared Universal pieces, analogue power track, Advance devices, borders and elevation hardware.',
    'Published straight lengths and supported curve angles are recorded. The 160 mm width and 80 mm slot spacing are measured from the catalogue photo of the 360 mm straight. The R2 radius fits the sizes and lengths of the catalogue sets; R1, R3 and R4 follow from it, one road width apart.',
    'The community measurements you supplied are preserved separately. They distinguish 80 mm closing and 90 mm quarter straights, but the conflicting current SKU labels remain unresolved. R4 border appearance is provisional.',
  ],
  featured: [
    ['scx:U10297X200', 'Blue-grey Universal straights', 'Published lengths · unverified cross-section'],
    ['scx:U10322X200', 'R1–R4 curve families', 'Angles recorded · radii unresolved'],
    ['scx:U10488X200', 'Borders with solid barriers', 'Grey shoulders · red/white kerbs'],
    ['scx:U10475X200', 'Passive crossing', 'Fixed slots exchange lanes'],
    ['scx:E10288X200', 'Advance lane changing', 'Straight routes plus switching branches'],
    ['scx:E10291X200', 'Advance pit-lane set', 'Yellow BOX markings and chevrons'],
    ['scx:E10292X200', 'Bluetooth connection track', 'Finish line · side electronics'],
    ['scx:U10537X100', 'Banking and bridge sets', 'Assembly illustrations · height unresolved'],
    ['scx:U10590X100', 'Trackside timing devices', 'Elevation views · footprint unresolved'],
  ],
});
fs.writeFileSync(
  path.join(root, 'README.txt'),
  `SCX Universal / Classic / Advance — design draft 0.1.0\n\n${pieces.length} original SVG illustrations and ${products.length} product definitions.\nOpen index.html. All geometry is pending: 0 snapping/fit/length models.\nPublished lengths and curve angles are retained as partial evidence.\nDo not measure the SVGs; their coordinates are arbitrary drawing units.\n\n2026 manufacturer catalogue: modern grey 1:32 roads, borders and Advance.\n2021 PDF supplied by user confirms a 90 mm label for U10323X200, versus\n80 mm in 2026. Community excerpt distinguishes closing and quarter straights,\nbut exact SKU mapping is unresolved. Preserve both reports.\nCommunity approximate diameters do not establish a consistent nesting grid.\n\nThe legacy black-track adapter is analogue only. This is not Hornby Scalextric.\nR4 border artwork is provisional: manufacturer catalogue has no product photo.\nUnknown inventories stay null. Carton units are never retail part counts.\n\nRebuild: node track-packs/tools/build-scx.cts\nValidate: node track-packs/tools/validate-scx.cts\nDesign research only; no app or plugin importer has been built.\n`
);

require('./navigation.cts')(root);
