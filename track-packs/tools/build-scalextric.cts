// Catalogue/artwork authoring only; not a track-editor application.
import type { Artwork, PackPiece, PieceOptions, Product, ProductComponent, Source } from './pack-types.d.ts';
const fs = require('node:fs'),
  path = require('node:path'),
  G: typeof import('./geometry.ts') = require('./geometry.ts');
const root = path.resolve(__dirname, '../scalextric-sport-digital');
fs.mkdirSync(path.join(root, 'assets'), { recursive: true });
const pieces: PackPiece[] = [],
  products: Product[] = [],
  art = new Map<string, Artwork>(),
  sources: Source[] = [
    {
      id: 'catalogue-2016',
      title: 'Scalextric manufacturer catalogue 2016, pages 60–61',
      url: 'https://www.ruedislotracing.ch/Scalextric%202016.pdf',
      pages: [60, 61],
      note: 'Visually inspected. Small radius labels contain a factor-of-ten unit error; larger embedded drawing and 2025 listing give 214/370/526/682 mm.',
    },
    {
      id: 'catalogue-2025-index',
      title: 'Scalextric manufacturer catalogue 2025, indexed track diagram',
      url: 'https://arwico.ch/media/mageworx/downloads/attachment/file/s/c/scalextric_2025_catalogue.pdf',
      note: 'Search-index text only; download blocked. Used to cross-check radius progression, not visual inspection.',
    },
    {
      id: 'style',
      title: 'SlotForge Timing interface reference',
      url: 'https://github.com/theDutchmanJames/SlotForgeTiming/blob/main/renderer/styles.css',
    },
  ];
const links: Record<string, string> = {
  C8205: 'standard-straight-350mm-x-2-c8205',
  C8207: 'half-straight-175mm-x-2-c8207',
  C8200: 'quarter-straight-87-mm-x-2-c8200',
  C8236: 'short-straight-78-mm-x-2-c8236',
  C7018: 'starter-grid-175mm-x-2-c7018',
  C7016: 'single-lane-half-straight-175mm-x-4-c7016',
  C8202: 'radius-1-curve-45a-x-2-c8202',
  C8278: 'radius-1-curve-225a-x-2-c8278',
  C8206: 'radius-2-curve-45a-x-2-c8206',
  C8234: 'radius-2-curve-225a-x-2-c8234',
  C8204: 'radius-3-curve-225a-x-2-c8204',
  C8235: 'radius-4-curve-225a-x-2-c8235',
  C8223: 'half-straight-borders-175mm-x-4-c8223',
  C8233: 'lead-lead-out-borders-x-2-c8233',
  C8240: 'radius-1-curve-outer-borders-45a-x-4-c8240',
  C8225: 'radius-2-curve-inner-borders-45a-x-4-c8225',
  C8228: 'radius-2-curve-outer-borders-45-x-4-c8228',
  C8280: 'radius-2-curve-inner-borders-225a-x-4-c8280',
  C8239: 'radius-2-curve-outer-borders-225a-x-4-c8239',
  C8224: 'radius-3-curve-outer-borders-225a-x-4-c8224',
  C8282: 'radius-4-curve-inner-borders-225a-x-4-c8282',
  C8238: 'radius-4-curve-outer-borders-225a-x-4-c8238',
  C8279: 'radius-1-curve-inner-borders-180a-x-2-c8279',
  C8201: 'radius-1-hairpin-curve-90a-x-2-c8201',
  C7017: 'single-lane-radius-3-curve-225-x-4-c7017',
  C7036: 'straight-lane-change-track-c7036',
  C7014: 'pit-lane-track-left-hand-includes-sensor-c7014',
  C7015: 'pit-lane-track-right-hand-includes-sensor-c7015',
  C8295: 'elevated-cross-over-c8295',
};
for (const [id, slug] of Object.entries(links))
  sources.push({
    id,
    title: `Scalextric ${id} — manufacturer product page`,
    url: 'https://uk.scalextric.com/products/' + slug,
  });
const C = { road: '#252b2e', edge: '#5c666c', tan: '#b99b5b', red: '#df362e', white: '#eeeae0', barrier: '#a3afb5' },
  W = 156,
  S = 78,
  B = 60;
const P = G.path,
  pt = (r: number, d: number) => G.pt(r, (d * Math.PI) / 180),
  arc = (r: number, a: number) => `M 0 ${-r} A ${r} ${r} 0 0 1 ${pt(r, a)}`;
const rect = (x: number, y: number, w: number, h: number, fill: string, stroke = 'none', rx = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" rx="${rx}"/>`;
const text = (x: number, y: number, s: string, size = 14, color = '#e8e6e1') =>
  `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-family="Segoe UI,sans-serif">${G.attrs(s)}</text>`;
const trans = (s: string, x: number, y: number) => `<g transform="translate(${x} ${y})">${s}</g>`;
const rail = (d: string) => P(d, 'none', '#8b9296', 9) + P(d, 'none', '#d2d6d6', 6.6) + P(d, 'none', '#090c0e', 2.6);
const surface = (d: string) => P(d, C.road, C.edge, 0.7);
const grain =
  '<defs><pattern id="sc-grain" width="7" height="7" patternUnits="userSpaceOnUse"><rect width="7" height="7" fill="#252b2e"/><circle cx="2" cy="4" r=".32" fill="#3d4447"/></pattern></defs>';
function tabs(g: SF.PieceGeometry) {
  let s = '';
  for (const c of g.connectors) {
    const a = c.outwardAngleDeg;
    s += `<g transform="translate(${c.position}) rotate(${a})">${rect(0, -66, 10, 15, C.road, C.edge, 5)}${rect(4, -62, 3, 7, '#101719')}${rect(0, 5, 8, 14, C.road, C.edge, 1)}</g>`;
  }
  return s;
}
type RoadStyle = { grid?: boolean; connector?: boolean };
function road(
  p: SF.PieceParameters,
  { grid = false, connector = true }: RoadStyle = {}
): Artwork & { geometry: SF.PieceGeometry } {
  const g = G.derive(p);
  let body = P(g.outlineSvgPath, 'url(#sc-grain)', C.edge, 0.7);
  for (const lane of g.lanePaths) body += rail(lane.d);
  if (grid) {
    for (const [x, y] of [
      [35, 39],
      [105, 117],
    ])
      body += P(`M ${x} ${y - 24} h 42 v 48 h -42`, 'none', C.white, 2);
  }
  if (connector && p.widthMm === W) body += tabs(g);
  return { body, bounds: g.boundsMm, geometry: g };
}
function straight(L = 350, width = W, count = 2, opts: RoadStyle = {}) {
  return road({ type: 'straight', lengthMm: L, widthMm: width, laneCount: count, laneSpacingMm: S }, opts);
}
function curve(r = 58, angle = 45, width = W) {
  return road(
    {
      type: 'curve',
      innerRadiusMm: r,
      widthMm: width,
      angleDeg: angle,
      laneCount: width === W ? 2 : 1,
      laneSpacingMm: S,
    },
    { connector: width === W }
  );
}
function border(p: SF.PieceParameters): Artwork {
  const g = G.derive(p);
  let body = P(g.outlineSvgPath, C.tan, '#7e714c', 0.7);
  const k = 10;
  let kerb, barrier;
  if (p.type === 'straight-border') {
    kerb = `M 0 ${k / 2} H ${p.lengthMm}`;
    barrier = `M 0 ${p.widthMm - 3} H ${p.lengthMm}`;
  } else {
    kerb = arc(p.side === 'outer' ? p.innerRadiusMm! + k / 2 : p.innerRadiusMm! + p.widthMm - k / 2, p.angleDeg!);
    barrier = arc(p.side === 'outer' ? p.innerRadiusMm! + p.widthMm - 3 : p.innerRadiusMm! + 3, p.angleDeg!);
  }
  body +=
    P(kerb, 'none', C.white, k) +
    P(kerb, 'none', C.red, k, 'stroke-dasharray="11 11"') +
    P(barrier, 'none', '#31383b', 8) +
    P(barrier, 'none', C.barrier, 5);
  return { body, bounds: g.boundsMm };
}
function svg(v: Artwork, title: string, desc: string) {
  const [x, y, w, h] = v.bounds;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x - 14} ${y - 14} ${w + 28} ${h + 28}" role="img"><title>${G.attrs(title)}</title><desc>${G.attrs(desc)}</desc>${grain}${v.body}</svg>`;
}
function add(id: string, name: string, category: string, v: Artwork, opts: PieceOptions = {}) {
  const sku = opts.sku || id.split('-')[0],
    params = opts.params,
    geometry = params
      ? { template: params.type, parameters: params, derived: G.derive(params), status: 'nominal-derived' }
      : null;
  const p = {
    id: 'scalextric:' + id,
    revision: 1,
    name,
    manufacturerSku: sku,
    category,
    kind: opts.kind || 'piece',
    systems: opts.systems || ['scalextric-sport-analogue', 'scalextric-digital'],
    asset: `assets/${id}.svg`,
    physicalTrackPieces: opts.trackCount ?? (category.includes('border') ? 0 : 1),
    physicalAccessoryPieces: opts.accessoryCount ?? (category.includes('border') ? 1 : 0),
    geometry,
    preview: {
      status: geometry ? 'nominal-model' : 'illustrative-only',
      bounds: v.bounds,
      units: 'mm',
      connectorArtwork: 'Illustrative only; mating teeth excluded from usable-length measurements.',
    },
    capabilities: { preview: true, nominalSnap: !!geometry, nominalLaneLength: !!geometry, exactFit: false },
    mirror: opts.mirror || {
      mode: 'reorient-same-piece',
      note: 'Reversing an ordinary piece changes endpoint and lane ordering; no invented directional variant.',
    },
    evidence: {
      sources: ['catalogue-2016', ...(links[sku] ? [sku] : [])],
      identity: 'published',
      geometry: geometry ? 'nominal-derived' : 'unresolved',
      missing: geometry
        ? ['Exact connector geometry and tolerances', 'Independent confirmation of road width and slot offsets']
        : ['Measured outline and full occupied footprint', 'Lane paths and connector coordinates'],
    },
    notes: opts.notes || [],
    ...opts.extra,
  };
  pieces.push(p);
  art.set(id, v);
  fs.writeFileSync(
    path.join(root, p.asset),
    svg(
      v,
      name,
      geometry
        ? 'Nominal geometry. Width and slot spacing are explicit planning assumptions.'
        : 'Catalogue illustration only. Do not infer measurements or connectivity from this SVG.'
    )
  );
  return p;
}
const component = (id: string, n: number): ProductComponent => ({ pieceId: 'scalextric:' + id, quantity: n });
function product(sku: string, name: string, contents: ProductComponent[], notes: string[] = []) {
  products.push({ sku, name, contents, sourceIds: ['catalogue-2016', ...(links[sku] ? [sku] : [])], notes });
}
function basic(id: string, name: string, p: SF.PieceParameters, qty: number, opts: RoadStyle = {}) {
  add(id, name, p.type === 'straight' ? 'Straights' : 'Curves', road(p, opts), {
    params: p,
    notes: [
      '156 mm road width and 78 mm slot spacing are nominal assumptions; published lengths and angles retained.',
      ...(id === 'C8200' ? ['Published length 87 mm; not silently changed to 87.5 mm.'] : []),
    ],
  });
  product(id, name, [component(id, qty)]);
}
for (const [id, name, L, count, qty, grid] of [
  ['C8205', 'Standard straight', 350, 2, 2],
  ['C8207', 'Half straight', 175, 2, 2],
  ['C8200', 'Quarter straight', 87, 2, 2],
  ['C8236', 'Short straight', 78, 2, 2],
  ['C7018', 'Starter grid', 175, 2, 2, true],
  ['C7016', 'Single-lane half straight', 175, 1, 4],
] as [string, string, number, number, number, boolean?][])
  basic(
    id,
    name,
    { type: 'straight', lengthMm: L, widthMm: count === 1 ? 78 : W, laneCount: count, laneSpacingMm: S },
    qty,
    { grid, connector: count === 2 }
  );
for (const [id, r, a] of [
  ['C8202', 1, 45],
  ['C8278', 1, 22.5],
  ['C8206', 2, 45],
  ['C8234', 2, 22.5],
  ['C8204', 3, 22.5],
  ['C8235', 4, 22.5],
] as [string, number, number][])
  basic(
    id,
    `R${r} / ${a}° curve`,
    { type: 'curve', innerRadiusMm: 58 + (r - 1) * 156, widthMm: W, angleDeg: a, laneCount: 2, laneSpacingMm: S },
    2
  );
add(
  'C8223',
  'Half-straight border and barrier',
  'Straight borders',
  border({ type: 'straight-border', lengthMm: 175, widthMm: B, side: 'outer' }),
  {
    notes: ['175 mm length published. Width and barrier projection are illustrative.'],
    extra: { attachesTo: ['scalextric:C8207'] },
  }
);
product('C8223', 'Half-straight borders', [component('C8223', 4)]);
for (const hand of ['lead-in', 'lead-out']) {
  let body =
    surface('M 0 0 H 350 V 60 Q 180 60 0 12 Z').replace(C.road, C.tan) +
    P('M 0 5 H 350', 'none', C.white, 10) +
    P('M 0 5 H 350', 'none', C.red, 10, 'stroke-dasharray="11 11"') +
    P('M 0 12 Q 180 60 350 60', 'none', C.barrier, 5);
  if (hand === 'lead-out') body = `<g transform="translate(350 0) scale(-1 1)">${body}</g>`;
  add(
    'C8233-' + hand,
    'Tapered border · ' + hand,
    'Straight borders',
    { body, bounds: [0, 0, 350, 63] },
    {
      sku: 'C8233',
      mirror: { mode: 'counterpart', pieceId: 'scalextric:C8233-' + (hand === 'lead-in' ? 'lead-out' : 'lead-in') },
      notes: [
        'Current manufacturer page: 2 × 350 mm. Older catalogue: 4 × 345 mm. Current length used for illustration; taper and handed quantity unresolved.',
      ],
    }
  );
}
product(
  'C8233',
  'Lead-in / lead-out borders',
  [{ description: 'Tapered borders; handed allocation not established', quantity: 2 }],
  ['350 mm from current product page overrides the conflicting 2016 345 mm listing.']
);
for (const [id, r, a, side, track] of [
  ['C8240', 1, 45, 'outer', 'C8202'],
  ['C8225', 2, 45, 'inner', 'C8206'],
  ['C8228', 2, 45, 'outer', 'C8206'],
  ['C8280', 2, 22.5, 'inner', 'C8234'],
  ['C8239', 2, 22.5, 'outer', 'C8234'],
  ['C8281', 3, 22.5, 'inner', 'C8204'],
  ['C8224', 3, 22.5, 'outer', 'C8204'],
  ['C8282', 4, 22.5, 'inner', 'C8235'],
  ['C8238', 4, 22.5, 'outer', 'C8235'],
] as [string, number, number, 'inner' | 'outer', string][]) {
  const inner = 58 + (r - 1) * 156,
    ri = side === 'inner' ? inner - B : inner + W;
  add(
    id,
    `R${r} / ${a}° ${side} border and barrier`,
    'Curve borders',
    border({ type: 'curve-border', innerRadiusMm: ri, widthMm: B, angleDeg: a, side }),
    {
      extra: { attachesTo: ['scalextric:' + track] },
      notes: ['Angle and product pairing published. Border width and barrier projection are illustrative.'],
    }
  );
  product(id, `R${r} ${side} borders`, [component(id, 4)]);
}
let disk = surface('M 0 -58 A 58 58 0 0 1 0 58 Z').replace(C.road, C.tan);
for (let i = 0; i <= 8; i++) disk += P(`M 0 0 L ${pt(58, i * 22.5)}`, 'none', '#867346', 0.8);
add(
  'C8279',
  'R1 inner half-disc · 180°',
  'Curve borders',
  { body: disk, bounds: [0, -58, 58, 116] },
  {
    notes: [
      'Solid half-disc form from catalogue, not an ordinary annular border. Radius is illustrative; no fit claim.',
    ],
  }
);
product('C8279', 'R1 inner half-discs', [component('C8279', 2)]);
// Special sections have recognisable illustrations but deliberately no geometry model.
let single = curve(370, 22.5, 78);
add('C7017', 'R3 single-lane curve · 22.5°', 'Special track', single, {
  notes: ['Catalogue identifies the inner single lane. Preview radius is inferred, not a measured specification.'],
});
product('C7017', 'Single-lane curves', [component('C7017', 4)]);
let hair = curve(58, 90);
hair.body =
  surface(hair.geometry.outlineSvgPath) +
  rail('M 0 -145 C 70 -145 145 -70 145 0') +
  rail('M 0 -161 C 85 -161 161 -85 161 0');
add('C8201', 'R1 squeeze hairpin · 90°', 'Special track', hair, {
  notes: [
    'Narrowed slots match the side-swipe connection concept; ordinary R1 lane spacing does not apply. Route shape illustrative.',
  ],
  extra: { connectionProfile: 'scalextric-squeeze-unresolved' },
});
product('C8201', 'Squeeze hairpins', [component('C8201', 2)]);
for (const hand of ['in', 'out']) {
  let body = surface('M 0 0 H 350 V 156 H 0 Z') + rail('M 0 39 H 350') + rail('M 0 117 C 125 117 225 55 350 55');
  if (hand === 'out') body = `<g transform="translate(350 0) scale(-1 1)">${body}</g>`;
  add(
    'C8246-' + hand,
    'Side-swipe transition · ' + hand,
    'Special track',
    { body, bounds: [0, 0, 350, 156] },
    {
      sku: 'C8246',
      mirror: { mode: 'counterpart', pieceId: 'scalextric:C8246-' + (hand === 'in' ? 'out' : 'in') },
      notes: ['350 mm length published. One slot transitions toward the other; narrows to a squeeze profile.'],
      extra: { connectionProfile: 'sport-to-squeeze-unresolved' },
    }
  );
}
product('C8246', 'Side-swipe pair', [component('C8246-in', 1), component('C8246-out', 1)]);
let cross = curve(214, 90);
cross.body =
  surface(cross.geometry.outlineSvgPath) +
  rail('M 0 -253 C 180 -253 331 -160 331 0') +
  rail('M 0 -331 C 180 -331 253 -140 253 0');
add('C8203', 'R2 racing crossover · 90°', 'Special track', cross, {
  systems: ['scalextric-sport-analogue'],
  notes: [
    'Passive lane crossover. Slot transitions are illustrative; compatible-system operation requires electrical review.',
  ],
});
product('C8203', 'Racing crossover curves', [component('C8203', 2)]);
let conv = straight(175);
conv.body += rect(175, -4, 9, 19, C.road, C.edge, 6) + rect(175, 137, 9, 19, C.road, C.edge, 6);
add('C8222', 'Classic-to-Sport converter', 'Special track', conv, {
  notes: [
    '175 mm length published. Classic and Sport endpoints must remain distinct; connector drawings are illustrative.',
  ],
  extra: { endpointSystems: ['scalextric-sport', 'scalextric-classic'] },
});
product('C8222', 'Converter straights', [component('C8222', 2)]);
let lane = straight(525);
lane.body +=
  rail('M 35 39 C 135 39 150 117 290 117') +
  rail('M 35 117 C 135 117 150 39 290 39') +
  rect(18, 34, 6, 10, '#080a0c') +
  rect(18, 112, 6, 10, '#080a0c');
add('C7036', 'Digital double lane changer', 'Digital track', lane, {
  systems: ['scalextric-digital'],
  mirror: { mode: 'forbidden', reason: 'Sensors and flippers have a travel direction.' },
  notes: ['Published length 525 mm. Crossover shape, sensors and flipper positions are illustrative.'],
});
product('C7036', 'Digital straight lane changer', [component('C7036', 1)]);
function pit(exit = false) {
  let body =
    surface('M 0 0 H 350 V 234 C 220 234 140 156 0 156 Z') +
    rail('M 0 39 H 350') +
    rail('M 0 117 H 350') +
    rail('M 35 117 C 145 117 210 195 350 195');
  let shoulder =
    P('M 0 156 C 140 156 220 234 350 234 V 282 C 220 282 140 204 0 204 Z', C.tan, '#88784f') +
    P('M 0 161 C 140 161 220 239 350 239', 'none', C.white, 10) +
    P('M 0 161 C 140 161 220 239 350 239', 'none', C.red, 10, 'stroke-dasharray="11 11"') +
    P('M 0 202 C 140 202 220 280 350 280', 'none', C.barrier, 5);
  body += shoulder;
  if (exit) body = `<g transform="translate(350 0) scale(-1 1)">${body}</g>`;
  return body;
}
for (const [id, hand, other] of [
  ['C7014', 'Left', 'C7015'],
  ['C7015', 'Right', 'C7014'],
]) {
  let body = pit() + trans(pit(true), 380, 0);
  if (hand === 'Right') body = `<g transform="translate(0 282) scale(1 -1)">${body}</g>`;
  add(
    id,
    hand + ' pit entry / exit kit',
    'Digital track',
    { body, bounds: [0, 0, 730, 282] },
    {
      kind: 'assembly',
      trackCount: 2,
      accessoryCount: 7,
      systems: ['scalextric-digital'],
      mirror: { mode: 'counterpart', pieceId: 'scalextric:' + other },
      notes: [
        'Two road components, four borders and three barriers per manufacturer contents. Diagram groups accessories schematically; individual border splits and road length are unresolved. Product tech table inconsistently says one track piece.',
      ],
      extra: {
        assemblyInventory: [
          { description: hand + ' entry track', quantity: 1 },
          { description: hand + ' exit track', quantity: 1 },
          { description: 'Borders', quantity: 4 },
          { description: 'Barriers', quantity: 3 },
        ],
      },
    }
  );
  product(id, hand + ' pit kit', pieces.at(-1)!.assemblyInventory!, [
    'Use explicit contents (two roads), not the conflicting one-piece tech field.',
  ]);
}
for (const [id, r] of [
  ['C8296', 2],
  ['C8297', 3],
] as [string, number][]) {
  const v = curve(58 + (r - 1) * 156, 45);
  v.body += P(arc(58 + (r - 1) * 156 + 147, 45), 'none', '#798a95', 5);
  add(id, `R${r} banked curve · 45°`, 'Elevated track', v, {
    notes: [
      'Legacy catalogue identity. Projected shape, banking and elevation unresolved; this is a catalogue symbol.',
    ],
  });
  product(
    id,
    `R${r} banked curves`,
    [{ pieceId: 'scalextric:' + id, quantity: null }],
    ['Retail quantity not established. Supports are not represented as track pieces.']
  );
}
let fly = straight(233);
fly.body += rect(24, 158, 32, 22, '#88959c') + rect(177, 158, 32, 22, '#88959c');
fly.bounds = [0, 0, 233, 180];
add('C8295', 'Elevated crossover section', 'Elevated track', fly, {
  notes: [
    '2016 catalogue: 2 × 233 mm. Current product contents: 1 × 262 mm but tech table says 2 pieces. Preview uses the legacy illustration length only. Exact revision and projected footprint unresolved.',
  ],
});
product(
  'C8295',
  'Elevated crossover',
  [{ description: 'Elevated track components; conflicting manufacturer counts', quantity: null }],
  ['Do not derive a shopping quantity or fit from this unresolved product revision.']
);
let square = surface('M 0 126 H 126 V 0 H 282 V 126 H 408 V 282 H 282 V 408 H 126 V 282 H 0 Z');
for (const y of [165, 243]) square += rail(`M 0 ${y} H 408`) + rail(`M ${y} 0 V 408`);
square += P('M 135 135 L 273 273 M 273 135 L 135 273', 'none', '#f2d124', 7);
add(
  'C8210',
  '90° crossroads',
  'Special track',
  { body: square, bounds: [0, 0, 408, 408] },
  {
    systems: ['scalextric-sport-analogue'],
    notes: [
      'Four-port crossing shown with yellow hazard markings. Envelope dimension and internal slot interruptions are illustrative.',
    ],
    extra: { portsRequired: 4 },
  }
);
product('C8210', 'Crossroads', [component('C8210', 1)]);
let jump = straight(175);
jump.body += P('M 0 14 H 175 M 0 142 H 175', 'none', '#e8c82a', 18, 'stroke-dasharray="12 9"');
jump.body += P('M 70 60 L 90 78 L 70 96', 'none', '#e8c82a', 8);
add('C8211', 'Flying leap ramp', 'Elevated track', jump, {
  systems: ['scalextric-sport-analogue'],
  notes: [
    'Legacy ramp identification icon. Length, launch profile and landing gap unverified; cannot form an ordinary continuous lane route.',
  ],
});
product('C8211', 'Flying leap', [{ description: 'Ramp components; package count unverified', quantity: null }]);
const pack = {
  format: 'slotforge.track-pack',
  formatVersion: '0.1-draft',
  id: 'slotforge.scalextric-sport-digital',
  version: '0.1.0-design',
  title: 'Scalextric Sport / Digital',
  manufacturer: 'Hornby Scalextric',
  date: '2026-10-29',
  units: 'mm',
  status: 'first-design-pack-nominal-and-illustrative',
  runtime: { containsExecutableCode: false, importerImplemented: false },
  scope: {
    basis:
      'Core 1:32 Sport/Digital track and borders on 2016 catalogue pages 60–61, checked against available current manufacturer product pages.',
    excluded: [
      'Micro / My First Scalextric',
      'Full Classic track catalogue beyond C8222 adapter',
      'SCX / Spanish Scalextric systems',
      'Set-only and cosmetic-print variations',
      'Powerbases, lap counters and newer long-straight / double-curve variants pending a separate expansion',
      'Loose supports, scenery and separately sold guardrail hardware',
    ],
    availability: 'Historical catalogue inclusion is not a current stock claim.',
  },
  defaults: {
    trackWidthMm: W,
    laneSpacingMm: S,
    borderIllustrationWidthMm: B,
    status: 'nominal-inferred',
    evidence:
      'Published nested outer radii 214, 370, 526, 682 mm imply a 156 mm increment. Using that as surface width and half as lane spacing is an explicit model assumption, not independent dimensional verification.',
  },
  visualStyle: {
    road: 'Fine charcoal surface, no centre dashes on ordinary track',
    slots: 'Paired silver rails around dark slots',
    borders: 'Tan shoulders with small red/white kerbs and grey barrier edge',
    connectors: 'Illustrative protruding tabs; not manufacturing geometry',
    basis: 'Manufacturer catalogue drawings and current straight, border and pit product images inspected',
  },
  sources,
  pieces,
  products,
  precisionPolicy: {
    illustrationsAreNotGeometry: true,
    exactFitAllowed: false,
    unknownLength: null as null,
    nominalLengthsMustBeLabelled: true,
  },
  outstanding: [
    'Confirm exact width, slot spacing and mating geometry',
    'Resolve border widths and barrier envelopes',
    'Measure/document special routes, bank angles and bridge profiles',
    'Resolve C8295 revision conflict',
    'Expand current powerbase and set-only catalogue',
  ],
};
const Approx: typeof import('./approximate.ts') = require('./approximate.ts');
Approx.apply(pack, art, root, id => id.slice(id.indexOf(':') + 1), grain);
fs.writeFileSync(path.join(root, 'pack.json'), JSON.stringify(pack, null, 2));
fs.writeFileSync(
  path.join(root, 'coverage.json'),
  JSON.stringify(
    {
      scope: pack.scope,
      productCount: products.length,
      drawingCount: pieces.length,
      nominalGeometryCount: pieces.filter(p => p.geometry).length,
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
    k = Math.min(w / (bw + 28), h / (bh + 28));
  return `<g transform="translate(${x + (w - bw * k) / 2} ${y + (h - bh * k) / 2}) scale(${k}) translate(${-bx} ${-by})">${v.body}</g>`;
}
let board =
  rect(0, 0, 1500, 1080, '#171b21') +
  rect(0, 0, 1500, 64, '#222831') +
  text(28, 41, 'SlotForge Circuit', 22) +
  text(1090, 40, 'TRACK PACKS / SCALEXTRIC', 15) +
  text(28, 120, 'Scalextric Sport / Digital', 34) +
  text(
    28,
    153,
    `${pieces.length} original vector drawings · ${products.length} product definitions · first design pack`,
    17,
    '#98a0ab'
  );
const featured = [
  ['C8205', 'Plain road surface', 'Paired rails · no centre dashes'],
  ['C8228', 'Tan outer borders', 'Red / white kerbs · grey barrier edge'],
  ['C8233-lead-in', 'Tapered borders', 'Lead-in and lead-out variants'],
  ['C8201', 'Squeeze hairpin', 'Distinct narrowed slot pattern'],
  ['C7036', 'Digital lane changer', '525 mm published length'],
  ['C7014', 'Pit entry / exit kit', 'Matching curved borders'],
  ['C8210', 'Crossroads', 'Four connections · hazard markings'],
  ['C8296', 'Banked curve', 'Elevation geometry still unresolved'],
  ['C7018', 'Starter grid', 'Staggered grid markings'],
];
for (let i = 0; i < featured.length; i++) {
  const [id, title, sub] = featured[i],
    x = 28 + (i % 3) * 490,
    y = 182 + Math.floor(i / 3) * 270;
  board +=
    rect(x, y, 474, 252, '#222831', '#343b47', 8) +
    text(x + 18, y + 31, title, 20) +
    text(x + 18, y + 56, sub, 14, '#98a0ab') +
    fit(art.get(id)!, x + 20, y + 76, 434, 133) +
    text(
      x + 18,
      y + 232,
      id + ' · ' + (pieces.find(p => p.id === 'scalextric:' + id)!.geometry ? 'Nominal model' : 'Illustration'),
      12,
      '#e5c66f'
    );
}
board += text(
  28,
  1030,
  'Published dimensions and assumptions are kept separate. Special-piece pictures do not establish physical fit.',
  16,
  '#98a0ab'
);
fs.writeFileSync(
  path.join(root, 'overview.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="1080" viewBox="0 0 1500 1080">${grain}${board}</svg>`
);
const groups = [...new Set(pieces.map(p => p.category))];
const cards = (g: string) =>
  pieces
    .filter(p => p.category === g)
    .map(
      p =>
        `<article class="card"><div class="art"><img src="${p.asset}" alt="${G.attrs(p.name)}"></div><h3>${G.attrs(p.name)}</h3><p class="meta">${p.manufacturerSku} · ${p.kind === 'assembly' ? 'Kit illustration' : p.geometry ? 'Nominal geometry' : 'Illustration only'}</p><p>${G.attrs(p.notes.join(' '))}</p><a href="${p.asset}">Open SVG</a> · <a href="#${p.id}">Definition</a></article>`
    )
    .join('');
const html = `<!doctype html><html lang="en" data-theme="dark"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SlotForge Circuit · Scalextric Track Pack</title><link rel="stylesheet" href="slotforge-reference.css"><style>main{max-width:1500px;margin:auto;padding:24px}a{color:#75b6df}nav a{padding:8px 12px;color:var(--ink);text-decoration:none}nav .selected{border-bottom:3px solid var(--accent)}h2{font-size:24px;margin:0 0 12px}h3{font-size:17px;margin:12px 0 8px}p{color:var(--muted);line-height:1.6}.card{padding:18px;background:var(--panel);border:1px solid var(--line);border-radius:8px}.gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px}.art{height:170px;background:var(--bg);border-radius:6px;padding:14px}.art img{width:100%;height:100%;object-fit:contain}.meta{color:#dfc57b;font-size:13px}.hero{width:100%;height:auto}section{margin:28px 0}.notice{border-left:3px solid #dfc57b}.toc{display:flex;flex-wrap:wrap;gap:18px}details{margin:8px 0;border:1px solid var(--line);border-radius:6px;padding:12px}summary{cursor:pointer}pre{white-space:pre-wrap;word-break:break-word;font-size:12px}.stats{display:flex;gap:32px;flex-wrap:wrap}.stat strong{display:block;font-size:32px}li{margin:8px 0}@media(max-width:650px){header{flex-wrap:wrap}main{padding:12px}}@media print{body{background:white;color:black}.card{background:white;box-shadow:none}.art{background:#eee}header,nav,.toc,details{display:none}p{color:#333}.gallery{grid-template-columns:repeat(2,1fr)}article{break-inside:avoid}}</style><header><h1>SlotForge Circuit</h1><nav><a href="../index.html">Track Packs</a><a href="../carrera-evolution-digital/index.html">Carrera</a><a class="selected" href="#overview">Scalextric</a></nav></header><main><section id="overview"><h2>Scalextric Sport / Digital</h2><p>Hornby 1:32 track · original vector artwork · design draft 0.1.0</p><div class="stats"><div class="stat"><strong>${pieces.length}</strong>Drawings</div><div class="stat"><strong>${products.length}</strong>Product definitions</div><div class="stat"><strong>78 mm</strong>Nominal lane spacing</div></div></section><img class="hero" src="overview.svg" alt="Scalextric design overview"><section class="card notice"><h2>A distinct Scalextric appearance</h2><p>Plain charcoal roadway, paired silver rails, tan borders, fine red-and-white kerbs and grey barrier edges follow the manufacturer references. These are newly drawn SVGs, not reused Carrera icons or redistributed product photos.</p><p>The 156 mm road / 78 mm slot-spacing model is nominal and inferred from the published radial family. Border widths, connector shapes and special-piece routes remain illustrative. No piece is certified for exact physical fit. Lane spacing stays independently editable.</p><p>This first pack covers the core Sport / Digital catalogue families listed below. Classic, Micro and SCX are separate systems. Powerbases and newer set-specific pieces are listed as future expansion work; this is not a claim of complete historical coverage.</p></section><section><h2>Catalogue</h2><div class="toc">${groups.map(g => `<a href="#${g.replaceAll(' ', '-')}">${g}</a>`).join('')}</div></section>${groups.map(g => `<section id="${g.replaceAll(' ', '-')}"><h2>${g}</h2><div class="gallery">${cards(g)}</div></section>`).join('')}<section class="card"><h2>Sources and unresolved measurements</h2><p>Older catalogue data and current product pages disagree on C8233 and C8295. The definitions retain the conflict; unknown quantities are null, never zero. Artwork dimensions must not be substituted for missing measurements.</p><ul>${sources.map(s => `<li><a href="${s.url}">${G.attrs(s.title)}</a>${s.note ? ' — ' + G.attrs(s.note) : ''}</li>`).join('')}</ul><p><a href="pack.json">Track Pack data</a> · <a href="coverage.json">Coverage</a> · <a href="validation.json">Validation</a></p></section><section><h2>Piece definitions</h2>${pieces.map(p => `<details id="${p.id}"><summary>${p.manufacturerSku} · ${G.attrs(p.name)}</summary><pre>${G.attrs(JSON.stringify(p, null, 2))}</pre></details>`).join('')}</section></main></html>`;
fs.writeFileSync(path.join(root, 'index.html'), html);
console.log(
  JSON.stringify({
    drawings: pieces.length,
    products: products.length,
    nominalModels: pieces.filter(p => p.geometry).length,
  })
);

require('./navigation.cts')(root);
