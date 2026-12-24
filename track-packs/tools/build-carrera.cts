import type { PackPiece, PieceOptions, Product, ProductComponent, Source, SourceRef } from './pack-types.d.ts';
// Produces a source-backed catalogue and SVG design pack, not a track-builder app.
const fs = require('node:fs'),
  path = require('node:path');
const G: typeof import('./geometry.ts') = require('./geometry.ts');
const root = path.resolve(__dirname, '../carrera-evolution-digital');
fs.mkdirSync(path.join(root, 'assets'), { recursive: true });
/** Carrera drawings keep the geometry module's `boundsMm` name. */
type Visual = { body: string; boundsMm: number[] };
const pieces: PackPiece<SourceRef>[] = [],
  products: Product[] = [],
  art = new Map<string, Visual>();
const C = { bg: '#171b21', panel: '#222831', ink: '#e8e6e1', muted: '#98a0ab', line: '#343b47', accent: '#e5484d' };
const sources: Source[] = [
  {
    id: 'carrera-2024',
    title: 'Carrera 2024 international manufacturer catalogue',
    url: 'https://com.cqe.cz/db/downloads/397_carrera_carrerarc_katalog_2024_de_en.pdf',
    localReference: '../../research/carrera/catalogue-2024.pdf',
    pages: [87, 88, 89, 90, 94, 95, 97, 98, 99],
    kind: 'manufacturer-catalogue',
  },
  {
    id: 'carrera-2025',
    title: 'Carrera 2025 Czech catalogue',
    url: 'https://www.toy.cz/db/downloads/416_carrera_katalog_2025_cz_web.indd.pdf',
    kind: 'manufacturer-catalogue',
    note: 'Supplementary published listing; not a claim of exhaustive 2026 stock availability.',
  },
  {
    id: 'carrera-2013',
    title: 'Carrera 2013 catalogue — legacy sections',
    url: 'https://www.carreraclub.com/fileadmin/user_upload/downloads/Carrera_Catalogue_ROW_2013_screen.pdf',
    kind: 'manufacturer-catalogue',
  },
  {
    id: 'pit-manual',
    title: 'Carrera 30356 assembly instructions',
    url: 'https://www.myracer.de/media/STA_BA_30356_PitLane_A5_small_06.pdf',
    kind: 'manufacturer-manual',
  },
  {
    id: 'power-20515',
    title: 'Carrera Evolution connecting section',
    url: 'https://carrera-revell-toys.com/carrera/product/20020515-evolution-connecting-section',
    kind: 'manufacturer-product',
  },
  {
    id: 'timing-style',
    title: 'SlotForge Timing theme and components',
    url: 'https://github.com/theDutchmanJames/SlotForgeTiming/blob/main/renderer/styles.css',
    kind: 'design-reference',
  },
];
const systems = ['evolution', 'digital-132', 'digital-124'],
  digital = ['digital-132', 'digital-124'];
// Road, slot spacing and border in mm: rulers on real straights give 198 and 198.5 mm.
const W = 198,
  S = 99,
  B = 99;
const rect = (x: number, y: number, w: number, h: number, fill = '#242425', stroke = '#686b70', rx = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" rx="${rx}"/>`;
const label = (x: number, y: number, s: string | number, size = 14, color = '#e8e6e1') =>
  `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-family="Segoe UI,sans-serif">${G.attrs(s)}</text>`;
const line = (x1: number, y1: number, x2: number, y2: number, color = '#343b47', w = 1) =>
  `<path d="M ${x1} ${y1} L ${x2} ${y2}" stroke="${color}" stroke-width="${w}"/>`;
const bodyPath = (d: string) => G.path(d, 'url(#grain)', '#686b70');
const trans = (s: string, x: number, y: number) => `<g transform="translate(${x} ${y})">${s}</g>`;
const mirror = (s: string, h: number) => `<g transform="translate(0 ${h}) scale(1 -1)">${s}</g>`;
function straight(L = 345, w = W, count = 2) {
  return G.render({ type: 'straight', lengthMm: L, widthMm: w, laneCount: count, laneSpacingMm: S });
}
function curve(r = W, a = 60) {
  return G.render({ type: 'curve', innerRadiusMm: r, widthMm: W, angleDeg: a, laneCount: 2, laneSpacingMm: S });
}
function sensor(x: number, y: number) {
  return `<circle cx="${x}" cy="${y}" r="7" fill="#101318" stroke="#688696"/><circle cx="${x}" cy="${y}" r="2.5" fill="#5294bd"/>`;
}
function finish(L = 345) {
  let s = '';
  for (let y = 0; y < W; y += 20)
    for (let x = 0; x < 2; x++)
      s += rect(L * 0.57 + x * 20, y, 20, 20, (x + y / 20) % 2 ? '#e8e6e1' : '#242425', 'none');
  return s;
}
function add(id: string, name: string, group: string, visual: Visual, opts: PieceOptions<SourceRef> = {}) {
  const sku = opts.sku ?? id.split('-')[0],
    entry = {
      id: 'carrera:' + id,
      revision: 1,
      name,
      category: group,
      manufacturerSku: '200' + sku,
      systems: opts.systems ?? systems,
      kind: opts.kind ?? 'piece',
      physicalTrackPieces: opts.trackCount ?? (group.includes('border') || group === 'Trackside' ? 0 : 1),
      physicalAccessoryPieces: opts.accessoryCount ?? (group.includes('border') ? 1 : 0),
      asset: `assets/${id}.svg`,
      geometry: opts.geometry ?? null,
      preview: { units: 'mm', status: opts.geometry ? 'nominal-model' : 'illustrative-only', bounds: visual.boundsMm },
      capabilities: {
        preview: true,
        exactFit: false,
        nominalSnap: !!opts.geometry,
        nominalLaneLength: !!opts.geometry && !opts.geometry.template.endsWith('border'),
        banking: false,
      },
      mirror: opts.mirror ?? {
        mode: group === 'Trackside' ? 'forbidden' : 'reorient-same-piece',
        laneMapping: 'reverse endpoint/lane order where applicable',
      },
      evidence: {
        identity: 'documented',
        geometry: opts.geometry ? 'nominal-derived' : 'not-dimensioned',
        sources: opts.sources ?? [{ id: 'carrera-2024', page: opts.page ?? 90 }],
        missing: opts.geometry
          ? ['Exact mould dimensions and tolerances', 'Connector teeth and mating depth']
          : ['Exact outline, connector coordinates and lane paths'],
      },
      notes: opts.notes ?? [],
      ...opts.extra,
    };
  if (opts.kind === 'assembly' && !Number.isInteger(opts.trackCount))
    throw Error('Assembly needs an explicit track count: ' + id);
  pieces.push(entry);
  art.set(entry.id, visual);
  fs.writeFileSync(
    path.join(root, entry.asset),
    G.svg(
      visual.body,
      visual.boundsMm,
      name,
      entry.preview.status === 'illustrative-only'
        ? 'Illustrative catalogue drawing. Not usable for snapping, dimensions or lane lengths.'
        : 'Generated on a 198 mm track / 99 mm lane-spacing grid. Not verified mould geometry.'
    )
  );
  return entry;
}
function regular(
  id: string,
  name: string,
  group: string,
  params: SF.PieceParameters,
  opts: PieceOptions<SourceRef> = {}
) {
  const v = G.render(params),
    { body, ...derived } = v;
  return add(id, name, group, v, {
    ...opts,
    geometry: {
      template: params.type,
      parameters: params,
      derived,
      status: 'nominal-derived',
      parameterEvidence: params.type.includes('curve')
        ? 'Manufacturer angle and nominal radial family; width and lane spacing inferred for nominal grid.'
        : 'Manufacturer length where recorded; width and lane spacing inferred for nominal grid.',
    },
  });
}
function product(sku: string, name: string, contents: ProductComponent[], sourcePage = 88, notes: string[] = []) {
  products.push({ sku: '200' + sku, name, contents, source: { id: 'carrera-2024', page: sourcePage }, notes });
}
const component = (id: string, quantity: number | null): ProductComponent => ({ pieceId: 'carrera:' + id, quantity });
for (const [id, n, L, bid, qty] of [
  ['20509', 'Standard straight', 345, '20560', 4],
  ['20611', 'One-third straight', 115, '20588', 2],
  ['20612', 'Quarter straight', 86, '20589', 2],
] as [string, string, number, string, number][]) {
  regular(
    id,
    n,
    'Flat track',
    { type: 'straight', lengthMm: L, widthMm: W, laneCount: 2, laneSpacingMm: S },
    { page: 88, notes: id === '20612' ? ['Published length is 86 mm; do not silently replace with 86.25 mm.'] : [] }
  );
  regular(
    bid,
    n + ' border',
    'Flat borders',
    { type: 'straight-border', lengthMm: L, widthMm: B, side: 'outer' },
    {
      trackCount: 0,
      accessoryCount: 1,
      page: 88,
      extra: { attachesTo: [{ pieceId: 'carrera:' + id, edges: ['left', 'right'] }] },
    }
  );
  product(id, n, [component(id, qty)]);
  product(bid, n + ' borders', [component(bid, id === '20509' ? 6 : 2)]);
}
product('20601', 'Standard straights — two pack', [component('20509', 2)]);
const flat: [string, number, number, string, string, number][] = [
  ['20577', 1, 30, '20590', '20567', 6],
  ['20571', 1, 60, '20551', '20561', 3],
  ['20572', 2, 30, '20591', '20562', 6],
  ['20573', 3, 30, '20592', '20563', 6],
  ['20578', 4, 15, '20593', '20568', 12],
];
for (const [id, r, a, inside, outside, qty] of flat) {
  regular(
    id,
    `R${r} / ${a}° curve`,
    'Flat track',
    { type: 'curve', innerRadiusMm: r * W, widthMm: W, angleDeg: a, laneCount: 2, laneSpacingMm: S },
    { page: 88 }
  );
  product(id, `R${r} / ${a}° curves`, [component(id, qty)]);
  for (const [bid, side, ri] of [
    [inside, 'inner', r * W - B],
    [outside, 'outer', (r + 1) * W],
  ] as [string, 'inner' | 'outer', number][]) {
    regular(
      bid,
      `R${r} / ${a}° ${side} border`,
      'Flat borders',
      { type: 'curve-border', innerRadiusMm: ri, widthMm: B, angleDeg: a, side },
      {
        page: 88,
        trackCount: 0,
        accessoryCount: 1,
        extra: { attachesTo: [{ pieceId: 'carrera:' + id, edges: [side] }] },
      }
    );
    product(
      bid,
      `R${r} / ${a}° ${side} borders`,
      [
        component(bid, qty),
        { description: 'Included end pieces; exact variant not specified by catalogue', quantity: 2 },
      ],
      88
    );
  }
}
for (const [id, r, a, inside, outside, qty] of [
  ['20574', 1, 30, '20569', '20564', 6],
  ['20575', 2, 30, '20594', '20565', 6],
  ['20576', 3, 30, '20595', '20566', 6],
  ['20579', 4, 15, '20596', '20580', 12],
] as [string, number, number, string, string, number][]) {
  const v = curve(r * W, a);
  v.body += G.path(
    `M 0 ${-r * W - 190} A ${r * W + 190} ${r * W + 190} 0 0 1 ${G.pt(r * W + 190, (a * Math.PI) / 180)}`,
    'none',
    '#a6b6c4',
    7,
    'opacity=".4"'
  );
  add(id, `R${r} / ${a}° banked curve`, 'Banked track', v, {
    page: 89,
    notes: [
      'Perspective-free catalogue symbol only. Banking angle, projected footprint and elevations are not documented; do not treat this as a flat curve.',
    ],
  });
  product(
    id,
    `R${r} banked curves`,
    [component(id, qty), { description: 'Supports included; quantity not specified', quantity: null }],
    89
  );
  for (const [bid, side] of [
    [inside, 'inner'],
    [outside, 'outer'],
  ] as [string, 'inner' | 'outer'][]) {
    const params: SF.PieceParameters = {
      type: 'curve-border',
      innerRadiusMm: side === 'inner' ? r * W - 50 : (r + 1) * W,
      widthMm: side === 'inner' ? 50 : B,
      angleDeg: a,
      side,
    };
    add(bid, `R${r} / ${a}° banked ${side} border`, 'Banked borders', G.render(params), {
      page: 89,
      trackCount: 0,
      accessoryCount: 1,
      notes: [
        'Banked inner borders are visibly narrower than flat borders; depicted width is illustrative, not a specification.',
      ],
      extra: { attachesTo: [{ pieceId: 'carrera:' + id, edges: [side] }] },
    });
    product(
      bid,
      `R${r} banked ${side} borders`,
      [component(bid, qty), { description: 'End pieces; exact variant pending', quantity: 2 }],
      89
    );
  }
}
function cap(width = 100, flip = false, transition = false) {
  const L = 200;
  let d = transition ? `M 0 0 H ${L} V 50 Q 100 50 0 ${width} Z` : `M 0 0 H ${L} Q ${L} ${width} 0 ${width} Z`;
  let body = bodyPath(d);
  for (let x = 0, i = 0; x < L; x += 25, i++) body += rect(x, 0, 25, 22, i % 2 ? '#eeeae4' : '#d52b32', 'none');
  if (flip) body = `<g transform="translate(${L} 0) scale(-1 1)">${body}</g>`;
  return { body, boundsMm: [0, 0, L, width] };
}
for (const [sku, n, w, tr] of [
  ['20598', 'Wide shoulder end cap', 100, false],
  ['20599', 'Banked inner shoulder end cap', 50, false],
  ['20600', 'Wide-to-narrow shoulder transition', 100, true],
] as [string, string, number, boolean][]) {
  for (const hand of ['left', 'right'])
    add(`${sku}-${hand}`, `${n} · ${hand}`, 'End borders', cap(w, hand === 'right', tr), {
      sku,
      page: 88,
      trackCount: 0,
      accessoryCount: 1,
      mirror: { mode: 'counterpart', pieceId: `carrera:${sku}-${hand === 'left' ? 'right' : 'left'}` },
      notes: ['Outline follows the catalogue silhouette; length and curvature are not published.'],
    });
  product(
    sku,
    n,
    sku === '20600'
      ? [{ description: 'Transition pieces; handed split unresolved', quantity: 4 }]
      : [component(sku + '-left', 2), component(sku + '-right', 2)],
    88
  );
}
for (const profile of ['concave', 'convex']) {
  let v = straight();
  v.body += label(120, 108, profile === 'concave' ? '↗ RISE' : '↘ CREST', 17);
  add('20587-' + profile, 'Bridge transition · ' + profile, 'Elevated track', v, {
    sku: '20587',
    page: 88,
    notes: ['Published section length 345 mm. Top-down projection, height profile and support clearance unverified.'],
  });
  const b = G.render({ type: 'straight-border', lengthMm: 345, widthMm: B, side: 'outer' });
  add('20597-' + profile, 'Bridge border · ' + profile, 'Elevated borders', b, {
    sku: '20597',
    page: 88,
    trackCount: 0,
    accessoryCount: 1,
    extra: { attachesTo: [{ pieceId: 'carrera:20587-' + profile, edges: ['left', 'right'] }] },
  });
}
product('20587', 'Bridge / flyover', [component('20587-concave', 2), component('20587-convex', 2)], 88, [
  'Four sections confirmed; concave/convex component split based on assembly shape.',
]);
product('20597', 'Bridge shoulders', [component('20597-concave', 2), component('20597-convex', 2)], 88);
function crossing() {
  let body = rect(0, 0, 345, W, 'url(#grain)');
  for (const [y1, y2] of [
    [50, 150],
    [150, 50],
  ])
    body += G.rail(`M 0 ${y1} C 95 ${y1} 250 ${y2} 345 ${y2}`);
  return { body, boundsMm: [0, 0, 345, W] };
}
add('20517', 'Fixed lane crossover', 'Flat track', crossing(), {
  page: 88,
  notes: [
    'Passive crossover swaps lanes permanently. Bezier illustration is not a measured route; lane distances intentionally unavailable.',
  ],
  extra: {
    topology: [
      ['a.1', 'b.2'],
      ['a.2', 'b.1'],
    ],
  },
});
product('20517', 'Fixed lane crossovers', [component('20517', 2)]);
function laneChange(mode: string) {
  let v = straight(690);
  for (const [y1, y2] of mode === 'double'
    ? [
        [50, 150],
        [150, 50],
      ]
    : mode === 'left'
      ? [[150, 50]]
      : [[50, 150]])
    v.body += G.rail(`M 0 ${y1} C 220 ${y1} 470 ${y2} 690 ${y2}`);
  v.body += line(345, 0, 345, W, '#606368', 1.4) + sensor(50, mode === 'left' ? 150 : 50);
  return v;
}
for (const [id, name, mode, other] of [
  ['30343', 'Lane changer · left', 'left', '30345'],
  ['30345', 'Lane changer · right', 'right', '30343'],
  ['30347', 'Double lane changer', 'double', null],
] as [string, string, string, string | null][]) {
  add(id, name, 'Digital switches', laneChange(mode), {
    systems: digital,
    kind: 'assembly',
    trackCount: 2,
    page: 90,
    mirror: other
      ? { mode: 'counterpart', pieceId: 'carrera:' + other }
      : { mode: 'forbidden', reason: 'Direction and sensor placement must be preserved.' },
    notes: [
      'Two physical 345 mm sections form one 690 mm assembly. Internal switch geometry is illustrative; no calculated switching distance.',
    ],
    extra: {
      published: { assemblyLengthMm: 690, sectionLengthMm: 345 },
      topology:
        mode === 'double'
          ? [
              ['a.1', 'b.1'],
              ['a.2', 'b.2'],
              ['a.1', 'b.2'],
              ['a.2', 'b.1'],
            ]
          : [
              ['a.1', 'b.1'],
              ['a.2', 'b.2'],
              [mode === 'left' ? 'a.2' : 'a.1', mode === 'left' ? 'b.1' : 'b.2'],
            ],
    },
  });
  product(id, name, [component(id, 1)], 90);
}
function turnSwitch(left: boolean, insideOut: boolean) {
  const v = straight(),
    c = curve();
  let body = v.body + trans(c.body, 345, 2 * W);
  const endR = insideOut ? W * 1.75 : W * 1.25;
  const startY = insideOut ? W * 0.75 : W * 0.25;
  const ep = G.pt(endR, Math.PI / 3);
  body +=
    G.rail(`M 0 ${startY} C 290 ${startY} 410 ${2 * W - endR} ${345 + ep[0]} ${2 * W + ep[1]}`) + sensor(55, startY);
  if (left) body = mirror(body, W);
  return { body, boundsMm: left ? [0, -202, 692, 402] : [0, 0, 692, 402] };
}
for (const [id, left, out, other] of [
  ['30362', true, true, '30364'],
  ['30363', true, false, '30365'],
  ['30364', false, true, '30362'],
  ['30365', false, false, '30363'],
] as [string, boolean, boolean, string][]) {
  add(
    id,
    `Curve switch · ${left ? 'left' : 'right'} · ${out ? 'in → out' : 'out → in'}`,
    'Digital switches',
    turnSwitch(left, out),
    {
      systems: digital,
      kind: 'assembly',
      trackCount: 2,
      page: 90,
      mirror: { mode: 'counterpart', pieceId: 'carrera:' + other },
      notes: [
        'A straight and an R1 60° curve. The slot leaves its lane on the straight and joins the other in the curve, drawn from photos of the 30362 and 30363.',
      ],
    }
  );
  product(id, 'Lane-changing curve', [component(id, 1)], 90);
}
function squeeze(side = 'both', L = 690) {
  let body = rect(0, 0, L, W, 'url(#grain)');
  for (const y of [50, 150]) {
    const mid = side === 'left' ? 50 : side === 'right' ? 150 : y === 50 ? 88 : 112;
    body += G.rail(`M 0 ${y} C ${L * 0.27} ${y} ${L * 0.27} ${mid} ${L * 0.5} ${mid} S ${L * 0.73} ${y} ${L} ${y}`);
  }
  body += line(L / 2, 0, L / 2, W, '#62656a');
  return { body, boundsMm: [0, 0, L, W] };
}
add('20516', 'Legacy squeeze / narrow section', 'Legacy track', squeeze(), {
  kind: 'assembly',
  trackCount: 2,
  sources: [{ id: 'carrera-2013' }],
  notes: ['Passive two-section squeeze. Included for existing collections; illustration only.'],
});
product('20516', 'Legacy squeeze', [component('20516', 1)], 88, ['Legacy identity source: carrera-2013.']);
products.at(-1)!.source = { id: 'carrera-2013' };
for (const [id, side, other] of [
  ['30350', 'left', '30351'],
  ['30351', 'right', '30350'],
]) {
  add(id, 'Digital narrow section · ' + side, 'Digital switches', squeeze(side), {
    systems: digital,
    kind: 'assembly',
    trackCount: 4,
    page: 90,
    mirror: { mode: 'counterpart', pieceId: 'carrera:' + other },
    notes: [
      'Four physical sections, nominal assembly length 690 mm. Split single-lane elements and route geometry need exact definitions.',
    ],
    extra: { published: { assemblyLengthMm: 690, sectionLengthMm: 345 } },
  });
  product(id, 'Digital narrow section', [component(id, 1)], 90);
}
function chicane() {
  const L = 1035,
    d = `M 0 0 C 170 0 175 100 345 100 S 520 0 690 0 S 865 100 1035 100 L 1035 300 C 865 300 860 200 690 200 S 515 300 345 300 S 170 200 0 200 Z`;
  let body = bodyPath(d);
  for (const y of [50, 150])
    body += G.rail(
      `M 0 ${y} C 170 ${y} 175 ${y + 100} 345 ${y + 100} S 520 ${y} 690 ${y} S 865 ${y + 100} 1035 ${y + 100}`
    );
  body += line(345, 100, 345, 300, '#606368') + line(690, 0, 690, 200, '#606368');
  return { body, boundsMm: [0, 0, L, 300] };
}
add('30373', 'Three-section chicane', 'Special track', chicane(), {
  systems: digital,
  kind: 'assembly',
  trackCount: 3,
  page: 90,
  notes: [
    'Published longitudinal assembly length 1035 mm. This is not the driving distance along its lanes. S-bend offsets and physical outline remain illustrative.',
  ],
  extra: { published: { assemblyLengthMm: 1035, sectionLengthMm: 345 } },
});
product('30373', 'Three-section chicane', [component('30373', 1)], 90);
function pitPiece(exit = false) {
  const d = 'M 0 0 H 345 V 300 H 0 Z';
  let body = bodyPath(d);
  body +=
    G.rail('M 0 50 H 345') + G.rail('M 0 150 H 345') + G.rail('M 0 150 C 110 150 190 250 345 250') + sensor(40, 150);
  if (exit) body = `<g transform="translate(345 0) scale(-1 1)">${body}</g>`;
  return { body, boundsMm: [0, 0, 345, 300] };
}
for (const end of ['entry', 'exit'])
  add('30356-' + end, 'Pit lane ' + end, 'Pit lane', pitPiece(end === 'exit'), {
    sku: '30356',
    systems: digital,
    page: 90,
    mirror: { mode: 'forbidden', reason: 'Pit switch mechanism and sensor make it directional.' },
    notes: [
      'Subcomponent of 30356; not a separately asserted retail SKU. Rectangular preview envelope and internal route are illustrative.',
    ],
  });
for (const [id, name, decor] of [
  ['30341', 'Single-lane straight', ''],
  ['30361', 'Pit Stop Adapter Unit', 'FUEL'],
  ['30368', 'Single-lane Adapter Unit', 'AU'],
]) {
  const p = { type: 'straight', lengthMm: 345, widthMm: W / 2, laneCount: 1, laneSpacingMm: S };
  const v = G.render(p);
  if (decor) v.body += label(148, 82, decor, 18) + sensor(80, 50);
  const { body, ...derived } = v;
  add(id, name, 'Pit lane', v, {
    systems: digital,
    page: 95,
    geometry: { template: 'straight', parameters: p, derived, status: 'nominal-derived' },
    mirror: {
      mode: decor ? 'forbidden' : 'reorient-same-piece',
      reason: decor ? 'Sensor/connection orientation must be preserved.' : undefined,
    },
    notes: ['Single-lane width 99 mm, half the road; exact width not specified.'],
  });
  product(
    id,
    name,
    [component(id, id === '30341' ? null : 1)],
    95,
    id === '30341' ? ['Package quantity not established from the cited catalogue.'] : []
  );
}
function hardware(kind: string) {
  let v = straight();
  if (['cu', 'power', 'electronic', 'black', 'multi'].includes(kind)) v.body += finish();
  if (kind === 'check') v.body += sensor(165, 50) + sensor(165, 150);
  if (['cu', 'power', 'electronic', 'black'].includes(kind)) {
    v.body += rect(50, W, 245, 82, '#15191f', '#656b75', 8);
    for (let i = 0; i < 5; i++) v.body += rect(80 + i * 38, W + 20, 22, 10, i === 0 ? '#e5484d' : '#444b56', 'none', 2);
    v.body += label(
      95,
      W + 60,
      // kind is one of these four here (checked above).
      { cu: 'CONTROL UNIT', power: 'EVOLUTION', electronic: '70% / 100%', black: 'BLACK BOX' }[kind]!,
      15
    );
    v.boundsMm = [0, 0, 345, 282];
  }
  if (kind === 'adapter') {
    v.body += rect(130, W, 85, 30, '#16191d', '#686b70', 3) + label(140, W + 20, 'AU', 14);
    v.boundsMm = [0, 0, 345, 230];
  }
  return v;
}
for (const [id, name, kind, sys, page] of [
  ['30352', 'Control Unit', 'cu', digital, 94],
  ['30360', 'Adapter Unit', 'adapter', digital, 95],
  ['30370', 'Multistart Lane', 'multi', digital, 94],
  ['30371', 'Check Lane', 'check', digital, 97],
  ['20518', 'Evolution electronic power track', 'electronic', ['evolution'], 98],
  ['20515', 'Evolution mechanical power track', 'power', ['evolution'], 98],
  ['30344', 'Legacy Black Box', 'black', digital, 94],
] as [string, string, string, string[], number][]) {
  add(id, name, id === '30344' ? 'Legacy track' : 'Power and timing', hardware(kind), {
    systems: sys,
    page,
    sources:
      id === '30344'
        ? [{ id: 'carrera-2013' }]
        : id === '20515'
          ? [{ id: 'power-20515' }]
          : [{ id: 'carrera-2024', page }],
    mirror: { mode: 'forbidden', reason: 'Power, electronics and sensor placement must remain physically valid.' },
    notes: [
      'Drawing includes a distinct equipment envelope where applicable. Exact enclosure dimensions and sensor locations are not published.',
    ],
    extra: { published: { roadLengthMm: ['30360', '20518', '20515'].includes(id) ? 345 : null } },
  });
  product(
    id,
    name,
    [
      component(id, 1),
      ...(['20518', '20515'].includes(id) ? [component('20509', 1)] : []),
      ...(id === '30352' ? [{ description: 'Included end pieces; variant unspecified', quantity: 2 }] : []),
    ],
    page
  );
  if (id === '30344') products.at(-1)!.source = { id: 'carrera-2013' };
  if (id === '20515') products.at(-1)!.source = { id: 'power-20515' };
}
for (const [id, name, ports] of [
  ['30358', 'Shoulder connecting section', true],
  ['30359', 'Shoulder complement', false],
] as [string, string, boolean][]) {
  const v = G.render({ type: 'straight-border', lengthMm: 172.5, widthMm: B, side: 'outer' });
  if (ports) v.body += rect(70, 45, 35, 22, '#11161c', '#69717e');
  add(id, name, 'Special borders', v, {
    systems: digital,
    trackCount: 0,
    accessoryCount: 1,
    page: 95,
    extra: { published: { lengthMm: 172.5 } },
    notes: ['172.5 mm length published. Width, port details and exact outline are illustrative.'],
  });
  product(id, name, [component(id, 1), ...(ports ? [component('30359', 1)] : [])], 95);
}
function shapedBorder(mode: string, flip = false) {
  const L = 345;
  let d =
    mode === 'middle'
      ? 'M 0 0 H 345 V 100 H 0 Z'
      : mode === 'chicane'
        ? 'M 0 0 C 120 0 225 100 345 100 V 200 C 225 200 120 100 0 100 Z'
        : 'M 0 0 C 120 0 225 100 345 100 V 200 C 225 200 120 100 0 100 Z';
  let body = bodyPath(d);
  const stripe = mode === 'middle' ? 'M 0 12 H 345' : 'M 0 12 C 120 12 225 112 345 112';
  body += G.path(stripe, 'none', '#eeeae4', 23) + G.path(stripe, 'none', '#d52b32', 23, 'stroke-dasharray="28 28"');
  if (flip) body = `<g transform="translate(345 0) scale(-1 1)">${body}</g>`;
  return { body, boundsMm: [0, 0, L, mode === 'middle' ? 100 : 200] };
}
for (const [sku, family, variants] of [
  ['20602', 'Pit lane', ['entry', 'middle', 'exit']],
  ['20603', 'Narrow section', ['entry', 'exit']],
  ['20604', 'Chicane', ['entry', 'middle', 'exit']],
] as [string, string, string[]][]) {
  for (const part of variants)
    add(sku + '-' + part, `${family} border · ${part}`, 'Special borders', shapedBorder(part, part === 'exit'), {
      sku,
      systems: digital,
      trackCount: 0,
      accessoryCount: 1,
      page: 90,
      notes: ['Illustrative silhouette of a kit component; exact outline and mounting side not dimensioned.'],
      extra: { partOfProduct: '200' + sku },
    });
  product(
    sku,
    `${family} border kit`,
    variants
      .map<ProductComponent>(v => component(sku + '-' + v, sku === '20603' ? 2 : 1))
      .concat([{ description: 'End pieces; variant pending', quantity: 2 }]),
    90,
    sku === '20604'
      ? [
          'Catalogue translation conflicts: German says two end pieces; English says three. Quantity two is provisional.',
        ]
      : []
  );
}
// Assembly previews do not imply that these diagrams are usable in physical placement.
const pitVisual = {
  body:
    pitPiece().body +
    trans(straight().body, 385, 0) +
    trans(pitPiece(true).body, 770, 0) +
    trans(straight(345, 100, 1).body, 0, 350) +
    trans(art.get('carrera:30361')!.body, 385, 350) +
    trans(straight(345, 100, 1).body, 770, 350),
  boundsMm: [0, 0, 1115, 450],
};
add('30356', 'Pit lane kit components', 'Pit lane', pitVisual, {
  systems: digital,
  kind: 'assembly',
  trackCount: 6,
  page: 90,
  notes: [
    'Kit contains entry, exit, standard straight, two single-lane straights and a fuel adapter. Diagram is a schematic, not a measured placement.',
  ],
  extra: {
    assemblyInventory: [
      component('30356-entry', 1),
      component('30356-exit', 1),
      component('20509', 1),
      component('30341', 2),
      component('30361', 1),
    ],
  },
});
product(
  '30356',
  'Pit Lane',
  pieces.at(-1)!.assemblyInventory!.concat([{ description: 'End pieces per catalogue', quantity: 2 }]),
  90
);
function hairpin() {
  let v = G.render({ type: 'curve', innerRadiusMm: W, widthMm: W, angleDeg: 180, laneCount: 2, laneSpacingMm: 45 });
  v.body += trans(straight(258.75).body, -258.75, -2 * W) + trans(straight(258.75).body, -258.75, W);
  return { body: v.body, boundsMm: [-258.75, -2 * W, 258.75 + 2 * W, 4 * W] };
}
add('20613', 'Hairpin kit', 'Special track', hairpin(), {
  kind: 'assembly',
  trackCount: 5,
  accessoryCount: 12,
  page: 89,
  notes: [
    'Catalogue: two 3/4 straights, three special bend sections, two straight borders, three inner and three outer borders, four end pieces. The transitions and narrowed lane spacing here are illustrative; not ordinary R1 pieces.',
  ],
  extra: {
    contents: [
      { description: 'Three-quarter straight components', quantity: 2 },
      { description: 'Special hairpin bend components', quantity: 3 },
      { description: 'Straight shoulders', quantity: 2 },
      { description: 'Outer shoulders', quantity: 3 },
      { description: 'Inner shoulders with tyre stacks', quantity: 3 },
      { description: 'End pieces', quantity: 4 },
    ],
  },
});
product('20613', 'Hairpin kit', pieces.at(-1)!.contents!, 89);
function device(type: string) {
  let body = '';
  if (type === 'tower') {
    body = rect(70, 0, 60, 260, '#15191f', '#737982', 4) + rect(15, 250, 170, 50, '#15191f', '#737982', 6);
    for (let i = 0; i < 6; i++)
      body += label(82, 30 + i * 35, i + 1, 22, ['#e5484d', '#4c9aff', '#eac338', '#2fb86a', '#a46bff', '#e8e6e1'][i]);
    return { body, boundsMm: [0, 0, 200, 300] };
  }
  if (type === 'start') {
    body = rect(0, 0, 300, 75, '#1b1e23', '#6f7781', 12);
    for (let x = 35; x < 300; x += 55) body += `<circle cx="${x}" cy="35" r="15" fill="#ce3038"/>`;
    return { body, boundsMm: [0, 0, 300, 75] };
  }
  body =
    rect(0, 0, 180, 120, '#1b1e23', '#6f7781', 12) +
    rect(20, 20, 140, 60, type === 'lap' ? '#176887' : '#171d24', '#4e5c6c', 4) +
    label(40, 61, type === 'lap' ? '8.380' : 'FUEL', 28);
  return { body, boundsMm: [0, 0, 180, 120] };
}
for (const [id, name, type] of [
  ['30353', 'Driver Display', 'fuel'],
  ['30354', 'Startlight', 'start'],
  ['30355', 'Lap Counter', 'lap'],
  ['30357', 'Position Tower', 'tower'],
] as [string, string, string][]) {
  add(id, name, 'Trackside', device(type), {
    systems: digital,
    trackCount: 0,
    accessoryCount: 1,
    page: 95,
    mirror: { mode: 'forbidden' },
    notes: [
      'Identification icon only, not a top-down footprint. Adapter track in a retail bundle must be counted separately.',
    ],
    extra: { representation: 'identification-icon' },
  });
  product(
    id,
    name,
    [
      component(id, 1),
      ...(['30353', '30354', '30357'].includes(id) ? [component('30360', 1)] : []),
      ...(['30353', '30354'].includes(id)
        ? [{ description: 'Included end pieces; exact variant unspecified', quantity: id === '30354' ? 4 : 2 }]
        : []),
    ],
    95,
    []
  );
}
// A source-reconciled checklist makes the extent of catalogue coverage explicit.
const sourceScope = [
  '20509',
  '20601',
  '20611',
  '20612',
  '20517',
  '20587',
  '20560',
  '20588',
  '20589',
  '20597',
  '20598',
  '20599',
  '20600',
  '20577',
  '20571',
  '20572',
  '20573',
  '20578',
  '20590',
  '20551',
  '20591',
  '20592',
  '20593',
  '20567',
  '20561',
  '20562',
  '20563',
  '20568',
  '20574',
  '20575',
  '20576',
  '20579',
  '20569',
  '20594',
  '20595',
  '20596',
  '20564',
  '20565',
  '20566',
  '20580',
  '20613',
  '30343',
  '30345',
  '30347',
  '30350',
  '30351',
  '20603',
  '30362',
  '30363',
  '30364',
  '30365',
  '30356',
  '20602',
  '30341',
  '30373',
  '20604',
  '30352',
  '30370',
  '30360',
  '30361',
  '30368',
  '30358',
  '30359',
  '30371',
  '20518',
  '20515',
  '30353',
  '30354',
  '30355',
  '30357',
];
const pack = {
  format: 'slotforge.track-pack',
  formatVersion: '0.1-draft',
  id: 'slotforge.carrera-evolution-digital',
  version: '0.2.0-design',
  title: 'Carrera Evolution / Digital 132 / Digital 124',
  status: 'catalogue-design-complete-geometry-not-certified',
  date: '2026-10-29',
  units: 'mm',
  runtime: { containsExecutableCode: false, importerImplemented: false },
  scope: {
    basis:
      'All track-bearing products and associated borders on Carrera 2024 pages 88–90, 94–95, 97–98, plus 20515 and selected legacy 20516/30344.',
    sourceProducts: sourceScope.map(s => '200' + s),
    excluded: [
      'Other Carrera families: GO, First, Hybrid, Universal, Servo, Pro-X electronics',
      'Cosmetic-only limited-edition prints of an existing geometry',
      'Buildings, figures, cars, hand controllers, transformers, cables and loose support hardware',
      'Guardrails and scenery envelopes: separate accessory pack, not included in fit validation',
      'Unpublished or future pieces; add as a versioned community extension',
    ],
    availability: 'Catalogue presence does not assert present-day retail availability.',
  },
  defaults: {
    trackWidthMm: 198,
    laneSpacingMm: 99,
    shoulderWidthMm: 99,
    status: 'owner-measured-width',
    evidence:
      'Straights measured with a ruler are 198 and 198.5 mm wide. A full R1 circle of 79.2 cm and shop photos agree. The catalogue rounds the outer radii to 400/600/800/1000 mm.',
    previousStudy:
      'Up to version 0.13.1 the pack used a rounded 200/100 mm grid. Saved tracks keep their pieces until you update them.',
  },
  sources,
  pieces,
  products,
  precisionPolicy: {
    exactFitAllowed: false,
    unknownLaneLengths: null as null,
    illustrativeAssetsMustNotBeUsedAsGeometry: true,
    nominalLengthsMustBeLabelled: true,
    requireCompleteFootprintBeforeFitClaim: true,
    bankedAndElevatedRequire3DProfile: true,
  },
  authoring: {
    templates: ['straight', 'curve', 'straight-border', 'curve-border'],
    dimensions: [
      'lengthMm',
      'widthMm',
      'innerRadiusMm',
      'angleDeg',
      'laneCount',
      'laneSpacingMm',
      'edgeMarginMm',
      'laneOffsetsMm',
    ],
    spacingDefinition: 'Distance between adjacent slot centre lines, in mm. Independent of track width.',
    spacingCompatibility:
      'Compare actual ordered lane positions in connector coordinates; incompatible profiles require an adapter.',
    savedLayoutPolicy: 'Embed immutable piece definition, revision and dimensions. Edits create a new revision.',
    specialPiecePolicy:
      'User-defined arbitrary outlines, multiple ports and lane-path graphs are a future template. Do not infer routes from width and length alone.',
  },
  outstanding: [
    'Manufacturer engineering dimensions were not located; nominal drawing grid is not certified physical geometry.',
    'Special pieces use approximate dimensions from the catalogue drawings and the nominal grid, not measured footprints.',
    'Banked and elevated sections lack documented height and banking profiles.',
    'Product package contents with ambiguous wording are explicitly flagged.',
  ],
};
const Approx: typeof import('./approximate.ts') = require('./approximate.ts');
Approx.apply(pack, art, root);
fs.writeFileSync(path.join(root, 'pack.json'), JSON.stringify(pack, null, 2));
fs.writeFileSync(
  path.join(root, 'coverage.json'),
  JSON.stringify(
    {
      sourceScope: pack.scope,
      covered: sourceScope.filter(s => products.some(p => p.sku === '200' + s)),
      missing: sourceScope.filter(s => !products.some(p => p.sku === '200' + s)),
    },
    null,
    2
  )
);
fs.copyFileSync(
  path.resolve(__dirname, '../../designs/slotforge-reference.css'),
  path.join(root, 'slotforge-reference.css')
);
function fit(v: Visual, x: number, y: number, w: number, h: number) {
  const [bx, by, bw, bh] = v.boundsMm,
    k = Math.min(w / bw, h / bh);
  return `<g transform="translate(${x + (w - bw * k) / 2} ${y + (h - bh * k) / 2}) scale(${k}) translate(${-bx} ${-by})">${v.body}</g>`;
}
const groups = [...new Set(pieces.map(p => p.category))];
const cards = (group: string) =>
  pieces
    .filter(p => p.category === group)
    .map(
      p =>
        `<article class="card"><div class="art"><img src="${p.asset}" alt="${G.attrs(p.name)}"></div><h3>${G.attrs(p.name)}</h3><p class="sku">${p.manufacturerSku}${p.kind === 'assembly' ? ` · ${p.physicalTrackPieces} track parts` : ''}</p><span class="badge">${p.geometry ? 'Nominal geometry' : 'Illustration only'}</span><p>${G.attrs(p.notes.join(' '))}</p><p><a href="${p.asset}">SVG</a> · <a href="#spec-${p.id.replace(':', '-')}">Definition</a></p></article>`
    )
    .join('');
const sections = groups
  .map(g => `<section id="${g.replaceAll(' ', '-')}"><h2>${g}</h2><div class="gallery">${cards(g)}</div></section>`)
  .join('');
const detail = pieces
  .map(
    p =>
      `<details id="spec-${p.id.replace(':', '-')}"><summary>${G.attrs(p.name)} — ${p.id}</summary><pre>${G.attrs(JSON.stringify(p, null, 2))}</pre></details>`
  )
  .join('');
const sourcesHtml = sources
  .map(s => `<li><a href="${s.url}">${G.attrs(s.title)}</a>${s.pages ? ' · pages ' + s.pages.join(', ') : ''}</li>`)
  .join('');
const html = `<!doctype html><html lang="en" data-theme="dark"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SlotForge Circuit · Carrera Track Pack</title><link rel="stylesheet" href="slotforge-reference.css"><style>main{max-width:1500px;margin:auto;padding:24px}header{position:sticky;top:0;z-index:1}nav a{padding:8px;color:var(--ink);text-decoration:none;border-bottom:3px solid var(--accent)}h2{margin:0 0 12px}h3{font-size:16px;margin:12px 0 6px}p{color:var(--muted);line-height:1.55}a{color:#66a9d7}.card{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:16px}.gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:14px}.art{height:180px;background:var(--bg);border-radius:6px;padding:18px}.art img{width:100%;height:100%;object-fit:contain}.sku{margin:0 0 10px;font-size:13px}.badge{display:inline-block;border:1px solid #65552f;color:#e5c66f;border-radius:20px;padding:2px 10px;font-size:12px}.notice{border-left:3px solid #f2b705}section{margin:26px 0}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px}.stat{font-size:32px;color:var(--ink);font-weight:700}.card p:last-child{margin-bottom:0}li{margin:8px 0}details{border:1px solid var(--line);padding:12px;border-radius:6px;margin:8px 0}summary{cursor:pointer}pre{white-space:pre-wrap;word-break:break-word;font-size:12px}.toc{display:flex;flex-wrap:wrap;gap:12px}.hero{display:block;width:100%;height:auto}code{color:var(--ink)}@media(max-width:650px){header{position:static;flex-wrap:wrap}main{padding:12px}}</style><header><h1>SlotForge Circuit</h1><nav><a href="#overview">Carrera pack</a><a href="#catalogue">Catalogue</a><a href="#dimensions">Custom dimensions</a><a href="#research">Sources</a></nav></header><main><section id="overview"><h2>Carrera Evolution / Digital</h2><p>Expanded vector catalogue · ${pack.version} · 29 October 2026</p><div class="cards"><div class="card"><div class="stat">${pieces.length}</div>Piece and assembly drawings</div><div class="card"><div class="stat">${products.length}</div>Purchase-pack definitions</div><div class="card"><div class="stat">100 mm</div>Nominal slot-centre spacing · editable</div></div></section><section><img class="hero" src="overview.svg" alt="Expanded Carrera pack overview"></section><section class="card notice"><h2>Catalogue coverage is complete for the documented scope; exact physical geometry is not.</h2><p>This pack covers the listed Carrera catalogue sections, with separate product packaging, component variants and system compatibility. Core flat pieces have mathematically consistent nominal geometry. Special pieces have explicitly illustrative artwork and cannot be used to claim snapping, lane lengths or physical fit. There is no app importer yet.</p><p>The first design study used provisional 198/99 mm values. This expanded pack uses a <b>200 mm road / 100 mm lane-spacing nominal grid</b>, consistent with the manufacturer’s rounded radial families. Neither has been established as exact mould dimensions. The old study remains intact.</p></section><section id="catalogue"><h2>Browse the catalogue</h2><div class="toc">${groups.map(g => `<a href="#${g.replaceAll(' ', '-')}">${g}</a>`).join('')}</div></section>${sections}<section id="dimensions" class="card"><h2>Dimension-driven piece authoring</h2><p>Choose a straight, curve, straight border or curved border; supply dimensions in millimetres. Lane spacing is centre-to-centre between slots. Track width and lane spacing are independent; edge margins are calculated or explicitly supplied. Uneven lane spacing can use an array of slot offsets. Geometry, SVG, connector lane positions and lane lengths are derived from the same definition.</p><p>A 200 mm road with two lanes spaced 100 mm apart has slots at 50 and 150 mm. A 198 mm road with the same spacing has slots at 49 and 149 mm. Changing lane spacing must not silently change the road width.</p><p>The accompanying authoring utility accepts JSON dimensions and outputs <code>piece.svg</code> and <code>geometry.json</code>. This is an authoring demonstration, not the app’s future visual piece editor. Special switches, height profiles and freeform outlines require additional templates.</p><p>Run from the extracted bundle: <code>node tools/geometry.ts examples/custom-curve.json custom-output</code>.</p><p>Save user edits as a new revision in a personal pack. Existing layouts retain their embedded definitions. Connector compatibility compares actual lane positions, not only a brand label.</p></section><section id="research" class="card"><h2>Sources and remaining precision work</h2><ul>${sourcesHtml}</ul><p>Unresolved: exact radii, mould widths, quarter-straight tolerance, connector geometry, border tapers, equipment footprints, switch paths, bank angles and bridge elevations. No precise measurements are inferred from perspective product photos.</p><p>Scope excludes other Carrera systems, decorative buildings and figures, cars, controllers, cables, loose support hardware and cosmetic print variations. Guardrails and scenery are not yet part of fit checks. Current retail availability is not inferred from historical catalogues.</p><p>The 20604 catalogue has conflicting end-cap quantities between its German and English text; this is flagged in the product data. Unspecified included supports/end-cap variants are kept as unresolved inventory items rather than invented part numbers.</p><p><a href="pack.json">Structured Track Pack</a> · <a href="coverage.json">Coverage audit</a> · <a href="validation.json">Validation results</a></p></section><section><h2>Individual definitions</h2>${detail}</section></main></html>`;
fs.writeFileSync(path.join(root, 'index.html'), html);
// A compact visual overview; labels distinguish diagram-only sections from nominal primitives.
let board =
  rect(0, 0, 1600, 1230, C.bg, 'none') +
  rect(0, 0, 1600, 64, C.panel, 'none') +
  label(24, 40, 'SlotForge Circuit', 22) +
  label(1120, 40, 'CARRERA · EXPANDED DESIGN PACK', 15) +
  line(0, 64, 1600, 64, C.line) +
  label(28, 112, 'Carrera Evolution / Digital 132 / Digital 124', 30) +
  label(
    28,
    144,
    `${pieces.length} drawings · ${products.length} product definitions · independent lane-spacing parameter`,
    17,
    '#98a0ab'
  );
const featured = [
  ['30347', 'Double lane changer', '2 track pieces · 690 mm published assembly length'],
  ['30364', 'Curve lane changer', 'Straight + curve · routes drawn from photos'],
  ['30356', 'Pit lane kit components', '6 separate track pieces · illustrative arrangement'],
  ['30352', 'Control Unit', 'Equipment extends beyond the roadway'],
  ['30373', 'Chicane', '3 track pieces · 1035 mm longitudinal length'],
  ['20598-left', 'Border end caps', 'Separate left / right physical parts'],
  ['20574', 'Banked curve', 'Requires bank angle, height and projected geometry'],
  ['30361', 'Single-lane fuel adapter', '345 mm published length · directional sensor'],
  ['20604-entry', 'Shaped borders', 'Pit, narrow-section and chicane variants'],
];
for (let i = 0; i < featured.length; i++) {
  const [id, title, sub] = featured[i],
    x = 28 + (i % 3) * 520,
    y = 176 + Math.floor(i / 3) * 300,
    v = art.get('carrera:' + id)!;
  board +=
    rect(x, y, 504, 282, C.panel, C.line, 8) +
    label(x + 18, y + 30, title, 19) +
    label(x + 18, y + 55, sub, 12, '#98a0ab') +
    fit(v, x + 24, y + 78, 456, 146) +
    label(
      x + 18,
      y + 258,
      '200' +
        id.split('-')[0] +
        '  ·  ' +
        (pieces.find(p => p.id === 'carrera:' + id)!.geometry?.status === 'approximate'
          ? 'Approximate model'
          : 'Nominal model'),
      12,
      '#e5c66f'
    );
}
board +=
  rect(28, 1094, 1544, 104, C.panel, C.line, 8) +
  label(48, 1124, 'One definition drives artwork, connection points and lane lengths.', 20) +
  label(
    48,
    1152,
    'Users can specify road width, lane count and centre-to-centre spacing independently. Existing layouts retain their original revisions.',
    15,
    '#98a0ab'
  ) +
  label(
    48,
    1178,
    'Catalogue complete within stated scope. Exact fit remains unavailable until the missing physical dimensions are resolved.',
    14,
    '#e5c66f'
  );
fs.writeFileSync(
  path.join(root, 'overview.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1230" viewBox="0 0 1600 1230">${G.defs}${board}</svg>`
);
console.log(
  JSON.stringify({
    pieces: pieces.length,
    products: products.length,
    coverage: sourceScope.length,
    nominalGeometry: pieces.filter(p => p.geometry).length,
  })
);

require('./navigation.cts')(root);
