import type {
  Artwork,
  PackPiece,
  Product,
  PublishedDimensions,
  Source,
  SourceIssue,
  TrackPack,
} from './pack-types.d.ts';
// Original catalogue artwork. Millimetres describe the physical pieces, never car scale.
const fs = require('node:fs'),
  path = require('node:path'),
  G: typeof import('./geometry.ts') = require('./geometry.ts'),
  approximate: typeof import('./approximate.ts') = require('./approximate.ts'),
  { SYSTEMS }: typeof import('./more-systems.ts') = require('./more-systems.ts'),
  publish = require('./design-gallery.cts');
const base = path.resolve(__dirname, '..'),
  P = G.path;
const rect = (x: number, y: number, w: number, h: number, fill: string, stroke = 'none') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}"/>`;
const arc = (r: number, a: number) => `M 0 ${-r} A ${r} ${r} 0 0 1 ${G.pt(r, (a * Math.PI) / 180)}`;
type RoadOptions = { start?: boolean; cross?: boolean; squeeze?: boolean; bank?: boolean };
function road(
  p: SF.PieceParameters,
  brand: string,
  { start = false, cross = false, squeeze = false, bank = false }: RoadOptions = {}
): Artwork & { planning: SF.PieceParameters } {
  const g = G.derive(p),
    w = p.widthMm,
    // Straights only: curve drawing never reads it.
    L = p.lengthMm!,
    curve = p.type === 'curve',
    hybrid = brand === 'hybrid',
    afx = p.widthMm <= 90; // HO, 1:64 and 1:60 track has narrow rails and no edge lines
  const line = (y: number) => (curve ? arc(p.innerRadiusMm! + y, p.angleDeg!) : `M 0 ${y} H ${L}`);
  let body = P(
    g.outlineSvgPath,
    hybrid
      ? '#272b2e'
      : brand === 'fleischmann'
        ? '#262829'
        : (SYSTEMS.find(s => s.id === brand)?.color ?? (afx ? '#1c1e20' : '#303236')),
    '#737b80',
    0.6
  );
  if (hybrid) {
    for (const [y, color] of [
      [10.5, '#2477bb'],
      [w - 10.5, '#da4149'],
    ] as [number, string][]) {
      body += P(line(y), 'none', '#eeeae4', 21);
      const length = curve ? ((p.innerRadiusMm! + y) * p.angleDeg! * Math.PI) / 180 : L;
      for (let d = 22; d < length - 10; d += 45) {
        const a = curve ? d / (p.innerRadiusMm! + y) : 0,
          pos = curve ? G.pt(p.innerRadiusMm! + y, a) : [d, y];
        body += `<g transform="translate(${pos}) rotate(${(a * 180) / Math.PI})">${P('M -10 -9 H 2 L 12 0 L 2 9 H -10 L -2 0 Z', color)}</g>`;
      }
    }
  } else {
    for (const y of G.resolve(p).laneOffsetsMm!) {
      let d = line(y);
      if (cross) d = `M 0 ${y} C ${L * 0.4} ${y} ${L * 0.6} ${w - y} ${L} ${w - y}`;
      if (squeeze)
        d = `M 0 ${y} C ${L * 0.35} ${y} ${L * 0.35} ${w / 2 + (y < w / 2 ? -8 : 8)} ${L / 2} ${w / 2 + (y < w / 2 ? -8 : 8)} S ${L * 0.8} ${y} ${L} ${y}`;
      body +=
        P(d, 'none', '#c1c5c7', afx ? 4 : brand === 'fleischmann' ? 11 : 7) + P(d, 'none', '#090b0d', afx ? 1.1 : 2.4);
    }
    if (!afx) for (const y of [3, w - 3]) body += P(line(y), 'none', '#ddded7', 1.2);
    // Some track has a centre line.
    if (['go', 'fleischmann'].includes(brand) || SYSTEMS.find(s => s.id === brand)?.centreLine)
      body += P(
        line(w / 2),
        'none',
        '#dcded7',
        brand === 'fleischmann' ? 2.3 : 1.8,
        `stroke-dasharray="${brand === 'fleischmann' ? '22 15' : '15 11'}"`
      );
    // Mounting holes / locking details are schematic, outside the dimensional model.
    if (!curve)
      for (const x of [8, L - 8])
        for (const y of [7, w - 7])
          body += `<circle cx="${x}" cy="${y}" r="${afx ? 1 : 1.5}" fill="#080a0c" stroke="#596064" stroke-width=".5"/>`;
  }
  if (start && !curve) {
    const cell = hybrid ? 10 : 6,
      x = L * 0.2;
    body += rect(x, 0, cell * 2, w, '#eeeee6');
    for (let y = 0, i = 0; y < w; y += cell, i++)
      body += rect(x + (i % 2) * cell, y, cell, Math.min(cell, w - y), '#171a1c');
  }
  if (bank) body += `<text x="8" y="${-p.innerRadiusMm! - 12}" font-size="12" fill="#e6c76e">BANKED · reference</text>`;
  return {
    body,
    bounds: g.boundsMm,
    planning: {
      type: p.type,
      widthMm: p.widthMm,
      ...(curve ? { innerRadiusMm: p.innerRadiusMm, angleDeg: p.angleDeg } : { lengthMm: p.lengthMm }),
      artworkPaddingMm: 6,
    },
  };
}
function hardware(kind: string, brand: string): Artwork {
  const light = brand === 'fleischmann' ? '#d7d8d3' : '#c0c7cc';
  if (kind === 'guardrail')
    return {
      body:
        rect(0, 8, 240, 20, light, '#858c90') +
        Array.from({ length: 8 }, (_, i) => rect(i * 32 + 5, 23, 5, 28, '#787e80')).join(''),
      bounds: [0, 0, 240, 52],
    };
  if (kind === 'bridge')
    return {
      body: rect(0, 0, 220, 22, light, '#697378') + rect(18, 22, 28, 90, '#626a6d') + rect(174, 22, 28, 90, '#626a6d'),
      bounds: [0, 0, 220, 112],
    };
  return {
    body:
      rect(0, 0, 130, 65, '#292e32', '#808b93') +
      rect(12, 12, 106, 24, '#414b43') +
      rect(20, 43, 16, 12, '#ad3a3f') +
      rect(94, 43, 16, 12, '#373d44'),
    bounds: [0, 0, 130, 65],
  };
}
/** One brand's pack: where it goes, its identity, nominal road and the evidence behind it. */
interface PackSpec {
  dir: string;
  id: string;
  title: string;
  manufacturer: string;
  scale: string;
  kind?: string;
  width: number;
  spacing: number | null;
  color: string;
  sources: Source[];
  issues: SourceIssue[];
  intro: string[];
  excluded?: string[];
  /** A short remark under the pack's name in the builder. */
  remark?: string;
}
/** Options of a pack's add(): `qty` null means no product of its own; `mirror` false forbids reflection. */
interface AddOptions {
  params?: SF.PieceParameters | null;
  sku?: string;
  qty?: number | null;
  notes?: string[];
  dimensions?: PublishedDimensions;
  sources?: string[];
  roadCount?: number | null;
  mirror?: boolean;
}
function make({
  dir,
  id,
  title,
  manufacturer,
  scale,
  kind = 'slotted',
  width,
  spacing,
  color,
  sources,
  issues,
  intro,
  excluded = [],
  remark,
}: PackSpec) {
  const root = path.join(base, dir),
    pieces: PackPiece[] = [],
    products: Product[] = [],
    art = new Map<string, Artwork>();
  fs.mkdirSync(path.join(root, 'assets'), { recursive: true });
  const pack = {
    format: 'slotforge.track-pack',
    formatVersion: '0.1-draft',
    id: 'slotforge.' + id,
    version: '0.1.0-design',
    title,
    ...(remark ? { remark } : {}),
    manufacturer,
    date: '2026-10-30',
    units: 'mm',
    modelScale: scale,
    trackSystem: kind,
    status: kind === 'slotless' ? 'reference-only' : 'nominal-planning',
    runtime: { containsExecutableCode: false },
    scope: {
      basis: 'Initial documented selection of road pieces and track-mounted accessories.',
      availability:
        'Historical and current products are mixed; catalogue inclusion does not imply current availability.',
      excluded,
    },
    defaults: {
      trackWidthMm: width,
      laneSpacingMm: spacing,
      status: 'nominal',
      note: 'Car scale is descriptive. Physical dimensions are millimetres. Centred slot offsets are a nominal model, not manufacturing tolerances.',
    },
    visualStyle: {
      basis:
        'Original schematic SVG interpretations of the cited product/catalogue illustrations; connector details are illustrative.',
      road: color,
    },
    sources,
    sourceIssues: issues,
    pieces,
    products,
    outstanding: issues.map(i => i.detail),
  };
  function add(
    code: string,
    name: string,
    category: string,
    v: Artwork,
    {
      params = null,
      sku = code,
      qty = null,
      notes = [],
      dimensions = {},
      sources: sourceIds = pack.sources.map(s => s.id),
      roadCount = 1,
      mirror = true,
    }: AddOptions = {}
  ) {
    const pid = id + ':' + code,
      geometry = params
        ? {
            template: params.type,
            parameters: params,
            derived: G.derive(params),
            status: 'nominal-published-envelope-derived-slots',
          }
        : null;
    const piece = {
      id: pid,
      revision: 1,
      name,
      manufacturerSku: sku,
      category,
      kind: 'piece',
      systems: [id],
      asset: 'assets/' + code + '.svg',
      physicalTrackPieces: roadCount,
      physicalAccessoryPieces: roadCount === 0 ? 1 : 0,
      geometry,
      ...(!geometry &&
      v.planning &&
      JSON.stringify(v.bounds) === JSON.stringify(G.derive({ ...v.planning, laneCount: 1, laneSpacingMm: 0 }).boundsMm)
        ? { referencePlan: v.planning }
        : {}),
      preview: {
        status: geometry ? 'nominal-dimension-model' : 'reference-only',
        representation: 'top-view',
        bounds: v.bounds,
        units: geometry ? 'mm' : 'illustrative-coordinate-units',
      },
      capabilities: {
        preview: true,
        nominalSnap: !!geometry,
        nominalLaneLength: !!geometry,
        nominalBorderFit: false,
        exactFit: false,
      },
      mirror: {
        mode: mirror ? 'reorient-same-piece' : 'forbidden',
        note: mirror
          ? 'Reorient the same road section.'
          : 'Handed artwork or directional components; reflection does not create the physical counterpart.',
      },
      publishedDimensions: dimensions,
      evidence: {
        sources: sourceIds,
        identity: 'published',
        geometry: geometry ? 'nominal-with-documented-assumptions' : 'unresolved',
        missing: geometry
          ? ['Connector outline, slot edge offsets and manufacturing tolerances']
          : ['Validated footprint / slot connectivity; reference artwork supplies no calculated route'],
      },
      notes,
    };
    pieces.push(piece);
    art.set(pid, v);
    fs.writeFileSync(path.join(root, piece.asset), G.svg(v.body, v.bounds, name, notes.join(' ')));
    // A part letter or a variant is not a retail SKU. Composite retail products are added explicitly below.
    if (qty !== null) products.push({ sku, name, contents: [{ pieceId: pid, quantity: qty }], sourceIds });
    return piece;
  }
  function finish() {
    publish({
      root,
      pack,
      art,
      defs: '',
      introduction: [
        `Model scale ${scale}; ${kind === 'slotless' ? 'slotless surfaces' : 'two-slot track'}. All physical dimensions are in millimetres.`,
        ...intro,
      ],
      featured: pieces
        .slice(0, 9)
        .map(p => [p.id, p.name, p.geometry ? 'Nominal planning geometry' : 'Reference artwork']),
    });
    require('./navigation.cts')(root);
    fs.writeFileSync(
      path.join(root, 'README.txt'),
      `${title}\nModel scale: ${scale}; ${kind}; physical units: mm.\n\n${intro.join('\n\n')}\n\nMeasurement gaps:\n${issues.map(i => '- ' + i.detail).join('\n')}\n\nSources and per-piece evidence: pack.json. Open index.html for original SVG artwork.\nRebuild: node track-packs/tools/build-additional-packs.cts\n`
    );
  }
  return { add, pack, finish, art };
}
const afx = make({
  dir: 'afx-racing',
  remark: 'Modern Tomy connectors',
  id: 'afx-racing',
  title: 'AFX Racing / Tomy',
  manufacturer: 'AFX Racing',
  scale: 'HO / 1:64',
  width: 76.2,
  spacing: 34.925,
  color: '#1c1e20',
  sources: [
    {
      id: 'afx-products',
      title: 'AFX Racing manufacturer track range',
      url: 'https://afxracing.com/product-category/track-products/',
      note: 'Product names, inch sizes, angles, SKUs, retail quantities and appearance; includes page 2.',
    },
    {
      id: 'afx-straights',
      title: 'AFX Racing manufacturer straight tracks',
      url: 'https://afxracing.com/product-tag/straight-tracks/',
    },
    {
      id: 'ho-builder',
      title: 'A. Whorton: HO track building, January 2021',
      url: 'https://thorl.weebly.com/uploads/1/4/5/0/14500264/ho_track_building_guide.pdf',
      note: 'Independent track builder. Explains modern Tomy and vintage Aurora connector distinction and the curved-track family.',
    },
    {
      id: 'width-radius',
      title: 'Owner discussion: AFX/Tomy track dimensions',
      url: 'https://www.slotcarillustrated.com/forum/scale-racing/ho-scale-slot-cars/36902-afx-tommy-track-dimensions',
      note: 'Owner-reported 3-inch width; named curve radius is the outer road edge. Not a manufacturer tolerance drawing.',
    },
    {
      id: 'slot-spacing',
      title: 'Owner observations: HO track lane spacing',
      url: 'https://www.slotcarillustrated.com/forum/scale-racing/ho-scale-slot-cars/1699663-track-lane-spacing-opinions-observations-vs-width-of-newer-cars',
      note: 'Owner-reported Tomy/AFX 1.375-inch slot spacing (34.925 mm). Do not substitute Tyco 1.5-inch spacing.',
    },
  ],
  issues: [
    {
      field: 'Legacy Aurora',
      detail:
        'This pack models modern Tomy/AFX connectors. Vintage Aurora A/FX has different connectors and is excluded; no direct compatibility is claimed.',
    },
    {
      field: 'Nominal dimensions',
      detail:
        '76.2 mm road width, 34.925 mm slot spacing and outer-edge radius convention use published owner observations. Centred edge offsets are derived; verify before a precision build.',
    },
    {
      field: 'Special pieces',
      detail:
        'Banked turns, hairpin, crossovers, chicane and terminal housing use approximate dimensions from the catalogue drawings, so they place, snap and measure like the other pieces.',
    },
  ],
  intro: [
    'Black plain road with narrow paired rails, small mounting holes and no Carrera centre dashes. Inch dimensions are converted using exactly 25.4 mm per inch.',
    'Modern AFX / Tomy only. Vintage Aurora A/FX is not connector-compatible. Core flat roads use nominal lengths; special shapes use approximate dimensions from the catalogue drawings.',
  ],
  excluded: ['Vintage Aurora A/FX and Aurora Model Motoring', 'Car/chassis spares', 'Unmeasured aftermarket borders'],
});
const ap = (L: number) => ({
  type: 'straight',
  lengthMm: Number(L.toFixed(6)),
  widthMm: 76.2,
  laneCount: 2,
  laneSpacingMm: 34.925,
});
for (const [sku, inch] of [
  ['70600', 15],
  ['70601', 9],
  ['70608', 6],
  ['70607', 3],
] as [string, number][]) {
  const p = ap(inch * 25.4);
  afx.add(sku, `Straight · ${p.lengthMm} mm (${inch}″)`, 'Straights', road(p, 'afx'), {
    params: p,
    qty: 2,
    dimensions: { lengthInches: inch, lengthMm: p.lengthMm },
    notes: ['Manufacturer length; width and slot spacing from owner reports. Slot edge offsets centred nominally.'],
  });
}
for (const [sku, r, a] of [
  ['70611', 6, 45],
  ['70602', 9, 90],
  ['70603', 9, 45],
  ['70609', 12, 45],
  ['70613', 15, 45],
  ['70621', 18, 45],
] as [string, number, number][]) {
  const p = {
    type: 'curve',
    innerRadiusMm: Number(((r - 3) * 25.4).toFixed(6)),
    widthMm: 76.2,
    angleDeg: a,
    laneCount: 2,
    laneSpacingMm: 34.925,
  };
  afx.add(sku, `${r}″ radius curve · ${a}°`, 'Curves', road(p, 'afx'), {
    params: p,
    qty: 2,
    dimensions: { namedOuterRadiusInches: r, outerRadiusMm: r * 25.4, angleDeg: a },
    notes: ['Named radius is the outer road edge. Adjacent 3-inch radius steps nest; slot offsets are nominal.'],
  });
}
for (const [sku, name, options] of [
  ['70612', 'Analogue crossover · 228.6 mm', { cross: true }],
  ['70604', 'Squeeze track · 228.6 mm', { squeeze: true }],
  ['70636', 'Dual terminal straight · 381 mm', {}],
] as [string, string, RoadOptions][]) {
  const v = road(ap(sku === '70636' ? 381 : 228.6), 'afx', options);
  if (sku === '70636') {
    v.body += rect(80, 76.2, 80, 35, '#373c41', '#8c959b');
    v.bounds[3] += 35;
  }
  afx.add(sku, name, 'Special track', v, {
    notes: [
      'Reference only. Schematic routes or terminal housing; no straight-road substitution for calculated lengths.',
    ],
  });
}
for (const [sku, r] of [
  ['70622', 9],
  ['70625', 12],
] as [string, number][]) {
  const p = {
    type: 'curve',
    innerRadiusMm: Number(((r - 3) * 25.4).toFixed(6)),
    widthMm: 76.2,
    angleDeg: 45,
    laneCount: 2,
    laneSpacingMm: 34.925,
  };
  afx.add(sku, `Banked curve set · ${r}″`, 'Banked curves', road(p, 'afx', { bank: true }), {
    roadCount: null,
    notes: [
      'Identification view of banked set. Plan projection, transitions and support footprint are unverified. Manufacturer 12-inch page inconsistently says 30 degrees and 1/8 circle; no angle is asserted by this reference.',
    ],
  });
}
afx.add(
  '70614',
  'Hairpin · 3″',
  'Curves',
  road({ type: 'curve', innerRadiusMm: 8, widthMm: 68.2, angleDeg: 180, laneCount: 2, laneSpacingMm: 34.925 }, 'afx'),
  {
    notes: [
      'Manufacturer names a 3-inch hairpin. Illustration is schematic, not a validated concentric two-slot route. Includes separate curb parts at retail.',
    ],
  }
);
for (const side of ['left', 'right'])
  afx.add('70617-' + side, 'Chicane · ' + side, 'Special track', road(ap(228.6), 'afx', { squeeze: true }), {
    sku: '70617',
    notes: [
      'One of the set’s two S-bends, left and right. Length and sideways step are estimated from the product photo.',
    ],
  });
afx.finish();

const go = make({
  dir: 'carrera-go',
  id: 'carrera-go',
  title: 'Carrera GO!!!',
  manufacturer: 'Carrera',
  scale: '1:43',
  width: 114,
  spacing: 60,
  color: '#303236',
  sources: [
    {
      id: 'go-manufacturer',
      title: 'Carrera GO!!! manufacturer accessories',
      url: 'https://carrera-toys.com/de-eu/collections/landingpage-go-zubehor',
    },
    {
      id: 'go-plan',
      title: 'Carrera Zandvoort Park Circuit: manufacturer parts and lengths',
      url: 'https://backend.carrera-toys.com/api/cms/download/352942',
    },
    {
      id: 'go-catalogue',
      title: 'Carrera 2013 international catalogue',
      url: 'https://www.carreraclub.com/fileadmin/user_upload/downloads/Carrera_Catalogue_ROW_2013_screen.pdf',
      note: 'Manufacturer catalogue archived by Carrera Club; GO special pieces, product photos and 61658 mixed-length retail pack.',
    },
    {
      id: 'go-measurements',
      title: 'Joe’s Carrera GO!!!: original technical measurements',
      url: 'https://www.go143.de/technische-daten-der-go/',
      note: 'Independent measurements: 114 mm road width, 60 mm slot spacing, R1/R2 diameters. Slot offsets are centred nominally.',
    },
  ],
  issues: [
    {
      field: 'Geometry basis',
      detail:
        'Lengths and identities use Carrera documents; width, spacing and R1/R2 road-edge diameters use independent published measurements. Exact mould tolerances are not established.',
    },
    {
      field: 'Special and elevated pieces',
      detail:
        'Crossovers, narrow sections, banking, junctions and switches use approximate dimensions from the catalogue drawings. Heights of banking and loops are not modelled.',
    },
    {
      field: 'R3',
      detail:
        'R3 identity/45-degree angle is published, but its road-edge diameter remains unverified in this pack; no buildable model is supplied.',
    },
  ],
  intro: [
    'Compact 1:43 road with paired rails, white edge lines and centre dashes. R1 and R2 road edges nest at 228 mm radius.',
    'GO!!! is a distinct connector family from Carrera Evolution/Digital and Hybrid. Special-piece art is available through reference placement. Digital 143 electrical operation is not simulated.',
  ],
  excluded: ['Carrera FIRST', 'Build ’n Race decorative structures', 'Unverified aftermarket borders'],
});
const gp = (L: number) => ({ type: 'straight', lengthMm: L, widthMm: 114, laneCount: 2, laneSpacingMm: 60 });
for (const [code, L, sku, qty] of [
  ['61602', 342, '20061602', 2],
  ['61656', 171, '20061656', 4],
  ['61658-114', 114, '20061658', null],
  ['61658-100', 100, '20061658', null],
] as [string, number, string, number | null][]) {
  const p = gp(L);
  go.add(code, `Straight · ${L} mm`, 'Straights', road(p, 'go'), {
    params: p,
    sku,
    qty,
    dimensions: { lengthMm: L, widthMm: 114 },
    notes: [
      'Nominal centred slots at 27 mm and 87 mm. The 61658 retail box contains three 100 mm and three 114 mm sections.',
    ],
  });
}
go.pack.products.push({
  sku: '20061658',
  name: 'Straights · 100 / 114 mm',
  contents: [
    { pieceId: 'carrera-go:61658-100', quantity: 3 },
    { pieceId: 'carrera-go:61658-114', quantity: 3 },
  ],
  sourceIds: ['go-plan', 'go-catalogue'],
});
for (const [code, r, a, qty] of [
  ['61603', 1, 90, 2],
  ['61611', 1, 45, 4],
  ['61617', 2, 45, 4],
] as [string, number, number, number][]) {
  const p = { type: 'curve', innerRadiusMm: r * 114, widthMm: 114, angleDeg: a, laneCount: 2, laneSpacingMm: 60 };
  go.add(code, `R${r} curve · ${a}°`, 'Curves', road(p, 'go'), {
    params: p,
    sku: '200' + code,
    qty,
    dimensions: { innerRadiusMm: p.innerRadiusMm, outerRadiusMm: p.innerRadiusMm + 114, angleDeg: a },
    notes: [
      'Road radii from published independent diameter measurements. Slot positions are derived from 60 mm spacing.',
    ],
  });
}
for (const [code, name, L, opts] of [
  ['61609', 'Analogue crossover', 228, { cross: true }],
  ['61610', 'Narrow section', 228, { squeeze: true }],
  ['61616', 'Junction', 342, {}],
  ['61618', 'Mechanical switch', 342, { cross: true }],
  ['61530', 'GO!!! connecting straight', 114, { start: true }],
  ['61647', 'Chicane', 228, { squeeze: true }],
] as [string, string, number, RoadOptions][]) {
  const v = road(gp(L), 'go', opts);
  if (code === '61616') v.body += rect(L / 2 - 57, -60, 114, 234, '#303236', '#8a8e90');
  if (code === '61530') {
    v.body += rect(8, 114, 98, 35, '#292f34', '#8a8e90');
    v.bounds[3] += 35;
  }
  go.add(code, name, 'Special track', v, {
    sku: '200' + code,
    notes: [
      'Reference only. Routes, complete occupied envelope or connector arrangement remain unvalidated; SVG size is illustrative.',
    ],
  });
}
for (const [code, r, a, bank] of [
  ['61645', 3, 45, false],
  ['61612', 1, 45, true],
  ['61646', 2, 45, true],
] as [string, number, number, boolean][])
  go.add(
    code,
    `${bank ? 'Banked ' : ''}R${r} curve · ${a}°`,
    'Curves',
    road({ type: 'curve', innerRadiusMm: r * 114, widthMm: 114, angleDeg: a, laneCount: 2, laneSpacingMm: 60 }, 'go', {
      bank,
    }),
    {
      sku: '200' + code,
      notes: ['Reference-only identification. Radius / banked projection is not a verified fit model.'],
    }
  );
go.add('61651', 'Guardrail fence', 'Accessories', hardware('guardrail', 'go'), {
  sku: '20061651',
  roadCount: 0,
  notes: ['Side-view identification. Installed plan footprint is unverified.'],
});
go.add('61604', 'Fly-over bridge', 'Accessories', hardware('bridge', 'go'), {
  sku: '20061604',
  roadCount: null,
  notes: ['Schematic elevation; no road or support dimensions are asserted.'],
});
go.add(
  '61613',
  'Looping set',
  'Accessories',
  {
    body:
      P('M 20 110 C -30 -30 200 -30 150 110', 'none', '#343b40', 32) +
      P('M 20 110 C -30 -30 200 -30 150 110', 'none', '#c0c5c8', 3),
    bounds: [0, -10, 180, 140],
  },
  {
    sku: '20061613',
    roadCount: null,
    notes: ['Side-view illustration. Loop elevation and approach transitions cannot be inferred from a flat curve.'],
  }
);
go.finish();

const fl = make({
  dir: 'fleischmann-auto-rallye',
  remark: '90 mm slot spacing assumed',
  id: 'fleischmann-auto-rallye',
  title: 'Fleischmann Auto-Rallye',
  manufacturer: 'Fleischmann',
  scale: '1:32',
  width: 180,
  spacing: 90,
  color: '#262829',
  sources: [
    {
      id: 'fl-catalogue',
      title: 'Fleischmann Auto-Rallye manufacturer catalogue 1968–1969',
      url: 'https://finslot.net/arkisto/wp-content/uploads/2022/03/Fleischmann-Auto-Rallye-1968-1969-de.pdf',
      pages: [41, 42, 43],
      note: 'Printed pages 41–43 (PDF pages 5–7) visually inspected. 3100/3102/3104 dimensions and 3110/3111/3112 road-edge radii 95/275/455/635 mm.',
    },
  ],
  issues: [
    {
      field: 'Slot spacing',
      detail:
        'The catalogue dimensions road edges, not slot centres. This nominal model assumes two centred slots 90 mm apart in the 180 mm road. Per-lane lengths remain estimates until independently measured.',
    },
    {
      field: 'Historical scope',
      detail:
        'This first selection follows the 1968–1969 catalogue. Later products, including 3123 lane crossover, 3124 hump, 3125 looping and 3154 banked bowl, are outside this pack.',
    },
    {
      field: 'Special pieces',
      detail:
        'Electrical connection housings, junction, chicane, banking and accessories use approximate dimensions from the catalogue drawings.',
    },
  ],
  intro: [
    'Historic black road with broad silver conductors, white edge lines and centre dashes. The manufacturer’s diagram provides three nested flat-curve families: 3110 (90 degrees), 3111 and 3112 (45 degrees).',
    '180 mm road width is published. Slot spacing is a clearly labelled 90 mm nominal assumption; do not treat calculated lane lengths as measured values. This is a separate connector family.',
  ],
  excluded: ['Later Monte Carlo additions', '1:24 cars and electrical spares', 'Unmeasured aftermarket borders'],
});
const fp = (L: number) => ({ type: 'straight', lengthMm: L, widthMm: 180, laneCount: 2, laneSpacingMm: 90 });
for (const [code, L] of [
  ['3100', 370],
  ['3102', 185],
  ['3104', 92.5],
] as [string, number][]) {
  const p = fp(L);
  fl.add(code, `Straight · ${L} mm`, 'Straights', road(p, 'fleischmann'), {
    params: p,
    qty: 1,
    dimensions: { lengthMm: L, widthMm: 180 },
    notes: ['Road dimensions from printed catalogue page 43; slot spacing / edge offsets are nominal assumptions.'],
  });
}
for (const [code, r, ri, a] of [
  ['3110', 1, 95, 90],
  ['3111', 2, 275, 45],
  ['3112', 3, 455, 45],
] as [string, number, number, number][]) {
  const p = { type: 'curve', innerRadiusMm: ri, widthMm: 180, angleDeg: a, laneCount: 2, laneSpacingMm: 90 };
  fl.add(code, `R${r} flat curve · ${a}°`, 'Curves', road(p, 'fleischmann'), {
    params: p,
    qty: 1,
    dimensions: { innerRadiusMm: ri, outerRadiusMm: ri + 180, angleDeg: a },
    notes: [
      'In the manufacturer’s quarter-turn diagram, 3111 and 3112 have a joint at 45 degrees; 3110 is one piece of 90 degrees. Road edges nest without gaps. Slot centres remain nominal.',
    ],
  });
}
for (const [code, name, L, opts] of [
  ['3115', 'Connecting straight', 370, {}],
  ['3121', 'Narrowing section', 185, { squeeze: true }],
  ['3122', 'Narrow-lane straight', 185, {}],
] as [string, string, number, RoadOptions][]) {
  const v = road(fp(L), 'fleischmann', opts);
  if (code === '3115') {
    v.body += rect(145, 72, 60, 36, '#41484c', '#838c92');
  }
  fl.add(code, name, 'Special track', v, {
    dimensions: { roadLengthMm: L, roadWidthMm: 180 },
    notes: [
      'Road rectangle published; occupied housing / nonstandard slot details remain unvalidated. Reference artwork only.',
    ],
  });
}
const junction = road(fp(180), 'fleischmann');
junction.body +=
  rect(40, -50, 100, 280, '#262829', '#a9b0b2') + P('M 65 -50 V 230 M 115 -50 V 230', 'none', '#b8c1c6', 10);
junction.bounds = [0, -50, 180, 280];
fl.add('3120', 'Crossing / junction', 'Special track', junction, {
  dimensions: { catalogueDimensionsMm: [180, 100] },
  notes: [
    'Catalogue labels 180 × 100 mm; complete combined outline and all route connections are not resolved. Illustration deliberately not used as measured geometry.',
  ],
});
for (const [code, r] of [
  ['3151', 1],
  ['3152', 2],
] as [string, number][])
  fl.add(
    code,
    `Banked curve · R${r + 1} · 30°`,
    'Banked curves',
    road(
      { type: 'curve', innerRadiusMm: 95 + r * 180, widthMm: 180, angleDeg: 30, laneCount: 2, laneSpacingMm: 90 },
      'fleischmann',
      { bank: true }
    ),
    {
      dimensions: { angleDeg: 30 },
      notes: [
        'Manufacturer specifies six 30-degree banked segments for a half turn. Top-view radii and projection are illustrative.',
      ],
    }
  );
fl.add('3400', 'Guardrail', 'Accessories', hardware('guardrail', 'fleischmann'), {
  roadCount: 0,
  notes: ['Side-view identification; flexible mounting outline unmeasured.'],
});
fl.add('3401', 'Bridge pillar set', 'Accessories', hardware('bridge', 'fleischmann'), {
  roadCount: 0,
  notes: ['Schematic side-view hardware, not a road bridge or measured room-fit outline.'],
});
fl.add('3150', 'Adjustable banking support', 'Accessories', hardware('bridge', 'fleischmann'), {
  roadCount: 0,
  notes: ['Height-adjustable banking hardware. Side-view identification only.'],
});
fl.finish();

const hy = make({
  dir: 'carrera-hybrid',
  id: 'carrera-hybrid',
  title: 'Carrera Hybrid',
  manufacturer: 'Carrera',
  scale: '1:50',
  kind: 'slotless',
  width: 250,
  spacing: null,
  color: '#272b2e',
  sources: [
    {
      id: 'hy-manufacturer',
      title: 'Carrera Hybrid manufacturer overview and dimensional FAQ',
      url: 'https://carrera-toys.com/en-eu/pages/overview-page-hybrid-overview',
      note: '1:50 scale; slotless; 433 × 250 mm straight; standard curve centre radius 375 mm.',
    },
    {
      id: 'hy-pack1',
      title: 'Carrera Hybrid Track Pack 1',
      url: 'https://carrera-toys.com/en/products/50052001-track-pack-1',
      note: 'Six straights, two left and two right curves.',
    },
    {
      id: 'hy-r2',
      title: 'Carrera Hybrid R2 / 30° curves',
      url: 'https://carrera-toys.com/en/products/50052004-curves-radius-2-30-2x-l-2x-r',
    },
    {
      id: 'hy-r1-30',
      title: 'Carrera Hybrid R1 / 30° curves',
      url: 'https://carrera-toys.com/en/products/50052010-curves-radius-1-30deg-2x-l-2x-r',
      note: 'Manufacturer lists this product as pre-order; catalogue presence is not availability.',
    },
    {
      id: 'hy-owner',
      title: 'Carrera Fun: own Hybrid track examination',
      url: 'https://www.carrera-fun.com/?p=7909&lang=en',
      note: 'Original examination with photos, part letters, 60-degree standard curve, R2 road edges, handed red/blue borders and directional markings.',
    },
  ],
  issues: [
    {
      field: 'Slotless support',
      detail:
        'Hybrid supports approximate visual planning with magnetic road ends. Slot routes, calculated lap lengths and slot-car preview are not supplied.',
    },
    {
      field: 'Handed pieces',
      detail:
        'Left and right are separate physical parts with directional red/blue edge markings. They are listed separately; reflecting artwork does not make the opposite physical part.',
    },
    {
      field: 'Dimensions',
      detail:
        'Standard straight and standard curve envelope use manufacturer dimensions. R2 dimensions use the cited independent examination. Special surfaces / accessories have incomplete footprints and remain schematic.',
    },
  ],
  intro: [
    'Slotless black surfaces with red/white and blue/white edge strips, without metallic rails or guide slots. Standard straight: 433 × 250 mm; standard curve: 375 mm centre radius.',
    'Click road pieces to build a visual layout with approximate magnetic ends. PDF exports include the layout and piece quantities. Slot routes, lap lengths and slot-car preview are not supplied. Red/blue edges distinguish left- and right-hand physical parts.',
  ],
  excluded: ['Free-driving simulation', 'Digital slot-switch routes', 'Unreleased or unverified special geometry'],
});
const hp = { type: 'straight', lengthMm: 433, widthMm: 250, laneCount: 2, laneSpacingMm: 100 };
for (const [code, name, start] of [
  ['A', 'Start / finish straight · 433 mm', true],
  ['B', 'Standard straight · 433 mm', false],
] as [string, string, boolean][])
  hy.add(code, name, 'Straights', road(hp, 'hybrid', { start }), {
    sku: 'Part ' + code,
    mirror: false,
    dimensions: { lengthMm: 433, widthMm: 250 },
    notes: [
      'Published manufacturer envelope; reference-only surface, no slots. Part letter is not a separately sold SKU.',
    ],
  });
for (const [code, ri, a, label, sku] of [
  ['C', 250, 60, 'R1 left', 'Part C'],
  ['D', 250, 60, 'R1 right', 'Part D'],
  ['G', 1000, 30, 'R2 left', '50052004 / G'],
  ['H', 1000, 30, 'R2 right', '50052004 / H'],
  ['R1-30-L', 250, 30, 'R1 left', '50052010 / L'],
  ['R1-30-R', 250, 30, 'R1 right', '50052010 / R'],
] as [string, number, number, string, string][]) {
  const v = road(
    { type: 'curve', innerRadiusMm: ri, widthMm: 250, angleDeg: a, laneCount: 2, laneSpacingMm: 100 },
    'hybrid'
  );
  if (label.includes('left')) {
    v.planning.reflectX = true;
  }
  if (label.includes('left')) v.body = `<g transform="translate(${v.bounds[2]} 0) scale(-1 1)">${v.body}</g>`;
  hy.add(code, `${label} curve · ${a}°`, 'Curves', v, {
    sku,
    mirror: false,
    dimensions: { innerRadiusMm: ri, outerRadiusMm: ri + 250, angleDeg: a },
    notes: [
      'Reference-only slotless road. Left/right are different directional physical pieces, not ordinary mirrored slot track. Check the product page for availability; the R1/30 variant is listed as pre-order.',
    ],
  });
}
for (const [code, name] of [
  ['E', 'Hairpin left · 180°'],
  ['F', 'Hairpin right · 180°'],
]) {
  const v = road(
    { type: 'curve', innerRadiusMm: 100, widthMm: 250, angleDeg: 180, laneCount: 2, laneSpacingMm: 100 },
    'hybrid'
  );
  if (code === 'E') {
    v.planning.reflectX = true;
  }
  if (code === 'E') v.body = `<g transform="translate(${v.bounds[2]} 0) scale(-1 1)">${v.body}</g>`;
  hy.add(code, name, 'Curves', v, {
    sku: '50052005 / Part ' + code,
    mirror: false,
    notes: [
      'Schematic handed hairpin from published product illustration. Exact inner radius / installed footprint are unverified; this is not a measured fit model.',
    ],
  });
}
{
  const v = road(hp, 'hybrid');
  for (let i = 0; i < 7; i++) v.body += rect(170 + i * 30, 250 - (i + 1) * 27, 11, (i + 1) * 27 - 21, '#e5e7e6');
  hy.add('I', 'Narrow section', 'Special track', v, {
    sku: '50052006 / Part I',
    mirror: false,
    notes: [
      'Original identification drawing of slotless narrowing markings. Surface dimensions and marking positions are schematic, without guide slots.',
    ],
  });
}
hy.pack.products.push(
  {
    sku: '50052001',
    name: 'Track Pack 1',
    contents: [
      { pieceId: 'carrera-hybrid:B', quantity: 6 },
      { pieceId: 'carrera-hybrid:C', quantity: 2 },
      { pieceId: 'carrera-hybrid:D', quantity: 2 },
    ],
    sourceIds: ['hy-pack1'],
  },
  {
    sku: '50052004',
    name: 'R2 / 30° curves',
    contents: [
      { pieceId: 'carrera-hybrid:G', quantity: 2 },
      { pieceId: 'carrera-hybrid:H', quantity: 2 },
    ],
    sourceIds: ['hy-r2'],
  },
  {
    sku: '50052010',
    name: 'R1 / 30° curves (pre-order)',
    contents: [
      { pieceId: 'carrera-hybrid:R1-30-L', quantity: 2 },
      { pieceId: 'carrera-hybrid:R1-30-R', quantity: 2 },
    ],
    sourceIds: ['hy-r1-30'],
  }
);
hy.finish();

// Polistil (Policar 1/32, 1970–2000): 175 mm road, two slots 90 mm apart. The radii come from seven tCAD plans whose
// lap lengths they reproduce to within 4 mm. R1 is the size at which a figure eight closes: its 60° crossing takes
// 2√3 radii of straight, which is three 300 mm straights. R2 and R3 nest around it, one road width out each.
const PW = 175,
  PS = 90,
  R1 = 900 / (2 * Math.sqrt(3)),
  inner = (r: number) => Number((R1 - PW / 2 + PW * (r - 1)).toFixed(2)),
  // A231 is a wide sweep, not a fourth nesting size: about 2,437 mm to the middle of the road.
  WIDE = 2349;
const po = make({
  dir: 'polistil',
  remark: 'Curve radii worked out from track plans',
  id: 'polistil',
  title: 'Polistil 1/32 (A series)',
  manufacturer: 'Polistil / Policar (APS-Politoys)',
  scale: '1:32',
  width: PW,
  spacing: PS,
  color: '#2b2d2f',
  sources: [
    {
      id: 'po-history',
      title: 'Policar.info: Policar and Polistil in the 1960s and 1970s',
      url: 'https://www.policar.info/policar-polistil-anni-60',
      note: 'A8 straight 300 mm by 175 mm wide, unchanged until production ended in the late 1990s; the earlier APS track (P series) was 220 mm by 150 mm and does not fit.',
    },
    {
      id: 'po-list',
      title: 'Policar.info piece lists: Policar 1/32 and Champion 175',
      url: 'https://www.policar.info/db-list.aspx?s=175',
      note: 'Part numbers and names: A8, A23, A24, A9, A43, A14, A44, A231, A12, A26, A27, A21, A206, A207, A16, A15, A219 and accessories. Also https://www.policar.info/db-list.aspx?s=132.',
    },
    {
      id: 'po-forum',
      title: 'TuttoSlot forum: Polistil track measurements and radii',
      url: 'https://www.tuttoslot.it/forum/topic.asp?TOPIC_ID=21004',
      note: 'Two A14 (30°, radius 2) make the outer ring of one A9 (60°, radius 1), so the sizes share a centre. A8 measured 302.5 mm; road 176 mm (topic 14747); slot 3 mm wide (topic 718).',
    },
    {
      id: 'po-tcad',
      title:
        'Policar.info: Polistil layouts planned in tCAD (Otto, Monza, 6 lanes, Nürburgring, Brands Hatch, Hockenheim)',
      url: 'https://www.policar.info/tcad-view.aspx?f=polistil-otto.htm',
      note: 'Parts lists with lap lengths, and plans drawn to scale. Radii solved from seven layouts; slot spacing measured on the Otto plan (90.3 mm) and from the Hockenheim lane difference (90.7 mm).',
    },
  ],
  issues: [
    {
      field: 'Curve radii',
      detail:
        'Worked out, not published: R1, R2 and R3 are 259.8, 434.8 and 609.8 mm to the middle of the road, and the 5° A231 about 2,437 mm (within some 10 mm). They reproduce the lap lengths of seven tCAD layouts to within 4 mm.',
    },
    {
      field: 'Slot spacing',
      detail: 'Forum figures are 87.5 mm and "about 90 mm"; the tCAD plans use 90 mm, and so does this pack.',
    },
    {
      field: 'Special pieces',
      detail:
        'Lane changer, chicane, pit lane and lap counter pieces are named as 300 mm straights; their slot shapes are approximated.',
    },
    {
      field: 'APS track',
      detail:
        'The 1963–1969 APS-Policar track (P series, 220 mm straights, 150 mm wide) is a different, incompatible system and is not in this pack.',
    },
  ],
  intro: [
    'The Polistil track sold from 1970 until the late 1990s: 300 mm straights, 175 mm road, three nesting curve sizes in 60°, 30° and 15° pieces, and a wide 5° sweep.',
    'The 175 mm width and the straight lengths are published. Curve radii and the 90 mm slot spacing are worked out from track plans rather than published; straights have been measured at 302.5 mm, so a real track can come out slightly longer. Modern Policar track needs its P046 adapter to join this.',
  ],
  excluded: [
    'APS-Policar P series (1963–1969)',
    'Champion 80 and other smaller scales',
    'Rally and Dune Buggy special curves',
  ],
});
const pp = (L: number) => ({ type: 'straight', lengthMm: L, widthMm: PW, laneCount: 2, laneSpacingMm: PS });
for (const [code, L, name] of [
  ['A8', 300, 'Straight · 300 mm'],
  ['A23', 150, 'Half straight · 150 mm'],
  ['A24', 75, 'Quarter straight · 75 mm'],
] as [string, number, string][]) {
  const p = pp(L);
  po.add(code, name, 'Straights', road(p, 'polistil'), {
    params: p,
    qty: 1,
    sources: ['po-history', 'po-list'],
    dimensions: { lengthMm: L, widthMm: PW },
    notes: ['Published length and width; slot spacing is the nominal 90 mm.'],
  });
}
for (const [code, name, ri, angle] of [
  ['A9', 'R1 curve', inner(1), 60],
  ['A43', 'R1 curve', inner(1), 30],
  ['A14', 'R2 curve', inner(2), 30],
  ['A44', 'R3 curve', inner(3), 15],
  ['A231', 'Wide curve', WIDE, 5],
] as [string, string, number, number][]) {
  const p = { type: 'curve', innerRadiusMm: ri, widthMm: PW, angleDeg: angle, laneCount: 2, laneSpacingMm: PS };
  po.add(code, `${name} · ${angle}°`, 'Curves', road(p, 'polistil'), {
    params: p,
    qty: 1,
    sources: ['po-list', 'po-forum', 'po-tcad'],
    dimensions: { angleDeg: angle, estimatedInnerRadiusMm: ri },
    notes: [
      `Angle published. Radius worked out from tCAD layouts: inner edge ${ri} mm` +
        (ri === WIDE
          ? ' (within some 10 mm). A wide sweep that does not nest with the others.'
          : '; R1, R2 and R3 nest.'),
    ],
  });
}
for (const [code, name, opts] of [
  ['A12', 'Power straight · 300 mm', {}],
  ['A26', 'Lap counter straight · 300 mm', {}],
  ['A219', 'Start straight · 300 mm', { start: true }],
  ['A27', 'Lane changer · 300 mm', { cross: true }],
  ['A21', 'Chicane · 300 mm', { squeeze: true }],
] as [string, string, RoadOptions][])
  po.add(code, name, 'Special track', road(pp(300), 'polistil', opts), {
    sources: ['po-list'],
    dimensions: { roadLengthMm: 300, roadWidthMm: PW },
    notes: ['Named as a 300 mm straight; the slot shape and fittings are approximated.'],
  });
for (const [code, name] of [
  ['A206', 'Pit lane entry'],
  ['A207', 'Pit lane exit'],
] as [string, string][])
  po.add(code, name, 'Special track', road(pp(300), 'polistil'), {
    sources: ['po-list'],
    mirror: false,
    notes: ['Assumed 300 mm long; length and pit lane shape are approximated, not measured.'],
  });
for (const [code, r, angle] of [
  ['A16', 1, 60],
  ['A15', 2, 30],
] as [string, number, number][])
  po.add(
    code,
    `Banked curve "parabolica" · R${r} · ${angle}°`,
    'Banked curves',
    road(
      { type: 'curve', innerRadiusMm: inner(r), widthMm: PW, angleDeg: angle, laneCount: 2, laneSpacingMm: PS },
      'polistil',
      { bank: true }
    ),
    {
      sources: ['po-list'],
      dimensions: { angleDeg: angle },
      notes: ['Banked; plan-view radius estimated as the flat curve of the same size.'],
    }
  );
po.add('A20', 'Guardrail', 'Accessories', hardware('guardrail', 'polistil'), {
  roadCount: 0,
  sources: ['po-list'],
  notes: ['Side guardrail; length approximated.'],
});
po.add('A10', 'Bridge pylon', 'Accessories', hardware('bridge', 'polistil'), {
  roadCount: 0,
  sources: ['po-list'],
  notes: ['Bridge support; size approximated.'],
});
po.finish();

// SCX Compact 1:43: 114 mm road, two slots 57 mm apart. The radii come from the layout sizes, piece counts and track
// lengths of five sets in the 2021 and 2026 SCX catalogues, which they reproduce to within 4 cm (three to within 1 cm).
const XCW = 114,
  XCS = 57;
const xc = make({
  dir: 'scx-compact',
  remark: 'Curve radii worked out from catalogue layouts',
  id: 'scx-compact',
  title: 'SCX Compact',
  manufacturer: 'SCX',
  scale: '1:43',
  width: XCW,
  spacing: XCS,
  color: '#2a2c2e',
  sources: [
    {
      id: 'xc-2021',
      title: 'SCX manufacturer catalogue 2021, pp. 5–8 and 20–21',
      url: 'https://www.gaugemasterretail.com/media/downloads/SCXCatalogue2021_11_15.pdf',
      note: '342 and 228 mm straights and the standard 90° curve (C10276X100). Piece counts, layout sizes and track lengths of Speed Masters (114 × 114 cm, 3.66 m) and Crazy Rally (6.6 m).',
    },
    {
      id: 'xc-2026',
      title: 'SCX manufacturer catalogue 2026, printed pp. 64–68 and 76–79',
      url: 'https://www.gaugemasterretail.com/media/downloads/SCX_Catalogue_2026.pdf',
      note: '114 mm straight, 45° curve and connection track in set contents; Kids Race (94 × 45.6 cm, 2.30 m); item numbers and pictures of the special pieces.',
    },
    {
      id: 'xc-forum',
      title: 'Slot Car Illustrated forum: routed track dimensions, 1/43',
      url: 'https://www.slotcarillustrated.com/forum/scale-racing/-1-43-scale-slot-cars/63113-routed-track-dimensions',
      note: 'Hobbyist measurement: SCX Compact road 114 mm wide, lanes 57 mm apart.',
    },
    {
      id: 'xc-shop',
      title: 'Amanda’s Hobbies: SCX Compact 1:43 track',
      url: 'https://amandas-hobbies.com/collections/scx-compact-1-43-track',
      note: 'C10472 lane change is as long as the standard straight; C10471 is the R1 banked curve, four sections.',
    },
  ],
  issues: [
    {
      field: 'Curve radii',
      detail:
        'Worked out, not published: 171 mm (90° curve) and 285 mm (45° curve) to the middle of the road. With them, five catalogue sets come within 4 cm of their stated track length.',
    },
    {
      field: 'Width and slot spacing',
      detail:
        'The 114 mm width and 57 mm slot spacing are a hobbyist measurement; the catalogue layout sizes agree with the width.',
    },
    {
      field: 'Banked curve',
      detail:
        'Drawn as R1, 45°: the catalogue picture shows four pieces making a half circle, while a shop lists them as 22.5°.',
    },
    {
      field: 'Special pieces',
      detail:
        'The lap counter track is assumed to be 114 mm long. The looping and ramps are drawn as trackside items: their heights, and the extra distance through the loop, are not counted.',
    },
  ],
  intro: [
    'The small SCX system for 1:43 cars: straights of 342, 228 and 114 mm and two curve sizes that nest. Compact track does not connect to the larger SCX track or to Carrera GO!!!.',
    'Straight lengths are published. Curve radii are worked out from the layouts in the SCX catalogues; width and slot spacing are hobbyist measurements.',
  ],
  excluded: [
    'Bridge supports and barriers that come only in sets',
    'Older curves sold as "interior" 45°: no size found',
  ],
});
const xp = (L: number) => ({ type: 'straight', lengthMm: L, widthMm: XCW, laneCount: 2, laneSpacingMm: XCS });
for (const [code, L, sku, source] of [
  ['342', 342, 'Compact 342', 'xc-2021'],
  ['228', 228, 'Compact 228', 'xc-2021'],
  ['114', 114, 'Compact 114', 'xc-2026'],
] as [string, number, string, string][]) {
  const p = xp(L);
  xc.add(code, `Straight · ${L} mm`, 'Straights', road(p, 'scx-compact'), {
    params: p,
    sku,
    sources: [source, 'xc-forum'],
    dimensions: { lengthMm: L },
    notes: ['Published length. Width and slot spacing are hobbyist measurements.'],
  });
}
for (const [code, r, angle, sku] of [
  ['R1-90', 1, 90, 'Compact 90°'],
  ['R2-45', 2, 45, 'Compact 45°'],
] as [string, number, number, string][]) {
  const p = {
    type: 'curve',
    innerRadiusMm: r * XCW,
    widthMm: XCW,
    angleDeg: angle,
    laneCount: 2,
    laneSpacingMm: XCS,
  };
  xc.add(code, `R${r} curve · ${angle}°`, 'Curves', road(p, 'scx-compact'), {
    params: p,
    sku,
    sources: ['xc-2021', 'xc-2026'],
    dimensions: { angleDeg: angle, estimatedInnerRadiusMm: r * XCW },
    notes: [`Angle published. Radius worked out from catalogue layouts: inner edge ${r * XCW} mm; R1 and R2 nest.`],
  });
}
xc.pack.products.push({
  sku: 'C10276X100',
  name: 'Compact expansion track set',
  contents: [
    { pieceId: 'scx-compact:R1-90', quantity: 4 },
    { pieceId: 'scx-compact:342', quantity: 2 },
    { pieceId: 'scx-compact:228', quantity: 2 },
  ],
  sourceIds: ['xc-2021'],
});
for (const [code, sku, name, L, qty, opts, note] of [
  [
    'connection',
    'Compact connection',
    'Connection track · 114 mm',
    114,
    null,
    {},
    'Length worked out from the Kids Race set.',
  ],
  ['C10275', 'C10275X200', 'Lap counter track · 114 mm', 114, 1, { start: true }, 'Length assumed from the box size.'],
  [
    'C10472',
    'C10472X200',
    'Lane change · 342 mm',
    342,
    2,
    { cross: true },
    'As long as the standard straight; the slots cross once.',
  ],
] as [string, string, string, number, number | null, RoadOptions, string][])
  xc.add(code, name, 'Special track', road(xp(L), 'scx-compact', opts), {
    sku,
    qty,
    sources: ['xc-2026', 'xc-shop'],
    notes: [note],
  });
xc.add(
  'C10471',
  'Banked R1 curve · 45°',
  'Curves',
  road(
    { type: 'curve', innerRadiusMm: XCW, widthMm: XCW, angleDeg: 45, laneCount: 2, laneSpacingMm: XCS },
    'scx-compact',
    { bank: true }
  ),
  {
    sku: 'C10471X200',
    qty: 4,
    sources: ['xc-2026', 'xc-shop'],
    notes: ['Banked; angle read from the catalogue picture.'],
  }
);
xc.add('C10380', 'Double looping set', 'Accessories', hardware('bridge', 'scx-compact'), {
  sku: 'C10380X100',
  qty: 1,
  roadCount: 0,
  sources: ['xc-2021', 'xc-2026'],
  notes: ['Eight single-lane pieces that make two loops. Footprint approximated.'],
});
xc.add('C10520', 'Ramps', 'Accessories', hardware('guardrail', 'scx-compact'), {
  sku: 'C10520X200',
  qty: 1,
  roadCount: 0,
  sources: ['xc-2026'],
  notes: ['Jump ramps that lie on the track. Footprint approximated.'],
});
xc.finish();

// The systems of more-systems.ts, each from its table.
for (const s of SYSTEMS) {
  const { id, title, manufacturer, scale, width, spacing, color, sources, issues, intro, excluded, remark } = s;
  approximate.register(id, Object.fromEntries(s.pieces.filter(q => q.approx).map(q => [q.code, q.p])), {
    road: color,
    dashes: !!s.centreLine,
  });
  const m = make({
    dir: id,
    id,
    title,
    manufacturer,
    scale,
    width,
    spacing,
    color,
    sources,
    issues,
    intro,
    excluded,
    remark,
  });
  for (const q of s.pieces)
    m.add(q.code, q.name, q.category, q.approx ? { body: '', bounds: G.derive(q.p).boundsMm } : road(q.p, id), {
      params: q.approx ? null : q.p,
      sku: q.sku,
      qty: q.qty,
      roadCount: q.item ? 0 : 1,
      notes: [q.note],
    });
  m.finish();
}

/** track-packs/catalogue.json: the built-in packs. */
interface CatalogueIndex {
  packs: { id: string; name: string; status: string; path: string; gallery: string }[];
  date: string;
  note: string;
  [key: string]: unknown;
}
const file = path.join(base, 'catalogue.json'),
  index: CatalogueIndex = JSON.parse(fs.readFileSync(file));
for (const [dir, name] of [
  ['afx-racing', 'AFX Racing / Tomy'],
  ['carrera-go', 'Carrera GO!!!'],
  ['carrera-hybrid', 'Carrera Hybrid'],
  ['fleischmann-auto-rallye', 'Fleischmann Auto-Rallye'],
  ['polistil', 'Polistil 1/32'],
  ['scx-compact', 'SCX Compact'],
  ...SYSTEMS.map(s => [s.id, s.title]),
]) {
  const p: TrackPack = JSON.parse(fs.readFileSync(path.join(base, dir, 'pack.json'))),
    ref = { id: p.id, name, status: p.status, path: dir + '/pack.json', gallery: dir + '/index.html' };
  const existing = index.packs.findIndex(x => x.id === p.id);
  if (existing < 0) index.packs.push(ref);
  else index.packs[existing] = ref;
}
index.date = '2026-10-30';
index.note = 'Built-in planning catalogues. Geometry, nominal assumptions and approximations are documented per piece.';
fs.writeFileSync(file, JSON.stringify(index, null, 2) + '\n');
