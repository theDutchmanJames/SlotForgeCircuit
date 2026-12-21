import type { Artwork, PackPiece, PieceOptions, Product, ProductComponent, Source } from './pack-types.d.ts';
// Catalogue and vector-artwork authoring. Not the track editor or a runtime plugin.
const fs = require('node:fs'),
  path = require('node:path'),
  G: typeof import('./geometry.ts') = require('./geometry.ts');
const root = path.resolve(__dirname, '../scaleauto-pro-track');
fs.mkdirSync(path.join(root, 'assets'), { recursive: true });
const pieces: PackPiece[] = [],
  products: Product[] = [],
  art = new Map<string, Artwork>(),
  W = 200,
  S = 100,
  B = 48;
const sourceUrl = (n: string) =>
  `https://scaleauto-slot.com/wp-content/uploads/2025/12/Cata%CC%80leg-SC-2025-pro-track-${n}${Number(n) >= 7 ? '-1125x800' : ''}.jpg`;
const sources: Source[] = [
  {
    id: 'manufacturer',
    title: 'ScaleAuto Pro Track — official catalogue page',
    url: 'https://scaleauto-slot.com/pro-track/',
    note: 'Reviewed 29 October 2026. Catalogue inclusion does not establish release status or stock.',
  },
  { id: 'intro', title: 'Manufacturer system overview and straight dimensions', url: sourceUrl('01') },
  {
    id: 'radii',
    title: 'Manufacturer dimension comparison, January 2026',
    url: 'https://scaleauto-slot.com/wp-content/uploads/2026/01/Cata%CC%80leg-SC-25-comparativa-pistes-1.jpg',
  },
  ...['04', '05', '06', '07', '08', '09'].map(n => ({
    id: 'page' + n,
    title: `Manufacturer Pro Track catalogue panel ${n}`,
    url: sourceUrl(n),
    note: 'Visually inspected; local research copy retained.',
  })),
  {
    id: 'style',
    title: 'SlotForge Timing interface reference',
    url: 'https://github.com/theDutchmanJames/SlotForgeTiming/blob/main/renderer/styles.css',
  },
];
const E = G.attrs,
  P = G.path,
  pt = (r: number, a: number) => G.pt(r, (a * Math.PI) / 180),
  arc = (r: number, a: number) => `M 0 ${-r} A ${r} ${r} 0 0 1 ${pt(r, a)}`;
const rect = (x: number, y: number, w: number, h: number, fill: string, stroke = 'none', rx = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" rx="${rx}"/>`;
const text = (x: number, y: number, s: string, size = 14, color = '#e8e6e1') =>
  `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-family="Segoe UI,sans-serif">${E(s)}</text>`;
const grain =
  '<defs><pattern id="sa-grain" width="7" height="7" patternUnits="userSpaceOnUse"><rect width="7" height="7" fill="#727b79"/><circle cx="1.5" cy="2.5" r=".25" fill="#929a97"/><circle cx="5" cy="6" r=".3" fill="#606966"/></pattern></defs>';
const surface = (d: string) => P(d, 'url(#sa-grain)', '#a0a7a4', 0.8);
const rail = (d: string) => P(d, 'none', '#525b59', 9.8) + P(d, 'none', '#d5d9d6', 7.2) + P(d, 'none', '#242a28', 2.6);
function tabs(g: SF.PieceGeometry, width: number) {
  let body = '';
  for (const [i, c] of g.connectors.entries()) {
    body += `<g transform="translate(${c.position}) rotate(${c.outwardAngleDeg})">`;
    for (const y of i === 0 ? [-width / 2 + 9, 22] : [-22, width / 2 - 9])
      body += rect(0, y - 5, 16, 10, '#68716e', '#a0a7a4', 3) + rect(11, y - 3, 7, 6, '#b7bcb9', '#616966', 1);
    body += '</g>';
  }
  return body;
}
function road(p: SF.PieceParameters, grid = false, custom = false): Artwork {
  const g = G.derive(p);
  let body = surface(g.outlineSvgPath) + tabs(g, p.widthMm);
  if (grid) {
    body += rect(28, 0, 20, p.widthMm, '#e5e7df');
    for (let y = 0; y < p.widthMm; y += 20)
      for (let i = 0; i < 2; i++) if ((y / 20 + i) % 2 === 0) body += rect(28 + i * 10, y, 10, 20, '#343d3a');
    body += P(`M 54 0 V ${p.widthMm} M 94 0 V ${p.widthMm}`, 'none', '#e38324', 2);
    body += rect(60, 75, 27, 50, '#454e49');
    for (const [x, y] of [
      [130, 50],
      [230, 150],
    ])
      body +=
        P(`M ${x} ${y - 29} H ${x + 80} V ${y + 29} H ${x}`, 'none', '#e5e8df', 2) +
        P(`M ${x - 8} ${y} h 16`, 'none', '#e3d851', 2);
    if (custom) body += rect(63, 77, 21, 46, '#4f8a6d');
  }
  for (const l of g.lanePaths) body += rail(l.d);
  return { body, bounds: g.boundsMm };
}
const straight = (L = 400, width = W) =>
  road({ type: 'straight', lengthMm: L, widthMm: width, laneCount: width === 100 ? 1 : 2, laneSpacingMm: S });
function border(p: SF.PieceParameters, custom = false): Artwork {
  const g = G.derive(p);
  let body = surface(g.outlineSvgPath);
  const d =
    p.type === 'straight-border'
      ? `M 0 ${B - 2} H ${p.lengthMm}`
      : arc(p.side === 'inner' ? p.innerRadiusMm! + 2 : p.innerRadiusMm! + B - 2, p.angleDeg!);
  body += P(d, 'none', '#5b6561', 2);
  if (custom) body += rect(8, 7, p.lengthMm! - 16, 30, '#29485a') + text(23, 28, 'CUSTOM GRAPHIC', 12);
  return { body, bounds: g.boundsMm };
}
function add(id: string, name: string, category: string, v: Artwork, opts: PieceOptions = {}) {
  const params = opts.params,
    isBorder = category.includes('border'),
    isRoad = opts.road ?? (!isBorder && category !== 'Accessories'),
    geometry = params
      ? {
          template: params.type,
          parameters: params,
          derived: G.derive(params),
          status: opts.geometryStatus || 'published-dimensions-derived-offsets',
        }
      : null;
  const p = {
    id: 'scaleauto:' + id,
    revision: 1,
    name,
    manufacturerSku: opts.sku || id,
    category,
    kind: opts.kind || 'piece',
    systems: opts.systems || ['scaleauto-pro-track'],
    asset: `assets/${id}.svg`,
    physicalTrackPieces: opts.trackCount !== undefined ? opts.trackCount : isRoad ? 1 : 0,
    physicalAccessoryPieces: opts.accessoryCount !== undefined ? opts.accessoryCount : isRoad ? 0 : 1,
    geometry,
    preview: {
      status: geometry ? geometry.status : 'illustrative-only',
      representation: opts.representation || 'top-view',
      bounds: v.bounds,
      units: geometry ? 'mm' : 'illustrative-coordinate-units',
      connectorArtwork: 'Schematic moulded tabs and rail contacts, excluded from usable surface measurements.',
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
      note: 'Maintain slot and endpoint ordering when reversing or reflecting.',
    },
    evidence: {
      sources: opts.sources || ['intro', 'radii', 'page05', 'page06', 'page07'],
      identity: 'published',
      geometry: geometry ? geometry.status : 'unresolved',
      missing: geometry
        ? [
            'Exact connector geometry and mould tolerances',
            ...(isRoad
              ? ['Independent slot offsets from road edges']
              : opts.geometryStatus
                ? ['Curve-specific border width confirmation']
                : []),
          ]
        : ['Full occupied outline and connection coordinates', ...(isRoad ? ['Exact internal slot routes'] : [])],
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
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x - 22} ${y - 22} ${w + 44} ${h + 44}" role="img"><title>${E(name)}</title><desc>${E(geometry ? 'Nominal model from documented dimensions and labelled inferences.' : 'Identification artwork only. SVG coordinates do not establish measurements.')}</desc>${grain}${v.body}</svg>`
  );
  if (opts.product !== false)
    product(
      opts.sku || id,
      name,
      [{ pieceId: p.id, quantity: opts.qty ?? null }],
      opts.sources || ['page06', 'page07'],
      opts.productNotes || [
        'Retail package quantity not established by the inspected manufacturer panel; null is unknown, not zero.',
      ]
    );
  return p;
}
function product(sku: string, name: string, contents: ProductComponent[], sourceIds: string[], notes: string[] = []) {
  products.push({ sku, name, contents, sourceIds, notes });
}
const component = (id: string, q: number): ProductComponent => ({ pieceId: 'scaleauto:' + id, quantity: q });
for (const [id, L, width, name, grid, custom] of [
  ['SC-10001', 400, W, 'Standard straight'],
  ['SC-10005', 200, W, 'Half straight'],
  ['SC-10006', 100, W, 'Quarter straight'],
  ['SC-10021', 50, W, 'Short straight'],
  ['SC-10020', 400, 100, 'Single-lane straight'],
  ['SC-10001C', 400, W, 'Starting-grid straight', true],
  ['SC-10001D', 400, W, 'Personalised starting-grid straight', true, true],
] as [string, number, number, string, boolean?, boolean?][]) {
  const p = { type: 'straight', lengthMm: L, widthMm: width, laneCount: width === 100 ? 1 : 2, laneSpacingMm: S };
  add(id, `${name} · ${L} mm`, 'Straights', road(p, grid, custom), {
    params: p,
    dimensions: { lengthMm: L, widthMm: width },
    sources: ['intro', 'radii', 'page04', 'page06', 'page07'],
    notes: [
      ...(grid
        ? [
            'Printed grid and branding placement are illustrative. Manufacturer panel abbreviates this SKU as SC-1001c / SC-1000d; normalized five-digit base used here.',
          ]
        : []),
      ...(custom ? ['Green panel represents user-supplied printing, not a supplied sponsor logo.'] : []),
      ...(id === 'SC-10005'
        ? [
            'Panel 07 mislabels the 200 mm road as SC-10105, which also identifies an R2 border. Panel 04 unambiguously assigns the road SC-10005.',
          ]
        : []),
      'Slot offsets are centred at 50 / 150 mm for two lanes, or 50 mm for one lane.',
    ],
  });
}
for (const [id, r, a] of [
  ['SC-10008', 1, 45],
  ['SC-10007', 2, 45],
  ['SC-10013', 2, 22.5],
  ['SC-10009', 3, 45],
  ['SC-10014', 3, 22.5],
  ['SC-10010', 4, 22.5],
  ['SC-10015', 5, 22.5],
  ['SC-10016', 6, 22.5],
] as [string, number, number][]) {
  const p = { type: 'curve', innerRadiusMm: 50 + (r - 1) * W, widthMm: W, angleDeg: a, laneCount: 2, laneSpacingMm: S };
  add(id, `R${r} curve · ${a}°`, 'Curves', road(p), {
    params: p,
    dimensions: { innerRadiusMm: p.innerRadiusMm, outerRadiusMm: p.innerRadiusMm + W, angleDeg: a },
    notes: [
      'Road radius boundaries and 200 mm width follow the manufacturer comparison drawing; slots use centred 100 mm spacing.',
    ],
  });
}
for (const [id, r, a, side] of [
  ['SC-10101', 1, 45, 'inner'],
  ['SC-10102', 1, 45, 'outer'],
  ['SC-10105', 2, 45, 'inner'],
  ['SC-10106', 2, 22.5, 'inner'],
  ['SC-10107', 2, 22.5, 'outer'],
  ['SC-10108', 3, 22.5, 'inner'],
  ['SC-10109', 3, 22.5, 'outer'],
  ['SC-10110', 4, 22.5, 'inner'],
  ['SC-10111', 4, 11.25, 'outer'],
  ['SC-10112', 5, 11.25, 'inner'],
  ['SC-10113', 5, 11.25, 'outer'],
  ['SC-10114', 6, 11.25, 'inner'],
  ['SC-10115', 6, 11.25, 'outer'],
] as [string, number, number, 'inner' | 'outer'][]) {
  const roadInner = 50 + (r - 1) * W,
    ri = side === 'inner' ? roadInner - B : roadInner + W,
    p = { type: 'curve-border', innerRadiusMm: ri, widthMm: B, angleDeg: a, side };
  add(id, `R${r} ${side} border · ${a}°`, 'Curve borders', border(p), {
    params: p,
    geometryStatus: 'nominal-border-width-inferred',
    dimensions: { angleDeg: a },
    sources: ['intro', 'page05', 'page07'],
    notes: [
      'Angle and matching radius family are published. 48 mm curve-border width is inferred from the dimensioned straight border; exact curve outline is unverified.',
      'Plain grey surface follows product photos; red/white kerbs appear in schematic drawings only.',
    ],
    extra: {
      attachment: {
        type: 'curve-edge',
        radiusFamily: r,
        side,
        radiusMm: side === 'inner' ? roadInner : roadInner + W,
        angleDeg: a,
      },
    },
  });
}
for (const [id, custom] of [
  ['SC-10116', false],
  ['SC-10116C', true],
] as [string, boolean][]) {
  const p: SF.PieceParameters = { type: 'straight-border', lengthMm: 200, widthMm: B, side: 'outer' };
  add(
    id,
    custom ? 'Personalised straight border · 200 mm' : 'Straight border · 200 mm',
    'Straight borders',
    border(p, custom),
    {
      params: p,
      sources: ['intro', 'page05', 'page07'],
      dimensions: { lengthMm: 200, widthMm: 48 },
      notes: [
        custom
          ? 'Illustrative custom graphic panel; no sponsor artwork supplied.'
          : 'Plain grey shoulder without painted kerbs, following the product photograph.',
      ],
      extra: { attachment: { type: 'road-edge', lengthMm: 200 } },
    }
  );
}
for (const hand of ['left', 'right']) {
  let body = surface('M 0 0 H 100 V 48 Q 12 48 0 0 Z');
  if (hand === 'right') body = `<g transform="translate(100 0) scale(-1 1)">${body}</g>`;
  add(
    'SC-10117-' + hand,
    `Closing border · ${hand}`,
    'End borders',
    { body, bounds: [0, 0, 100, 48] },
    {
      product: false,
      sku: 'SC-10117',
      sources: ['intro', 'page05', 'page07'],
      dimensions: { lengthMm: 100, widthMm: 48 },
      mirror: { mode: 'counterpart', pieceId: 'scaleauto:SC-10117-' + (hand === 'left' ? 'right' : 'left') },
      notes: ['Published bounding dimensions retained. Rounded profile and attachment details are illustrative.'],
    }
  );
}
product(
  'SC-10117',
  'Closing straight borders',
  [component('SC-10117-left', 3), component('SC-10117-right', 3)],
  ['page07']
);
let power = straight();
power.body += P('M 150 200 H 250 V 231 H 150 Z', '#77817d', '#abb1ae') + rect(162, 214, 76, 8, '#4e5753');
for (const x of [170, 194, 218]) power.body += rect(x, 216, 8, 5, '#1c2420');
power.bounds = [0, 0, 400, 231];
add('SC-10002', 'Connection straight · 400 mm', 'Power and special track', power, {
  sources: ['page04', 'page06'],
  dimensions: { roadLengthMm: 400, roadWidthMm: 200 },
  notes: [
    'Grey side connection housing shown in catalogue. Full occupied housing footprint and socket locations are not dimensioned.',
  ],
});
let adapter = straight(200);
adapter.body +=
  rect(-20, 37, 20, 14, '#656e69', '#a0a7a4', 2) +
  rect(-20, 93, 20, 14, '#656e69', '#a0a7a4', 2) +
  rect(-20, 151, 20, 14, '#656e69', '#a0a7a4', 2);
add('SC-10011', 'German-system adapter · 200 mm', 'Power and special track', adapter, {
  qty: 2,
  productNotes: [],
  sources: ['intro', 'page05', 'page07'],
  dimensions: { lengthMm: 200, scaleautoWidthMm: 200 },
  notes: [
    'Manufacturer specifies two adapter sections. Foreign-end slot offsets and connector outline remain unresolved.',
  ],
  extra: { endpointSystems: ['scaleauto-pro-track', 'german-1-24-system-unresolved'] },
});
for (const [id, digital] of [
  ['SC-10017', true],
  ['SC-10018', false],
] as [string, boolean][]) {
  const g = G.derive({ type: 'straight', lengthMm: 800, widthMm: W, laneCount: 2, laneSpacingMm: S });
  let body = surface(g.outlineSvgPath) + tabs(g, W);
  if (digital) for (const y of [50, 150]) body += rail(`M 0 ${y} H 800`);
  body +=
    rail('M 0 50 H 80 L 720 150 H 800') +
    rail('M 0 150 H 80 L 720 50 H 800') +
    P('M 400 0 V 200', 'none', '#4d5752', 1.2);
  if (digital) for (const y of [50, 150]) body += rect(66, y - 5, 7, 10, '#222a26');
  add(
    id,
    `${digital ? 'Digital lane changer' : 'Passive crossover'} · 800 mm`,
    'Lane changes and pit lane',
    { body, bounds: [0, 0, 800, 200] },
    {
      kind: 'assembly',
      trackCount: 2,
      sources: ['page06'],
      dimensions: { lengthMm: 800, widthMm: 200 },
      systems: [digital ? 'scaleauto-digital-hardware-unresolved' : 'scaleauto-analogue'],
      mirror: digital ? { mode: 'forbidden', reason: 'Sensor and flipper orientation must be preserved.' } : undefined,
      notes: [
        'Two-section form shown by manufacturer. Slot transitions are diagrammatic; lane lengths are unresolved.',
        'Catalogue listing does not establish availability or installed digital electronics.',
      ],
    }
  );
}
let pitBody =
  surface('M 0 0 H 1600 V 200 L 950 300 H 650 L 0 200 Z') +
  rail('M 0 50 H 1600') +
  rail('M 0 150 H 1600') +
  rail('M 80 150 L 650 250 H 950 L 1520 150');
for (const x of [400, 800, 1200]) pitBody += P(`M ${x} 0 V ${x === 800 ? 300 : 262}`, 'none', '#4e5753', 1.5);
pitBody +=
  P('M 0 200 L 650 300 H 950 L 1600 200', 'none', '#eceee5', 24) +
  P('M 0 200 L 650 300 H 950 L 1600 200', 'none', '#cc3d39', 24, 'stroke-dasharray="25 25"');
add(
  'SC-10019',
  'Digital pit-lane assembly · 1600 mm',
  'Lane changes and pit lane',
  { body: pitBody, bounds: [0, 0, 1600, 312] },
  {
    kind: 'assembly',
    trackCount: null,
    accessoryCount: null,
    sources: ['page06'],
    dimensions: { lengthMm: 1600 },
    systems: ['scaleauto-digital-hardware-unresolved'],
    mirror: {
      mode: 'forbidden',
      reason: 'Directional pit entry/exit and digital hardware; no opposite-hand SKU verified.',
    },
    notes: [
      'Four-section diagram with an extra pit route. Road split, component inventory, widening and border geometry are unresolved.',
      'Red/white boundary follows this specific manufacturer pit schematic. Catalogue illustration only; release status and electronics not verified.',
    ],
  }
);
for (const [type, id] of [
  [1, 'SC-10120'],
  [2, 'SC-10121'],
  [3, 'SC-10122'],
] as [number, string][]) {
  for (const [colour, fill] of [
    ['white', '#e2e5d7'],
    ['red', '#cd3433'],
  ]) {
    let body = '';
    const height = type * 11;
    for (const x of [18, 88, 158]) body += rect(x, 0, 7, height + 17, fill, '#5c6660', 1);
    for (let i = 0; i < type; i++) body += rect(0, i * 11, 200, 8, fill, '#7b8279', 2);
    add(
      id + '-' + colour,
      `Type ${type} guardrail · ${colour}`,
      'Accessories',
      { body, bounds: [0, 0, 200, height + 17] },
      {
        sku: id,
        product: false,
        representation: 'side-view-identification',
        sources: ['page04', 'page07'],
        dimensions: type === 2 ? { lengthMm: 200 } : {},
        notes: [
          `${type} horizontal rail${type > 1 ? 's' : ''}, following the product picture. Separate red and white variants. Installed envelope and height unresolved.`,
          type === 2
            ? '200 mm length stated in set contents.'
            : 'Illustrative length; no independent dimension found for this guardrail type.',
        ],
      }
    );
  }
  product(id, `Type ${type} guardrails`, [component(id + '-white', 5), component(id + '-red', 5)], ['page07']);
}
for (const [colour, fill] of [
  ['orange', '#eb781a'],
  ['white', '#d9ded1'],
]) {
  const body =
    P('M 0 10 Q 0 0 12 0 H 82 Q 94 0 94 10 Q 94 20 82 20 H 12 Q 0 20 0 10 Z', fill, '#8b9488', 1) +
    `<circle cx="10" cy="10" r="5" fill="#3c453f"/><circle cx="84" cy="10" r="5" fill="#3c453f"/>`;
  add(
    'SC-10118-' + colour,
    `Track-fixing link · ${colour}`,
    'Accessories',
    { body, bounds: [0, 0, 94, 20] },
    {
      sku: 'SC-10118',
      product: false,
      representation: 'underside-hardware-identification',
      sources: ['page08'],
      notes: ['Two-eye fixing link shown under the track. Symbol size is illustrative; adds no road length.'],
    }
  );
}
product(
  'SC-10118',
  'Track fixing links',
  [component('SC-10118-orange', 15), component('SC-10118-white', 5)],
  ['page08']
);
product(
  'SC-10118BP',
  'Bulk track fixing links',
  [component('SC-10118-orange', 400), component('SC-10118-white', 100)],
  ['page08'],
  ['Manufacturer specifies 500 units, 80% orange / 20% white.']
);
const metalBody = P('M 0 12 L 48 0 V 35 L 30 48 V 22 L 18 25 V 53 L 0 58 Z', '#b8b8a6', '#e2e1d1', 2);
for (const [id, name, note] of [
  ['SC-10119', 'Wall-fixing metal clip', 'Holds a separate plastic wall at the track edge.'],
  ['SC-10130', 'Track-connection metal clip', 'Underside fastener connecting track sections.'],
  [
    'SC-10131',
    'Power-boost metal contact',
    'Electrical contact for track power feeds; not an additional road section.',
  ],
]) {
  let body = metalBody;
  if (id === 'SC-10130') body = P('M 0 12 L 50 0 V 13 L 12 25 V 45 L 50 33 V 46 L 0 58 Z', '#9ca69f', '#e2e5dc', 2);
  if (id === 'SC-10131') body = P('M 0 55 L 18 40 L 26 15 L 50 0 M 18 40 L 36 40 L 50 55', 'none', '#b3bcb8', 6);
  add(
    id,
    name,
    'Accessories',
    { body, bounds: [0, 0, 52, 60] },
    {
      qty: 10,
      productNotes: [],
      representation: 'hardware-identification',
      sources: ['page08'],
      notes: [note, 'Shape and size are schematic.'],
    }
  );
  product(id + 'BP', 'Bulk ' + name.toLowerCase(), [component(id, 50)], ['page08']);
}
let wall = P('M 0 70 Q 150 -15 350 35 V 65 Q 150 15 0 100 Z', '#e4e9e5', '#a9b4ad', 1.5);
for (const x of [45, 150, 255]) wall += `<g transform="translate(${x} 60) scale(.35)">${metalBody}</g>`;
add(
  'SC-10119C',
  'Plastic wall with metal clips',
  'Accessories',
  { body: wall, bounds: [0, 0, 350, 100] },
  {
    kind: 'accessory-set',
    accessoryCount: null,
    representation: 'perspective-identification',
    sources: ['page08'],
    notes: [
      'Flexible white wall and metal mounts. Catalogue says 15 units without an unambiguous wall/clip allocation; component inventory remains unknown.',
      'Length, height and installed footprint are not published in the inspected panel.',
    ],
    productNotes: ['Caption: 15 units. Allocation among wall sections and clips is unresolved.'],
  }
);
const pack = {
  format: 'slotforge.track-pack',
  formatVersion: '0.1-draft',
  id: 'slotforge.scaleauto-pro-track',
  version: '0.1.0-design',
  title: 'ScaleAuto Pro Track',
  manufacturer: 'ScaleAuto',
  date: '2026-10-29',
  units: 'mm',
  status: 'first-design-pack-published-nominal-and-illustrative',
  runtime: { containsExecutableCode: false, importerImplemented: false },
  scope: {
    basis:
      'Track, borders and mounting accessories depicted on the current official Pro Track catalogue panels, reviewed October 2026.',
    excluded: [
      'Complete starter-set layouts and their non-track electronics',
      'Surface paint marker SC-10132',
      'Unidentified R1 22.5-degree pieces shown in the dimension diagram without mapped catalogue SKUs',
      'Custom sponsor graphics; generic graphic placeholders are supplied',
    ],
    availability:
      'Includes catalogue-announced special pieces. Listing is not proof of retail availability, installed digital hardware or compatibility with a particular digital protocol.',
  },
  defaults: {
    trackWidthMm: 200,
    laneSpacingMm: 100,
    singleLaneWidthMm: 100,
    straightBorderWidthMm: 48,
    nominalCurveBorderWidthMm: 48,
    slotOffsetsMm: [50, 150],
    status: 'published-road-dimensions-derived-slot-offsets',
    note: 'Road width, lane spacing and radius boundaries are published. Centred slot offsets are derived. 48 mm is explicitly shown for straight borders; its application to curve borders is an assumption.',
  },
  visualStyle: {
    road: 'Medium grey with a slight green cast and subtle surface texture, plain without centre dashes',
    borders: 'Plain matching grey based on product photographs; custom-print border is a separate variant',
    rails: 'Paired silver rails with dark slots; moulded tabs and silver contact tips',
    accessories: 'Separate red/white guardrail types, orange/white fixing links, metal clips and white flexible wall',
    basis: 'Official catalogue photographs and diagrams. Original SVG drawings, not reproduced product images.',
  },
  sources,
  pieces,
  products,
  sourceIssues: [
    {
      field: 'SC-10005 identity',
      detail:
        'Panel 07 labels its 200 mm road SC-10105, also used there for an R2 inner border. Panel 04 and the starter-set inventory identify the road as SC-10005; the latter is used.',
    },
    {
      field: 'SC-10001C / SC-10001D identity',
      detail:
        'Panel 06 shortens/mistypes the base codes as SC-1001c / SC-1000d. Normalized to the SC-10001 straight family, with letter suffixes; confirm commercial SKU before ordering.',
    },
    {
      field: 'Border colouring',
      detail:
        'Overview geometry has red/white kerbs, but standard product photographs show plain grey mouldings. Artwork follows product photographs; pit schematic and custom-print variants are separately labelled.',
    },
    {
      field: 'R1 half-angle pieces',
      detail:
        'Diagram items 25–27 have no unambiguous product-code mapping in the inspected panels and are excluded rather than assigned invented SKUs.',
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
    'Confirm curve border widths and R1 inner-border outline',
    'Document connector geometry and manufacturing tolerances',
    'Document adapter endpoints, powerbase footprint and special slot routes',
    'Verify special-product release status and digital hardware',
    'Resolve unmapped half-angle R1 pieces, printed-piece SKUs and unspecified retail counts',
  ],
};
const Approx: typeof import('./approximate.ts') = require('./approximate.ts');
Approx.apply(pack, art, root, id => id.slice(10), grain);
fs.writeFileSync(path.join(root, 'pack.json'), JSON.stringify(pack, null, 2));
const counts = {
  drawingCount: pieces.length,
  productCount: products.length,
  roadGeometryCount: pieces.filter(p => p.capabilities.nominalLaneLength).length,
  borderGeometryCount: pieces.filter(p => p.capabilities.nominalBorderFit).length,
};
fs.writeFileSync(
  path.join(root, 'coverage.json'),
  JSON.stringify(
    { scope: pack.scope, ...counts, coveredProductSkus: products.map(p => p.sku), unresolved: pack.outstanding },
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
    k = Math.min(w / (bw + 44), h / (bh + 44));
  return `<g transform="translate(${x + (w - bw * k) / 2} ${y + (h - bh * k) / 2}) scale(${k}) translate(${-bx} ${-by})">${v.body}</g>`;
}
let board =
  rect(0, 0, 1500, 1080, '#171b21') +
  rect(0, 0, 1500, 64, '#222831') +
  text(28, 41, 'SlotForge Circuit', 22) +
  text(1090, 40, 'TRACK PACKS / SCALEAUTO', 15) +
  text(28, 120, 'ScaleAuto Pro Track', 34) +
  text(
    28,
    153,
    `${pieces.length} original vector drawings · 100 mm lane spacing · six nesting radius families`,
    17,
    '#98a0ab'
  );
const featured = [
  ['SC-10001', 'Grey Pro Track straights', '200 mm wide · plain road surface'],
  ['SC-10009', 'Six curve radius families', 'R1–R6 · 100 mm slot spacing'],
  ['SC-10109', 'Matching grey borders', 'Plain mouldings · no printed kerbs'],
  ['SC-10001C', 'Starting-grid straight', 'Checker line · staggered grid markings'],
  ['SC-10017', 'Digital lane changer', '800 mm · catalogue schematic'],
  ['SC-10019', 'Pit-lane assembly', '1600 mm · footprint unresolved'],
  ['SC-10011', 'German-system adapter', '200 mm · endpoints unresolved'],
  ['SC-10121-red', 'Three guardrail types', 'Separate red / white accessories'],
  ['SC-10118-orange', 'Underside fixing links', 'Orange / white mounting hardware'],
];
for (let i = 0; i < featured.length; i++) {
  const [id, title, sub] = featured[i],
    x = 28 + (i % 3) * 490,
    y = 182 + Math.floor(i / 3) * 270,
    p = pieces.find(p => p.id === 'scaleauto:' + id)!;
  board +=
    rect(x, y, 474, 252, '#222831', '#343b47', 8) +
    text(x + 18, y + 31, title, 20) +
    text(x + 18, y + 56, sub, 14, '#98a0ab') +
    fit(art.get(id)!, x + 20, y + 76, 434, 133) +
    text(
      x + 18,
      y + 232,
      p.manufacturerSku +
        ' · ' +
        (p.geometry
          ? p.geometry.status.startsWith('nominal')
            ? 'Nominal model'
            : 'Published dimension model'
          : 'Illustration'),
      12,
      '#e5c66f'
    );
}
board += text(
  28,
  1030,
  'Curve-border widths are inferred. Special-piece drawings and catalogue inclusion do not establish exact fit or availability.',
  15,
  '#98a0ab'
);
fs.writeFileSync(
  path.join(root, 'overview.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="1080">${grain}${board}</svg>`
);
const ch = Math.ceil(pieces.length / 5) * 220 + 70;
let contact =
  rect(0, 0, 1400, ch, '#171b21') + text(20, 35, 'SCALEAUTO PRO TRACK · complete artwork contact sheet', 23);
pieces.forEach((p, i) => {
  const x = 15 + (i % 5) * 278,
    y = 60 + Math.floor(i / 5) * 220;
  contact +=
    rect(x, y, 266, 208, '#222831', '#343b47', 8) +
    fit(art.get(p.id.slice(10))!, x + 10, y + 10, 246, 145) +
    text(x + 12, y + 178, p.id.slice(10), 14) +
    text(x + 12, y + 198, p.category, 12, '#98a0ab');
});
fs.writeFileSync(
  path.join(root, 'contact-sheet.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="${ch}">${grain}${contact}</svg>`
);
const groups = [...new Set(pieces.map(p => p.category))];
const cards = (g: string) =>
  pieces
    .filter(p => p.category === g)
    .map(
      p =>
        `<article class="card"><div class="art"><img src="${p.asset}" alt="${E(p.name)}"></div><h3>${E(p.name)}</h3><p class="meta">${p.manufacturerSku} · ${p.geometry ? (p.geometry.status.startsWith('nominal') ? 'Nominal border model' : 'Published dimension model') : 'Illustration only'}</p><p>${E(p.notes.join(' '))}</p><a href="${p.asset}">Open SVG</a> · <a href="#${p.id}">Definition</a></article>`
    )
    .join('');
const css =
  'main{max-width:1500px;margin:auto;padding:24px}a{color:#75b6df}nav a{padding:8px 12px;color:var(--ink);text-decoration:none}nav .selected{border-bottom:3px solid var(--accent)}h2{font-size:24px;margin:0 0 12px}h3{font-size:17px;margin:12px 0 8px}p{color:var(--muted);line-height:1.6}.card{padding:18px;background:var(--panel);border:1px solid var(--line);border-radius:8px}.gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px}.art{height:170px;background:var(--bg);border-radius:6px;padding:14px}.art img{width:100%;height:100%;object-fit:contain}.meta{color:#dfc57b;font-size:13px}.hero{width:100%;height:auto}section{margin:28px 0}.notice{border-left:3px solid #dfc57b}.toc{display:flex;flex-wrap:wrap;gap:18px}details{margin:8px 0;border:1px solid var(--line);border-radius:6px;padding:12px}summary{cursor:pointer}pre{white-space:pre-wrap;word-break:break-word;font-size:12px}.stats{display:flex;gap:32px;flex-wrap:wrap}.stat strong{display:block;font-size:32px}li{margin:8px 0}@media(max-width:650px){header{flex-wrap:wrap}main{padding:12px}}@media print{body{background:white;color:black}.card{background:white;box-shadow:none}.art{background:#eee}header,nav,.toc,details{display:none}p{color:#333}.gallery{grid-template-columns:repeat(2,1fr)}article{break-inside:avoid}}';
fs.writeFileSync(
  path.join(root, 'index.html'),
  `<!doctype html><html lang="en" data-theme="dark"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SlotForge Circuit · ScaleAuto Pro Track Pack</title><link rel="stylesheet" href="slotforge-reference.css"><style>${css}</style><header><h1>SlotForge Circuit</h1><nav><a href="../index.html">Track Packs</a><a class="selected" href="#overview">ScaleAuto</a></nav></header><main><section id="overview"><h2>ScaleAuto Pro Track</h2><p>1:32 and 1:24 track · original vector artwork · design draft 0.1.0</p><div class="stats"><div class="stat"><strong>${pieces.length}</strong>Drawings</div><div class="stat"><strong>${products.length}</strong>Product definitions</div><div class="stat"><strong>100 mm</strong>Published lane spacing</div></div></section><img class="hero" src="overview.svg" alt="ScaleAuto design overview"><section class="card notice"><h2>Grey track with its own geometry</h2><p>Medium-grey roadway and plain matching borders follow the manufacturer product photographs. Separate red and white guardrails come in three heights. Grid markings, customised print options and orange/white underside fixing links have their own drawings.</p><p>The published road is 200 mm wide, with 100 mm slot spacing and six radius families. Centred slot offsets are derived. Straight borders are dimensioned at 48 mm wide; curve borders use 48 mm as an explicit assumption. Exact connectors, tolerances and special-piece footprints remain unresolved.</p><p>${counts.roadGeometryCount} road models and ${counts.borderGeometryCount} border models are included. Illustrative special sections have no usable snapping or lane-length model. These are design assets; no editor or importer has been implemented.</p></section><section><h2>Catalogue</h2><div class="toc">${groups.map(g => `<a href="#${g.replaceAll(' ', '-')}">${g}</a>`).join('')}</div></section>${groups.map(g => `<section id="${g.replaceAll(' ', '-')}"><h2>${g}</h2><div class="gallery">${cards(g)}</div></section>`).join('')}<section class="card notice"><h2>Source issues retained</h2><ul>${pack.sourceIssues.map(i => `<li><strong>${E(i.field)}:</strong> ${E(i.detail)}</li>`).join('')}</ul><p>Digital and pit pieces are catalogue-listed designs; availability and fitted electronics are not established. Unknown retail quantities stay unknown. Complete starter sets, the paint marker and unidentified half-angle R1 parts are outside this first pack.</p></section><section class="card"><h2>Sources and data</h2><ul>${sources.map(s => `<li><a href="${s.url}">${E(s.title)}</a>${s.note ? ' — ' + E(s.note) : ''}</li>`).join('')}</ul><p><a href="pack.json">Track Pack data</a> · <a href="coverage.json">Coverage</a> · <a href="validation.json">Validation</a> · <a href="contact-sheet.png">All drawings</a></p></section><section><h2>Piece definitions</h2>${pieces.map(p => `<details id="${p.id}"><summary>${p.manufacturerSku} · ${E(p.name)}</summary><pre>${E(JSON.stringify(p, null, 2))}</pre></details>`).join('')}</section></main></html>`
);
fs.writeFileSync(
  path.join(root, 'README.txt'),
  `ScaleAuto Pro Track — design draft 0.1.0\n\nOpen index.html. ${pieces.length} SVG drawings, ${products.length} product definitions,\n${counts.roadGeometryCount} road models and ${counts.borderGeometryCount} border models.\n\nPublished road: 200 mm wide, 100 mm slot spacing, six nested radii.\nCentred slot offsets are derived. Straight borders: 48 mm wide; applying this\nwidth to curves is an explicit assumption. All exact-fit capabilities are off.\n\nPlain grey track/borders follow photos, not the coloured schematic kerbs.\nSpecial routes, housings, adapters and hardware are identification drawings\nwith unresolved full footprints. No lane lengths are inferred from those SVGs.\nUnknown purchase quantities and assembly counts are null.\n\nSee sourceIssues and outstanding in pack.json for catalogue typos, half-angle\nR1 exclusions, SKU normalisation and digital availability caveats. Sources\nare current manufacturer catalogue panels, inspected visually.\n\nRebuild: node track-packs/tools/build-scaleauto.cts\nValidate: node track-packs/tools/validate-scaleauto.cts\nDesign/research only: no app or installed plugin runtime.\n`
);
console.log(JSON.stringify(counts));

require('./navigation.cts')(root);
