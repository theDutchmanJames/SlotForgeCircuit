// Static vector design study only. No track editor or app implementation.
const fs = require('node:fs');
const path = require('node:path');
const out = __dirname;
fs.mkdirSync(path.join(out, 'pieces'), { recursive: true });
const C = { bg: '#171b21', panel: '#222831', ink: '#e8e6e1', muted: '#98a0ab', line: '#343b47', accent: '#e5484d' };
const esc = (s: unknown) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const f = (n: number) => Number(n.toFixed(4));
const p = (r: number, a: number) => [f(r * Math.sin((a * Math.PI) / 180)), f(-r * Math.cos((a * Math.PI) / 180))];
const arc = (r: number, a: number, b: number) => `M ${p(r, a)} A ${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${p(r, b)}`;
const sector = (ri: number, ro: number, a: number, b: number) =>
  `M ${p(ro, a)} A ${ro} ${ro} 0 ${b - a > 180 ? 1 : 0} 1 ${p(ro, b)} L ${p(ri, b)} A ${ri} ${ri} 0 ${b - a > 180 ? 1 : 0} 0 ${p(ri, a)} Z`;
const elpath = (d: string, fill: string, stroke = 'none', sw = 1, extra = '') =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" ${extra}/>`;
const line = (x1: number, y1: number, x2: number, y2: number, col: string, sw = 1, extra = '') =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="${sw}" ${extra}/>`;
const rect = (x: number, y: number, w: number, h: number, fill: string, stroke = 'none', rx = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}"/>`;
const text = (x: number, y: number, s: string, size = 16, col = C.ink, weight = 400) =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${col}" font-weight="${weight}">${esc(s)}</text>`;
const defs = `<defs><pattern id="surface" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#242425"/><circle cx="1" cy="2" r=".55" fill="#353536"/><circle cx="5" cy="6" r=".45" fill="#151516"/></pattern><pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M 24 0 H 0 V 24" fill="none" stroke="#343b47" stroke-width=".5"/></pattern></defs>`;
function rails(d: string) {
  return elpath(d, 'none', '#999da1', 10) + elpath(d, 'none', '#d4d6d7', 7) + elpath(d, 'none', '#090a0c', 2.8);
}
function straight(L: number) {
  let s = rect(0, 0, L, 198, 'url(#surface)', '#62656a');
  for (const y of [49.5, 148.5]) s += rails(`M 0 ${y} H ${L}`);
  return s + line(0, 99, L, 99, '#e8e6e1', 2.5, 'stroke-dasharray="26 20"');
}
function curve(ri: number, a: number) {
  const ro = ri + 198;
  let s = elpath(sector(ri, ro, -a / 2, a / 2), 'url(#surface)', '#62656a');
  for (const r of [ri + 49.5, ri + 148.5]) s += rails(arc(r, -a / 2, a / 2));
  return s + elpath(arc(ri + 99, -a / 2, a / 2), 'none', '#e8e6e1', 2.5, 'stroke-dasharray="26 20"');
}
function curvedBorder(ri: number, a: number, side: string) {
  const trackR = side === 'outer' ? ri + 198 : ri;
  const lo = side === 'outer' ? trackR : trackR - 99;
  const hi = lo + 99;
  let s = elpath(sector(lo, hi, -a / 2, a / 2), 'url(#surface)', '#62656a');
  const kr0 = side === 'outer' ? lo : hi - 23;
  const kr1 = kr0 + 23;
  const n = Math.max(4, Math.round(((kr0 + 11.5) * a * Math.PI) / 180 / 28));
  for (let i = 0; i < n; i++)
    s += elpath(sector(kr0, kr1, -a / 2 + (i * a) / n, -a / 2 + ((i + 1) * a) / n), i % 2 ? '#e8e6e1' : '#d52b32');
  return s;
}
function straightBorder(L: number) {
  let s = rect(0, 0, L, 99, 'url(#surface)', '#62656a');
  for (let i = 0; i < Math.ceil(L / 28); i++)
    s += rect(i * 28, 0, Math.min(28, L - i * 28), 23, i % 2 ? '#e8e6e1' : '#d52b32');
  return s;
}
function bounds(ri: number, ro: number, a: number) {
  const x = ro * Math.sin((a * Math.PI) / 360),
    bottom = -ri * Math.cos((a * Math.PI) / 360);
  return [-x, -ro, 2 * x, bottom + ro];
}
/** A draft piece; `_body` and `_bounds` keep its artwork for the board and are dropped from the JSON. */
interface DraftPiece {
  id: string;
  sku: string;
  name: string;
  type: string;
  geometry: Record<string, number | string | number[]>;
  geometryStatus: string;
  notes: string;
  asset: string;
  _body?: string;
  _bounds?: number[];
}
const pieces: DraftPiece[] = [];
function add(
  id: string,
  name: string,
  type: string,
  geometry: DraftPiece['geometry'],
  body: string,
  bbox: number[],
  notes: string
) {
  const item: DraftPiece = {
    id: 'carrera-draft-' + id,
    sku: '200' + id,
    name,
    type,
    geometry,
    geometryStatus: 'provisional-not-for-build-validation',
    notes,
    asset: `pieces/${id}.svg`,
  };
  pieces.push(item);
  const [x, y, w, h] = bbox;
  fs.writeFileSync(
    path.join(out, item.asset),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x - 4} ${y - 4} ${w + 8} ${h + 8}" role="img"><title>${esc(name)}</title><desc>Design draft. Dimensions and cosmetic details require verification. SVG units represent millimetres under provisional geometry.</desc>${defs}${body}</svg>`
  );
  item._body = body;
  item._bounds = bbox;
  return item;
}
for (const [id, name, L, bi] of [
  ['20509', 'Standard straight', 345, '20560'],
  ['20611', 'One-third straight', 115, '20588'],
  ['20612', 'Quarter straight', 86, '20589'],
] as [string, string, number, string][]) {
  add(
    id,
    name,
    'straight',
    { lengthMm: L, widthMm: 198, laneOffsetsMm: [49.5, 148.5] },
    straight(L),
    [0, 0, L, 198],
    `${L} mm is a published catalogue length; exact width and lane positions pending verification. Quarter straight must not silently become 86.25 mm.`
  );
  add(
    bi,
    name + ' border',
    'straight-border',
    { lengthMm: L, widthMm: 99, trackSku: '200' + id },
    straightBorder(L),
    [0, 0, L, 99],
    'Border width and kerb decoration are provisional. Counts as a separate physical piece.'
  );
}
for (const [id, ri, a, inside, outside] of [
  ['20577', 198, 30, '20590', '20567'],
  ['20571', 198, 60, '20551', '20561'],
  ['20572', 396, 30, '20591', '20562'],
  ['20573', 594, 30, '20592', '20563'],
  ['20578', 792, 15, '20593', '20568'],
] as [string, number, number, string, string][]) {
  const n = ri / 198;
  add(
    id,
    `R${n} / ${a}° curve`,
    'curve',
    { innerRadiusMm: ri, outerRadiusMm: ri + 198, angleDeg: a, laneRadiiMm: [ri + 49.5, ri + 148.5] },
    curve(ri, a),
    bounds(ri, ri + 198, a),
    'SKU and angle documented; all radii and lane positions are draft assumptions.'
  );
  for (const [sku, side] of [
    [inside, 'inner'],
    [outside, 'outer'],
  ])
    add(
      sku,
      `R${n} / ${a}° ${side} border`,
      'curve-border',
      { trackSku: '200' + id, side, widthMm: 99, angleDeg: a },
      curvedBorder(ri, a, side),
      bounds(side === 'inner' ? ri - 99 : ri + 198, side === 'inner' ? ri : ri + 297, a),
      'Compatible SKU documented. Exact outline, width, kerb pattern and retaining features require verification.'
    );
}
function fitted(body: string, bbox: number[], x: number, y: number, w: number, h: number) {
  const [bx, by, bw, bh] = bbox;
  const k = Math.min(w / bw, h / bh);
  return `<g transform="translate(${x + (w - bw * k) / 2} ${y + (h - bh * k) / 2}) scale(${k}) translate(${-bx} ${-by})">${body}</g>`;
}
function card(x: number, y: number, w: number, h: number, title: string, sub: string) {
  return (
    rect(x, y + 2, w, h, '#0e1115', 'none', 8) +
    rect(x, y, w, h, C.panel, C.line, 8) +
    text(x + 20, y + 32, title, 18, C.ink, 650) +
    text(x + 20, y + 56, sub, 13, C.muted)
  );
}
let b =
  rect(0, 0, 1600, 1120, C.bg) +
  rect(0, 0, 1600, 64, C.panel) +
  line(0, 64, 1600, 64, C.line) +
  text(24, 39, 'SlotForge Circuit', 20, C.ink, 700) +
  text(360, 39, 'Piece designs', 16, C.ink, 600) +
  line(349, 61, 477, 61, C.accent, 3) +
  text(515, 39, 'Carrera pack', 16, C.muted) +
  text(1374, 39, 'DESIGN STUDY 01', 12, C.muted, 600);
b +=
  text(28, 112, 'Carrera Evolution / Digital', 28, C.ink, 700) +
  text(28, 143, 'Physical-looking pieces. SlotForge Timing colours, typography and component styling.', 16, C.muted);
b += card(28, 174, 496, 300, 'Standard straight', '20509  ·  Published length 345 mm');
b += fitted(straight(345), [0, 0, 345, 198], 54, 250, 444, 170);
b += text(48, 450, 'Paired metal rails, dark slots, dashed centre marking', 13, C.muted);
b += card(540, 174, 496, 300, 'Curve with separate borders', '20571 + 20551 + 20561  ·  R1 / 60°');
let cb = curvedBorder(198, 60, 'inner') + curve(198, 60) + curvedBorder(198, 60, 'outer');
b += fitted(cb, bounds(99, 495, 60), 568, 248, 440, 174);
b += text(560, 450, 'Each border has its own footprint and parts count', 13, C.muted);
b += card(1052, 174, 520, 300, 'Left and right turns', 'Opposite turns, with the same ordinary physical piece');
const cv = curve(198, 60),
  bb = bounds(198, 396, 60);
const mirrored = `<g transform="scale(1 -1)">${cv}</g>`;
const mirrorBounds = [bb[0], -bb[1] - bb[3], bb[2], bb[3]];
b += fitted(mirrored, mirrorBounds, 1070, 260, 225, 130) + fitted(cv, bb, 1326, 260, 225, 130);
b +=
  text(1100, 420, '→ LEFT TURN', 14, C.ink, 600) +
  text(1350, 420, '→ RIGHT TURN', 14, C.ink, 600) +
  text(1072, 450, 'Directional digital pieces require a compatible counterpart', 12, C.muted);
b += card(
  28,
  494,
  944,
  476,
  'Concentric curve families',
  'R1 · R2 · R3 · R4  —  one shared centre, constant track width'
);
let nest = '';
for (let n = 1; n <= 4; n++) {
  const seg = n === 1 ? 60 : n === 4 ? 15 : 30;
  for (let a = -30; a < 30; a += seg) nest += `<g transform="rotate(${a + seg / 2})">${curve(n * 198, seg)}</g>`;
}
nest += curvedBorder(198, 60, 'inner');
for (let a = -30; a < 30; a += 15) nest += `<g transform="rotate(${a + 7.5})">${curvedBorder(792, 15, 'outer')}</g>`;
b += fitted(nest, bounds(99, 1089, 60), 58, 586, 884, 297);
b +=
  text(48, 917, '1 × R1/60°   ·   2 × R2/30°   ·   2 × R3/30°   ·   4 × R4/15°', 15, C.ink, 600) +
  text(48, 944, 'Borders belong on exposed edges; adding one between nested tracks creates overlap.', 13, C.muted);
b += card(988, 494, 584, 476, 'Pack foundations', '8 track shapes + 13 matching border shapes');
const rows = [
  ['Straight pieces', '345 mm · 115 mm · 86 mm'],
  ['Curve families', 'R1/30° · R1/60° · R2/30° · R3/30° · R4/15°'],
  ['Borders', '3 straight + 5 inner + 5 outer'],
  ['Surface', 'Black plastic · silver rails · red/white kerbs'],
];
let yy = 599;
for (const [label, value] of rows) {
  b +=
    text(1008, yy, label, 13, C.muted) +
    text(1008, yy + 26, value, 16, C.ink, 600) +
    line(1008, yy + 44, 1552, yy + 44, C.line);
  yy += 78;
}
b +=
  rect(1008, 896, 544, 52, C.bg, C.line, 6) +
  text(1022, 917, 'Dimensions still to verify', 13, '#f2b705', 600) +
  text(1022, 937, 'Radii · lane spacing · border widths · connector details', 12, C.muted);
b +=
  rect(28, 992, 1544, 94, C.panel, C.line, 8) +
  rect(28, 992, 4, 94, '#f2b705') +
  text(48, 1021, 'VISUAL DRAFT — NOT A CERTIFIED PHYSICAL TRACK PACK', 13, '#f2b705', 700) +
  text(
    48,
    1046,
    'Part identities and catalogue dimensions are sourced. Widths, radii, rail spacing and border decoration use provisional drawing parameters.',
    15,
    C.ink
  ) +
  text(
    48,
    1070,
    'Flat pieces only in this first study. End caps, control units, lane changers, pit lanes and banking need separate measured geometry.',
    14,
    C.muted
  );
const board = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1120" viewBox="0 0 1600 1120"><title>SlotForge Carrera vector design study</title>${defs}<g font-family="Segoe UI, sans-serif">${b}</g></svg>`;
fs.writeFileSync(path.join(out, 'carrera-design-board.svg'), board);
const sourceUrls = {
  style: 'https://github.com/theDutchmanJames/SlotForgeTiming/blob/main/renderer/styles.css',
  tabs: 'https://github.com/theDutchmanJames/SlotForgeTiming/blob/main/renderer/tabstyle.css',
  straight: 'https://carrera-toys.com/en-eu/products/20020509-standard-straights-4',
  curve: 'https://carrera-toys.com/en-eu/products/20020571-curve-1-60-3',
  catalogue: 'https://cataloguejouets.com/carrera-france-2021/catalogue-carrera-france-2021.pdf',
  endcaps: 'https://cataloguejouets.com/carrera-france-2022/catalogue-carrera-france-2022.pdf',
  digital: 'https://cataloguejouets.com/carrera-france-2020/catalogue-carrera-france-2020.pdf',
};
const data = {
  status: 'research-and-visual-draft',
  date: '2026-10-29',
  notInstallable: true,
  units: 'mm',
  sourceUrls,
  style: {
    ...C,
    font: 'Segoe UI',
    cardRadiusPx: 8,
    buttonRadiusPx: 6,
    depth: 0.35,
    sourceStylesBlob: '704356ee7bd1da91b7cc3c877dfe3e574dae1bad',
  },
  geometryWarning:
    '198 mm width, 99 mm spacing/shoulders, 198 mm radius increments, rail and kerb dimensions are provisional drawing parameters; not manufacturer-certified. Catalogue straight lengths may be rounded. No connector detail is certified.',
  pieces: pieces.map(({ _body, _bounds, ...rest }) => ({ ...rest, sources: [sourceUrls.catalogue] })),
  pending: [
    '20598 left/right end caps: exact outlines and which sides accept them',
    '30352 control unit: full enclosure footprint and ports',
    '30343/30345/30347 digital lane changers: internal routes and assembly counts',
    '30362–30365 directional lane-changing curves',
    '30356 pit lane and 20602 shoulders; 30341 single-lane straight',
    '20517 crossover, start/power pieces, banked curves and bridges',
    'Exact slot/rail spacing, mating connector geometry and dimensional tolerances',
  ],
};
fs.writeFileSync(path.join(out, 'carrera-pack-research.json'), JSON.stringify(data, null, 2));
const gallery = pieces
  .map(
    it =>
      `<article class="card"><div class="art"><img src="${it.asset}" alt="${esc(it.name)}"></div><h3>${esc(it.name)}</h3><p>${it.sku}</p><a href="${it.asset}">Open SVG</a></article>`
  )
  .join('');
const rowsHtml = pieces
  .map(
    it =>
      `<tr><td>${it.sku}</td><td>${esc(it.name)}</td><td>${it.type.includes('border') ? 'Matching part confirmed; outline pending' : it.type === 'curve' ? 'Angle confirmed; radii pending' : 'Published length confirmed; exact geometry pending'}</td></tr>`
  )
  .join('');
fs.writeFileSync(
  path.join(out, 'index.html'),
  `<!doctype html><html lang="en" data-theme="dark"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SlotForge — Carrera design study</title><link rel="stylesheet" href="slotforge-reference.css"><style>main{max-width:1600px;margin:auto;padding:24px}.card{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:16px}h2{margin:0 0 12px}h3{font-size:16px;margin:12px 0 4px}p{color:var(--muted);line-height:1.6}a{color:#66a9d7}.board{width:100%;height:auto}.gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px}.art{height:180px;padding:20px;background:var(--bg);border-radius:6px}.art img{width:100%;height:100%;object-fit:contain}section{margin-top:26px}table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:10px;border-bottom:1px solid var(--line)}.notice{border-left:3px solid #f2b705}li{margin:10px 0}.swatch{display:inline-block;padding:14px;border:1px solid var(--line);border-radius:6px;margin:4px}code{color:var(--ink)}header{position:sticky;top:0;z-index:1}nav a{padding:8px 14px;text-decoration:none;color:var(--ink);border-bottom:3px solid var(--accent)}@media(max-width:700px){header{position:static;flex-wrap:wrap}main{padding:12px}table{font-size:12px}}</style><header><h1>SlotForge Circuit</h1><nav><a href="#design">Design study</a><a href="#pieces">Pieces</a><a href="#research">Research</a></nav></header><main><section id="design"><img class="board" src="carrera-design-board.svg" alt="Carrera track piece design board with nested curves and borders"></section><section class="card notice"><h2>First vector study, not a finished installable Track Pack</h2><p>These 21 SVGs use mathematically consistent draft geometry. Their catalogue identities are sourced, but exact physical geometry has not yet been verified. Do not use this study to promise that a physical layout fits or closes. Each SVG uses millimetre-based viewBox coordinates; gallery images are independently scaled thumbnails.</p></section><section id="pieces"><h2>Individual SVG pieces</h2><p>Three straights, five flat curves and thirteen borders. Connector teeth are omitted until their dimensions are known. Surface texture, rail widths, dash spacing and kerb pattern are visual interpretations.</p><div class="gallery">${gallery}</div></section><section id="research" class="card"><h2>Research and decisions</h2><p>Reviewed 29 October 2026. Exact SlotForge Timing dark-theme values: background #171b21, panel #222831, text #e8e6e1, muted #98a0ab, line #343b47, accent #e5484d. Segoe UI, 8 px cards, 6 px buttons, selected tab underline and standard soft-lift depth 0.35. The reference CSS is extracted directly from the repository; this is a static design document, not the app.</p><ul><li><a href="${sourceUrls.style}">Source theme and component CSS</a> — blob 704356ee7bd1da91b7cc3c877dfe3e574dae1bad.</li><li><a href="${sourceUrls.tabs}">Source subtab styling</a> — tinted surfaces, coloured left edge, selected underline.</li><li><a href="${sourceUrls.straight}">Carrera standard straight</a> — 20020509 contains four 345 mm pieces; common passive track compatibility covers Evolution, Digital 132 and Digital 124.</li><li><a href="${sourceUrls.curve}">Carrera R1/60 curve</a> — 20020571 contains three 60° pieces.</li><li><a href="${sourceUrls.catalogue}">Carrera 2021 manufacturer catalogue (hosted copy)</a> — core curve/straight/border SKU mapping. Published short straights are 115 mm and 86 mm. These are published nominal values, not a tolerance specification.</li><li><a href="${sourceUrls.endcaps}">Carrera 2022 manufacturer catalogue (hosted copy)</a> — 20598 contains two right and two left shoulder end pieces. Their footprints must be modelled separately.</li><li><a href="${sourceUrls.digital}">Carrera 2020 manufacturer catalogue (hosted copy)</a> — 30343/30345 are directional lane-change assemblies of two 345 mm sections (690 mm overall). Their exact internal route shape remains unverified.</li></ul><h3>What still needs measurement</h3><p>No complete manufacturer engineering drawing was located. Provisional drawing parameters are 198 mm track width; 99 mm lane spacing and shoulder width; inner radii 198, 396, 594 and 792 mm. These are not treated as verified specifications. Exact track width, slot centres, each radius, quarter-straight length, connector offsets, borders, end caps and hardware enclosures need measured confirmation. Decorative dimensions are also provisional.</p><h3>Geometry and inventory rules</h3><ul><li>One geometry family for shared passive track, with explicit electrical/system restrictions for active pieces. Physical fit does not imply electrical compatibility.</li><li>Track, shoulder and end-cap outlines all contribute to the footprint. Borders add no driving distance. Guardrails and supports need their own envelopes where they project beyond the road.</li><li>Nested curves share a centre. R1/60 aligns with two R2/30, two R3/30 and four R4/15 pieces. Do not insert overlapping borders between adjacent track surfaces.</li><li>Ordinary curve reversal swaps endpoint/lane mapping. Directional digital pieces need an explicit valid counterpart, not an unrestricted graphical mirror.</li><li>Catalogue SKU identifies a purchase package; geometry identifies an individual piece. 20509 and 20601 are different package quantities for standard straights. Assemblies need component counts.</li><li>For confirmed flat curves, lane distance is radius × angle in radians. Branching digital routes need route-specific totals. Do not use a smooth-looking invented switch curve as a measured distance.</li><li>Proposed Track Packs should preserve sources, geometry revision and validation status; saved layouts should embed the definitions they use.</li></ul><h3>Core catalogue mapping</h3><table><thead><tr><th>SKU</th><th>Physical piece</th><th>Evidence status</th></tr></thead><tbody>${rowsHtml}</tbody></table><h3>Next geometry groups</h3><p>20598 border end caps; 30352 control unit; 30343/30345/30347 lane changers; 30362–30365 switching curves; 30356 pit lane and 20602 shoulders; 30341 single-lane straight; 20517 crossover; Evolution power/start sections; banked curves and bridges. These need independent geometry rather than reusing flat-road drawings.</p><p><a href="carrera-pack-research.json">Download structured research JSON</a> · <a href="carrera-design-board.svg">Open vector board</a></p></section></main></html>`
);
console.log(`Created ${pieces.length} individual SVGs, a vector board, research JSON and static review document.`);
