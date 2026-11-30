import type { Artwork, PackPiece, PieceOptions, Product, ProductComponent, Source } from './pack-types.d.ts';
// Design/research authoring only. No editor or plugin runtime.
const fs = require('node:fs'),
  path = require('node:path'),
  G: typeof import('./geometry.ts') = require('./geometry.ts'),
  publish = require('./design-gallery.cts');
const root = path.resolve(__dirname, '../ninco'),
  pieces: PackPiece[] = [],
  products: Product[] = [],
  art = new Map<string, Artwork>();
fs.mkdirSync(path.join(root, 'assets'), { recursive: true });
const W = 180,
  S = 90,
  B = 50,
  R = 61.37,
  P = G.path,
  E = G.attrs,
  pt = (r: number, a: number) => G.pt(r, (a * Math.PI) / 180),
  arc = (r: number, a: number) => `M 0 ${-r} A ${r} ${r} 0 0 1 ${pt(r, a)}`;
const sources: Source[] = [
  {
    id: 'ninco-2012',
    title: 'Ninco manufacturer catalogue 2012, pages 6–7',
    url: 'https://www.slotcar-union.com/img/cms/gallery/catalogues/Anciens/NINCO%20Catalog%202012.pdf',
    pages: [6, 7],
    note: 'Manufacturer publication hosted by retailer. Visually inspected; contains precise outer radii, road dimensions and N-Digital pictures.',
  },
  {
    id: 'ninco-2015',
    title: 'Ninco manufacturer catalogue 2015, pages 10–11 and 14–15',
    url: 'https://www.slotcar-union.com/img/cms/gallery/catalogues/Anciens/NINCO%20Catalog%202015.pdf',
    pages: [10, 11, 14, 15],
    note: 'Manufacturer publication hosted by retailer. Visually inspected for identities, quantities, road markings and accessories.',
  },
  {
    id: 'width-comparison',
    title: 'ScaleAuto manufacturer comparison drawing — Ninco width and lane spacing',
    url: 'https://scaleauto-slot.com/wp-content/uploads/2026/01/Cata%CC%80leg-SC-25-comparativa-pistes-1.jpg',
    note: 'Secondary-to-Ninco dimensional evidence: another manufacturer explicitly labels Ninco as 180 mm wide / 90 mm spacing. Its rounded radii are not substituted for Ninco’s precise catalogue values.',
  },
  {
    id: 'style',
    title: 'SlotForge Timing style reference',
    url: 'https://github.com/theDutchmanJames/SlotForgeTiming/blob/main/renderer/styles.css',
  },
];
const rect = (x: number, y: number, w: number, h: number, fill: string, stroke = 'none', rx = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" rx="${rx}"/>`;
const text = (x: number, y: number, s: string, size = 14, c = '#e8e6e1') =>
  `<text x="${x}" y="${y}" font-family="Segoe UI,sans-serif" font-size="${size}" fill="${c}">${E(s)}</text>`;
const defs =
  '<defs><pattern id="ninco-grain" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#202123"/><path d="M 1 2 l 1.5 -1 M 5 3 l 1 2 M 1 7 l 2 -1 M 6 7 l 1 -.8" stroke="#505254" stroke-width=".65"/><circle cx="3.5" cy="3.5" r=".6" fill="#101113"/></pattern></defs>';
const surface = (d: string) => P(d, 'url(#ninco-grain)', '#74777a', 0.7),
  rail = (d: string) => P(d, 'none', '#7b7f82', 9.5) + P(d, 'none', '#e2e3df', 7) + P(d, 'none', '#0b0d0e', 2.5);
function tabs(g: SF.PieceGeometry, width: number) {
  let s = '';
  for (const c of g.connectors)
    s += `<g transform="translate(${c.position}) rotate(${c.outwardAngleDeg})">${[-width / 2 + 14, width / 2 - 14].map(y => rect(0, y - 7, 23, 14, '#202326', '#65696c', 2) + rect(8, y - 4, 8, 8, '#07090b', undefined, 1)).join('')}</g>`;
  return s;
}
function road(p: SF.PieceParameters, grid = false): Artwork {
  const g = G.derive(p);
  let body = surface(g.outlineSvgPath) + tabs(g, p.widthMm);
  if (grid) {
    for (const [x, y] of [
      [35, 45],
      [110, 135],
    ])
      body += P(`M ${x} ${y - 24} h 48 v 48 h -48`, 'none', '#eeeee5', 2);
    body += P(`M 0 90 H ${p.lengthMm}`, 'none', '#eeeee5', 2, 'stroke-dasharray="24 17"');
  }
  for (const l of g.lanePaths) body += rail(l.d);
  return { body, bounds: g.boundsMm };
}
const straight = (L = 400) => road({ type: 'straight', lengthMm: L, widthMm: W, laneCount: 2, laneSpacingMm: S });
function border(p: SF.PieceParameters): Artwork {
  const g = G.derive(p);
  let body = P(g.outlineSvgPath, '#e8e8df', '#8d8e88', 0.7),
    d;
  if (p.type === 'straight-border') d = `M 0 25 H ${p.lengthMm}`;
  else d = arc(p.innerRadiusMm! + 25, p.angleDeg!);
  body += P(d, 'none', '#df343a', 48, 'stroke-dasharray="11 12"');
  return { body, bounds: g.boundsMm };
}
function product(sku: string, name: string, contents: ProductComponent[], notes: string[] = []) {
  products.push({ sku, name, contents, sourceIds: ['ninco-2012', 'ninco-2015'], notes });
}
const component = (id: string, n: number | null): ProductComponent => ({ pieceId: 'ninco:' + id, quantity: n });
function add(id: string, name: string, category: string, v: Artwork, o: PieceOptions = {}) {
  const isRoad = o.road ?? !['Straight borders', 'Curve borders', 'End borders', 'Accessories'].includes(category),
    params = o.params,
    geometry = params
      ? { template: params.type, parameters: params, derived: G.derive(params), status: 'nominal-source-based' }
      : null;
  const p = {
    id: 'ninco:' + id,
    revision: 1,
    name,
    manufacturerSku: o.sku || id,
    category,
    kind: o.kind || 'piece',
    systems: o.systems || ['ninco-classic-1-32'],
    asset: `assets/${id}.svg`,
    physicalTrackPieces: o.trackCount !== undefined ? o.trackCount : isRoad ? 1 : 0,
    physicalAccessoryPieces: o.accessoryCount !== undefined ? o.accessoryCount : isRoad ? 0 : 1,
    geometry,
    preview: {
      status: geometry ? 'nominal-source-based' : 'illustrative-only',
      representation: o.representation || 'top-view',
      bounds: v.bounds,
      units: geometry ? 'mm' : 'illustrative-coordinate-units',
      connectorArtwork: 'Illustrative broad black tabs; excluded from usable road length.',
    },
    capabilities: {
      preview: true,
      nominalSnap: !!geometry && isRoad,
      nominalLaneLength: !!geometry && isRoad,
      nominalBorderFit: false,
      exactFit: false,
    },
    mirror: o.mirror || {
      mode: isRoad ? 'reorient-same-piece' : 'reorient-accessory',
      note: 'Preserve lane identities and endpoints during reorientation.',
    },
    evidence: {
      sources: o.sources || ['ninco-2012', 'ninco-2015', ...(geometry ? ['width-comparison'] : [])],
      identity: 'published',
      geometry: geometry ? 'published-lengths-radii-nominal-offsets' : 'unresolved',
      missing: geometry
        ? ['Independent Ninco confirmation of slot offsets and surface widths', 'Connector outlines and tolerances']
        : ['Full occupied outline and mounting coordinates', ...(isRoad ? ['Exact slot paths and connectivity'] : [])],
    },
    publishedDimensions: o.dimensions || {},
    notes: o.notes || [],
    ...o.extra,
  };
  pieces.push(p);
  art.set(p.id, v);
  const [x, y, w, h] = v.bounds;
  fs.writeFileSync(
    path.join(root, p.asset),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x - 25} ${y - 25} ${w + 50} ${h + 50}" role="img"><title>${E(name)}</title><desc>${E(geometry ? 'Nominal source-based geometry; inferred offsets and illustrative connectors.' : 'Identification illustration only. Do not derive physical measurements from the SVG.')}</desc>${defs}${v.body}</svg>`
  );
  if (o.product !== false) product(o.sku || id, name, [component(id, o.qty ?? null)], o.productNotes || []);
  return p;
}
for (const [id, L, count, qty, grid] of [
  ['10102', 400, 2, 2],
  ['10103', 200, 2, 2],
  ['10104', 100, 2, 2],
  ['10116', 50, 2, 2],
  ['10114', 200, 2, 2, true],
  ['10117', 400, 1, 4],
] as [string, number, number, number, boolean?][]) {
  const p = { type: 'straight', lengthMm: L, widthMm: count === 1 ? 90 : W, laneCount: count, laneSpacingMm: S };
  add(
    id,
    `${grid ? 'Starting grid' : count === 1 ? 'Single-lane straight' : 'Straight'} · ${L} mm`,
    'Straights',
    road(p, grid),
    {
      params: p,
      qty,
      dimensions: { lengthMm: L },
      notes: [
        count === 1
          ? 'Single-lane width of 90 mm is inferred; published length is 400 mm and catalogue quantity is four.'
          : 'Nominal 180 mm road width and 90 mm spacing use the manufacturer comparison drawing; centred slot offsets are derived.',
      ],
    }
  );
}
for (const [id, r, a] of [
  ['10106', 1, 45],
  ['10113', 1, 22.5],
  ['10105', 2, 45],
  ['10112', 2, 22.5],
  ['10107', 3, 22.5],
  ['10108', 4, 22.5],
  ['10115', 5, 11.25],
] as [string, number, number][]) {
  const p = {
    type: 'curve',
    innerRadiusMm: Number((R + (r - 1) * W).toFixed(2)),
    widthMm: W,
    angleDeg: a,
    laneCount: 2,
    laneSpacingMm: S,
  };
  add(id, `R${r} curve · ${a}°`, 'Curves', road(p), {
    params: p,
    qty: 2,
    dimensions: { outerRadiusMm: Number((p.innerRadiusMm + W).toFixed(2)), angleDeg: a },
    notes: [
      'Uses Ninco’s 2012 outer radius labels (241.37 / 421.37 / 601.37 / 781.37 / 961.37 mm), retaining their precision instead of rounded comparison values.',
    ],
  });
}
for (const [id, L, qty] of [
  ['10203', 200, 6],
  ['10204', 100, null],
] as [string, number, number | null][])
  add(
    id,
    `Striped straight border · ${L} mm`,
    'Straight borders',
    border({ type: 'straight-border', lengthMm: L, widthMm: B, side: 'outer' }),
    {
      qty,
      dimensions: { lengthMm: L },
      notes: [
        'Catalogue red/white artwork. 50 mm preview width is illustrative; no verified border footprint.',
        ...(id === '10204' ? ['2012 catalogue lists six; 2015 lists two. Retail quantity remains unresolved.'] : []),
      ],
      extra:
        id === '10204'
          ? {
              conflicts: [
                {
                  field: 'retailQuantity',
                  values: [
                    { sourceId: 'ninco-2012', value: 6 },
                    { sourceId: 'ninco-2015', value: 2 },
                  ],
                },
              ],
            }
          : {},
    }
  );
for (const [id, r, a, side] of [
  ['10205', 1, 45, 'inner'],
  ['10206', 1, 45, 'outer'],
  ['10207', 2, 45, 'inner'],
  ['10208', 2, 22.5, 'outer'],
  ['10209', 3, 22.5, 'inner'],
  ['10210', 3, 22.5, 'outer'],
  ['10211', 4, 22.5, 'inner'],
  ['10212', 4, 11.25, 'outer'],
  ['10223', 5, 11.25, 'outer'],
] as [string, number, number, 'inner' | 'outer'][]) {
  const ri = R + (r - 1) * W,
    p = { type: 'curve-border', innerRadiusMm: side === 'inner' ? ri - B : ri + W, widthMm: B, angleDeg: a, side };
  add(id, `R${r} ${side} border · ${a}°`, 'Curve borders', border(p), {
    qty: 6,
    notes: [
      'Radius family and angular coverage follow the catalogue diagram. 50 mm width is an illustration assumption, not a fit specification.',
    ],
    extra: { attachment: { radiusFamily: r, side, nominalAngleDeg: a, status: 'width-unresolved' } },
  });
}
for (const hand of ['in', 'out']) {
  const outline = 'M 0 0 H 100 V 50 Q 20 50 0 0 Z';
  let body =
    P(outline, '#e8e8df', '#8a8d8c') +
    `<defs><clipPath id="ninco-end-${hand}">${P(outline, 'white')}</clipPath></defs><g clip-path="url(#ninco-end-${hand})">` +
    P('M 20 5 L 45 44 M 45 5 L 70 48 M 70 5 L 95 48', 'none', '#df343a', 11) +
    '</g>';
  if (hand === 'out') body = `<g transform="translate(100 0) scale(-1 1)">${body}</g>`;
  add(
    '10216-' + hand,
    `Tapered border · lead-${hand}`,
    'End borders',
    { body, bounds: [0, 0, 100, 50] },
    {
      sku: '10216',
      product: false,
      mirror: { mode: 'counterpart', pieceId: 'ninco:10216-' + (hand === 'in' ? 'out' : 'in') },
      notes: ['Curved tapered profile from catalogue picture. Length, width and attachment details are illustrative.'],
    }
  );
}
product('10216', 'Tapered border pair types', [component('10216-in', 3), component('10216-out', 3)]);
function chevron(x: number, y: number, w: number, h: number, flip = false) {
  let body = P(`M ${x} ${y} L ${x + w} ${y} L ${x + w / 2} ${y + h} Z`, '#eeeee5');
  for (let i = 0; i < 3; i++)
    body += P(`M ${x + i * 15} ${y} L ${x + w / 2} ${y + h - i * 9} L ${x + w - i * 15} ${y}`, 'none', '#d9363c', 5);
  return flip ? `<g transform="translate(0 ${2 * y + h}) scale(1 -1)">${body}</g>` : body;
}
let ch = straight(200);
ch.body =
  surface('M 0 0 H 200 V 180 H 0 Z') +
  tabs(G.derive({ type: 'straight', lengthMm: 200, widthMm: W, laneCount: 2, laneSpacingMm: S }), W) +
  rail('M 0 45 C 70 45 120 70 200 70') +
  rail('M 0 135 C 70 135 120 110 200 110') +
  chevron(45, 8, 135, 33) +
  chevron(45, 139, 135, 33, true);
add('10110', 'Chicane adapting section · 200 mm', 'Special track', ch, {
  qty: 2,
  dimensions: { lengthMm: 200 },
  notes: [
    'Slots converge toward the chicane profile. This is not a proven cross-brand adapter; no foreign connector system is assigned. Exact narrowed slot spacing unresolved.',
  ],
  extra: { endpointSystems: ['ninco-classic-1-32', 'ninco-chicane-unresolved'] },
});
let cross = straight();
cross.body =
  surface('M 0 0 H 400 V 180 H 0 Z') +
  tabs(G.derive({ type: 'straight', lengthMm: 400, widthMm: W, laneCount: 2, laneSpacingMm: S }), W) +
  rail('M 0 45 C 130 45 270 135 400 135') +
  rail('M 0 135 C 130 135 270 45 400 45') +
  chevron(120, 0, 160, 58) +
  chevron(120, 122, 160, 58, true);
add('10111', 'Passive changeover · 400 mm', 'Special track', cross, {
  qty: 2,
  systems: ['ninco-analogue'],
  dimensions: { lengthMm: 400 },
  notes: [
    'Fixed crossed slots and red/white triangular markings follow the catalogue. Slot route lengths are unresolved.',
  ],
});
function base(wireless = false, digital = false) {
  const v = straight(200);
  v.body += P('M 0 90 H 200', 'none', '#edeee6', 2, 'stroke-dasharray="22 15"');
  v.body +=
    rect(48, 180, 104, 35, digital ? '#1c2025' : '#d43236', '#777c80', 6) +
    rect(60, 190, 80, 13, '#25292b', undefined, 2);
  if (wireless) v.body += rect(139, 166, 4, 35, '#16191d', undefined, 2) + text(66, 200, 'WI-CO', 9);
  else for (const x of [70, 126]) v.body += rect(x, 194, 9, 5, '#bfc2bb');
  v.bounds = [0, 0, 200, 215];
  return v;
}
for (const [id, name] of [
  ['10118', 'RJ powerbase'],
  ['10416', 'Independent powerbase'],
])
  add(id, name, 'Power and timing', base(), {
    qty: 1,
    notes: [
      '200 mm road length follows the catalogue layout column; full device footprint and socket placement remain illustrative.',
    ],
    dimensions: { roadLengthMm: 200 },
  });
for (const [id, name, digital] of [
  ['10413', 'Analogue Wi-Co connection kit', false],
  ['40210', 'N-Digital Wi-Co kit', true],
] as [string, string, boolean][])
  add(id, name, 'Power and timing', base(true, digital), {
    qty: 1,
    kind: 'assembly',
    trackCount: null,
    accessoryCount: null,
    systems: [digital ? 'ninco-n-digital' : 'ninco-analogue'],
    mirror: { mode: 'forbidden', reason: 'Keep sensing direction, device position and lane identities.' },
    notes: [
      'Road/device illustration only; hand controllers and non-track kit contents are not drawn. Kit inventory and full occupied footprint are unresolved.',
    ],
  });
let dc = straight();
dc.body +=
  rail('M 25 45 C 130 45 240 135 375 135') +
  rail('M 25 135 C 130 135 240 45 375 45') +
  chevron(140, 59, 120, 26) +
  chevron(140, 95, 120, 26, true);
add('40207', 'N-Digital double lane changer', 'Digital track', dc, {
  qty: 1,
  systems: ['ninco-n-digital'],
  mirror: { mode: 'forbidden', reason: 'Do not invent reversed sensor or flipper operation.' },
  notes: [
    'Crossed branches plus straight-through lanes and central chevron islands. Envelope and route shapes are illustrative.',
  ],
});
const cp = { type: 'curve', innerRadiusMm: R + W, widthMm: W, angleDeg: 45, laneCount: 2, laneSpacingMm: S },
  cg = G.derive(cp);
let cb = surface(cg.outlineSvgPath) + tabs(cg, W);
for (const l of cg.lanePaths) cb += rail(l.d);
const blendedSlot = (r0: number, r1: number) =>
  Array.from({ length: 65 }, (_, i) => {
    const t = i / 64,
      r = r0 + (r1 - r0) * (3 * t * t - 2 * t * t * t);
    return (i ? 'L ' : 'M ') + pt(r, 45 * t).join(' ');
  }).join(' ');
cb +=
  rail(blendedSlot(R + W + 45, R + W + 135)) + rail(blendedSlot(R + W + 135, R + W + 45)) + chevron(90, -330, 50, 28);
add(
  '40208',
  'N-Digital curved lane changer',
  'Digital track',
  { body: cb, bounds: cg.boundsMm },
  {
    qty: 1,
    sources: ['ninco-2012'],
    systems: ['ninco-n-digital'],
    mirror: {
      mode: 'operation-unresolved',
      note: '2012 catalogue says works in both directions; exact port and sensor behaviour still needs documentation.',
    },
    notes: [
      'Legacy 2012 catalogue item. Drawing uses an illustrative R2-sized curve; radius, angular coverage and branches are not a verified geometry model.',
    ],
  }
);
let multi = straight(400);
multi.body +=
  `<g transform="translate(0 180)">${straight(400).body}</g>` +
  rail('M 25 135 C 140 135 240 225 375 225') +
  rail('M 25 225 C 140 225 240 135 375 135') +
  chevron(140, 155, 120, 22) +
  chevron(140, 183, 120, 22, true);
multi.bounds = [0, 0, 400, 360];
add('40204', 'N-Digital multilane kit', 'Digital track', multi, {
  qty: 1,
  kind: 'assembly',
  trackCount: null,
  accessoryCount: null,
  systems: ['ninco-n-digital'],
  notes: [
    'Four-lane illustration with branches between adjacent two-lane modules. Exact assembly inventory, envelope and routing unresolved.',
  ],
});
let pit = straight(400);
pit.body +=
  surface('M 0 180 H 400 V 270 H 0 Z') +
  rail('M 0 225 H 400') +
  P('M 0 260 H 400', 'none', '#dfc84e', 15) +
  P('M 0 260 H 400', 'none', '#222629', 15, 'stroke-dasharray="9 8"') +
  rect(0, 271, 400, 10, '#e7e8df', '#a0a49e');
pit.bounds = [0, 0, 400, 281];
add('40203', 'N-Digital pit-lane kit', 'Digital track', pit, {
  qty: 1,
  kind: 'assembly',
  trackCount: null,
  accessoryCount: null,
  systems: ['ninco-n-digital'],
  notes: [
    'White wall and yellow/black pit-zone markings follow the catalogue. This is a kit identification diagram; entry/exit arrangement, sensors and complete footprint are unresolved.',
  ],
});
let sensor = road({ type: 'straight', lengthMm: 200, widthMm: 180, laneCount: 2, laneSpacingMm: 90 }, true);
sensor.body += P('M 105 180 C 115 225 175 215 185 185', 'none', '#111417', 2);
sensor.bounds = [0, 0, 200, 220];
add('40206', 'N-Digital multilane sensor', 'Power and timing', sensor, {
  qty: 1,
  systems: ['ninco-n-digital'],
  notes: [
    'Sensor road and cable identification. Catalogue illustrates sensor and grid pieces together; package road count and full envelope remain unresolved.',
  ],
  trackCount: null,
});
let tower = straight(400);
tower.body +=
  rect(310, 180, 50, 22, '#272b2e', '#60676b', 4) +
  rect(322, 202, 26, 105, '#d43b37', '#7a3939', 4) +
  rect(327, 214, 16, 80, '#b3bf73');
for (let i = 0; i < 8; i++) tower.body += text(331, 223 + i * 9, String(8 - i), 7, '#222a22');
tower.bounds = [0, 0, 400, 307];
add('40205', 'N-Digital control tower', 'Power and timing', tower, {
  qty: 1,
  kind: 'assembly',
  trackCount: null,
  accessoryCount: null,
  representation: 'mixed-road-and-tower-elevation',
  systems: ['ninco-n-digital'],
  notes: [
    'Road shown from above, tower shown in elevation for recognition. This composite cannot be used as a physical footprint.',
  ],
});
for (const [colour, fill] of [
  ['red', '#db3538'],
  ['white', '#e5e6de'],
  ['grey', '#939b9c'],
]) {
  let body = '';
  for (const x of [25, 100, 175]) body += rect(x, 0, 8, 52, fill, '#656d70', 1);
  for (const y of [0, 18]) body += rect(0, y, 220, 11, fill, '#6f777a', 3);
  add(
    'barrier-' + colour,
    `Double-rail barrier · ${colour}`,
    'Accessories',
    { body, bounds: [0, 0, 220, 52] },
    {
      product: false,
      sku: colour === 'grey' ? '10219' : '10201',
      representation: 'side-view-identification',
      notes: [
        'Two horizontal rails and mounting posts follow catalogue photos. Length, height and mounted envelope unresolved.',
      ],
    }
  );
}
product('10201', 'Red and white barriers', [component('barrier-red', 6), component('barrier-white', 6)]);
product('10219', 'Grey barriers', [component('barrier-grey', 12)]);
let fence = rect(0, 58, 250, 18, '#848e92', '#b5bfc0');
for (let x = 0; x <= 250; x += 6) fence += P(`M ${x} 0 V 60`, 'none', '#9da8aa', 0.7);
for (let y = 0; y <= 60; y += 6) fence += P(`M 0 ${y} H 250`, 'none', '#9da8aa', 0.7);
for (const x of [0, 80, 160, 248]) fence += rect(x, 0, 3, 76, '#c0c6c5');
add(
  '10220',
  'Mesh safety wall',
  'Accessories',
  { body: fence, bounds: [0, 0, 252, 76] },
  {
    qty: 6,
    representation: 'side-view-identification',
    notes: ['Wire-mesh appearance above a solid lower panel. Footprint and height are unverified.'],
  }
);
let stone = rect(0, 0, 250, 55, '#78817e', '#aab0a7', 4);
for (let y = 0; y < 55; y += 14)
  for (let x = (y / 14) % 2 ? 12 : 0; x < 250; x += 25)
    stone += P(`M ${x} ${y} l 18 2 l 5 8 l -12 4 l -12 -3 Z`, '#858e88', '#68736c', 1);
add(
  '10252',
  'Stone wall',
  'Accessories',
  {
    body:
      '<defs><clipPath id="ninco-stone-clip"><rect width="250" height="55" rx="4"/></clipPath></defs><g clip-path="url(#ninco-stone-clip)">' +
      stone +
      '</g>',
    bounds: [0, 0, 250, 55],
  },
  {
    qty: 6,
    representation: 'side-view-identification',
    notes: ['Grey irregular stone texture follows catalogue. Installed dimensions unresolved.'],
  }
);
add(
  '10213',
  'Track locking clip',
  'Accessories',
  { body: P('M 0 8 H 45 V 18 H 10 V 32 H 45 V 42 H 0 Z', '#555e62', '#939d9f', 2), bounds: [0, 0, 45, 42] },
  {
    qty: 12,
    representation: 'hardware-identification',
    notes: ['Metal side-to-side track locking hardware. Symbol dimensions are illustrative.'],
  }
);
add(
  '10217',
  'Banking support',
  'Accessories',
  {
    body: P('M 0 100 H 12 V 78 H 24 V 56 H 36 V 34 H 48 V 0 H 60 V 100 H 76 V 108 H 0 Z', '#d8312b', '#f28168', 1),
    bounds: [0, 0, 76, 108],
  },
  {
    qty: 6,
    representation: 'side-view-identification',
    notes: [
      'Stepped red support with five height settings. Exact settings and banked-road projection unresolved. No road included.',
    ],
  }
);
let elevator = '';
for (let i = 0; i < 3; i++) {
  let x = i * 100,
    y = 20 * i;
  elevator += P(`M ${x} ${y + 60} V ${y} H ${x + 80} V ${y + 60} M ${x} ${y + 10} H ${x + 80}`, 'none', '#aab1b1', 5);
}
add(
  '10221',
  'Track elevator set',
  'Accessories',
  { body: elevator, bounds: [0, 0, 280, 100] },
  {
    qty: 1,
    kind: 'accessory-set',
    accessoryCount: null,
    representation: 'side-view-identification',
    notes: ['Grey bridge/elevation supports. Drawing does not assert set count, height or span. Adds no road length.'],
  }
);
let lift = '';
for (const [x, h] of [
  [10, 140],
  [110, 110],
  [210, 80],
])
  lift += rect(x, 150 - h, 14, h, '#d73332', '#f07b70', 2) + rect(x - 10, 150, 35, 8, '#1b2024', '#515a60', 3);
lift += P('M 15 70 H 220 M 15 80 H 220', 'none', '#161c20', 6);
add(
  '10222',
  'N-Lifter elevation system',
  'Accessories',
  { body: lift, bounds: [0, 0, 235, 158] },
  {
    qty: 1,
    kind: 'accessory-set',
    accessoryCount: null,
    representation: 'side-view-identification',
    notes: [
      'Red columns with black adjustable crossbars. Hardware only; dimensions and component quantities unresolved.',
    ],
  }
);
let scorer =
  P(
    'M 0 110 V 60 Q 0 0 60 0 H 230 Q 290 0 290 60 V 110 H 250 V 65 Q 250 32 225 32 H 65 Q 40 32 40 65 V 110 Z',
    '#202528',
    '#d8413d',
    6
  ) +
  rect(100, 6, 90, 23, '#acb97f', undefined, 3) +
  text(111, 23, '00:00.00', 15, '#1b271e');
add(
  '10409',
  'N-Scorer timing gantry',
  'Accessories',
  { body: scorer, bounds: [0, 0, 290, 110] },
  {
    qty: 1,
    representation: 'front-elevation-identification',
    notes: [
      'Black and red timing arch. This front view is not an occupied footprint; opening width, height and feet are unresolved.',
    ],
  }
);
const pack = {
  format: 'slotforge.track-pack',
  formatVersion: '0.1-draft',
  id: 'slotforge.ninco',
  version: '0.1.0-design',
  title: 'Ninco Classic / N-Digital',
  manufacturer: 'Ninco',
  date: '2026-10-29',
  units: 'mm',
  status: 'first-historical-design-pack',
  runtime: { containsExecutableCode: false, importerImplemented: false },
  scope: {
    basis:
      'Classic 1:32 track, borders, N-Digital road devices and track-side accessories from manufacturer catalogues 2012 and 2015.',
    excluded: [
      'Raid and Snow surface variants pending dedicated appearance references',
      '10511–10515 extension kits including roundabout, dune and special curves',
      'Older powerbase revisions not shown in the selected scope',
      'Complete circuit sets, cars, controllers, power supplies and loose cables',
      'Other Ninco track systems and smaller-scale toy ranges',
      'Unverified plain-black border revisions',
    ],
    availability: 'Historical catalogue coverage; no claim of current manufacture or stock.',
  },
  defaults: {
    trackWidthMm: 180,
    laneSpacingMm: 90,
    singleLaneWidthMm: 90,
    slotOffsetsMm: [45, 135],
    status: 'nominal-source-based',
    borderIllustrationWidthMm: 50,
    note: 'Ninco radii/lengths from 2012. 180/90 mm cross-section from ScaleAuto’s manufacturer comparison, consistent with the 180 mm radius step. Single-lane width and centred offsets inferred. Border width is illustration-only.',
  },
  sources,
  pieces,
  products,
  visualStyle: {
    road: 'Rough black plastic, bright paired rails and broad black connector tabs',
    markings: 'Plain standard track; staggered white grid markings; red/white chevron islands on special sections',
    borders: 'Full-width red/white stripes following historical catalogue drawings',
    accessories: 'Red/white/grey double-rail barriers, mesh and stone walls, red banking and elevation hardware',
  },
  sourceIssues: [
    {
      field: 'Radius precision',
      detail:
        'Ninco publishes outer radii 241.37–961.37 mm. Comparison charts round to 242–962 mm; this pack retains Ninco’s values.',
    },
    {
      field: '10204 package quantity',
      detail:
        '2012 lists six 100 mm borders; 2015 lists two. Quantity is null until the intended product revision is established.',
    },
    {
      field: '2012 catalogue label errors',
      detail:
        'The 200 mm border is mislabelled 10223 and taper set 10206 in the 2012 layout. The 2015 catalogue resolves them as 10203 and 10216.',
    },
    {
      field: 'Border footprints and finishes',
      detail:
        '50 mm is a drawing assumption, so no border has a fit model. Red/white follows the selected historical catalogue; plain-black revisions are not verified here.',
    },
    {
      field: 'Digital assemblies',
      detail:
        'Catalogue photographs identify products, but do not fully dimension slot transitions, sensor positions, housing envelopes or kit inventories. These remain illustrations.',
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
    'Confirm Ninco road width, edge offsets and single-lane width directly',
    'Document border widths and accessory footprints',
    'Resolve 10204 retail revision',
    'Document special lane routes and digital assembly inventories',
    'Expand terrain surfaces and extension kits using dedicated references',
  ],
};
publish({
  root,
  pack,
  art,
  defs,
  introduction: [
    'Ninco’s rough black track, bright rails, broad connectors and red/white special-piece markings have their own vector artwork. Borders follow the historical red/white catalogue appearance; barriers and elevation hardware are separate accessories.',
    '13 nominal road models use the published lengths and precise radius family. Road width and lane spacing are supported by a cross-manufacturer dimension drawing; slot edge offsets and single-lane width are inferred.',
    'Borders, special routes, electronics and hardware have identification artwork only. Their full footprint or lane length cannot be calculated from these drawings. This remains a design pack, with no implemented app or importer.',
  ],
  featured: [
    ['ninco:10102', 'Textured black straights', '400 / 200 / 100 / 50 mm'],
    ['ninco:10105', 'Five nesting radius families', 'Ninco’s precise published radii'],
    ['ninco:10208', 'Striped catalogue borders', 'Coverage differs by radius and side'],
    ['ninco:10110', 'Chicane transitions', 'Narrowed slots · chevron markings'],
    ['ninco:40207', 'N-Digital lane changer', 'Straight routes and crossing branches'],
    ['ninco:40203', 'N-Digital pit-lane kit', 'White wall · yellow/black pit zone'],
    ['ninco:40210', 'Wi-Co connection kit', 'Distinct black digital console'],
    ['ninco:10220', 'Track-side safety walls', 'Mesh panels and stone variants'],
    ['ninco:10222', 'N-Lifter supports', 'Hardware only · no road length'],
  ],
});
fs.writeFileSync(
  path.join(root, 'README.txt'),
  `Ninco Classic / N-Digital — design draft 0.1.0\n\nOpen index.html. ${pieces.length} original SVGs and ${products.length} product definitions.\n13 nominal road models; borders and special products are illustration-only.\n\nPrecise Ninco outer radii: 241.37, 421.37, 601.37, 781.37, 961.37 mm.\n180 mm road / 90 mm spacing are supported by ScaleAuto's comparison drawing.\nCentred offsets and 90 mm single-lane width are inferred. Border width 50 mm\nis an illustration assumption, never a measured envelope.\n\nSources: manufacturer catalogues 2012 (pp.6-7), 2015 (pp.10-11,14-15).\nHistorical coverage, not current stock. 10204 quantity conflict is retained.\nRaid/Snow, extension kits and other track systems remain outside this scope.\n\nRebuild: node track-packs/tools/build-ninco.cts\nValidate: node track-packs/tools/validate-ninco.cts\nDesign/research only; no editor or installed plugin runtime.\n`
);

require('./navigation.cts')(root);
