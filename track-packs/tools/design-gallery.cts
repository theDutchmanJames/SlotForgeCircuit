// Static research-gallery publishing helper; not application UI.
import type { Artwork, Featured, PackPiece, TrackPack } from './pack-types.d.ts';
const fs = require('node:fs'),
  path = require('node:path'),
  G: typeof import('./geometry.ts') = require('./geometry.ts');
interface GalleryOptions {
  root: string;
  pack: TrackPack;
  art: Map<string, Artwork>;
  defs: string;
  introduction: string[];
  featured: Featured[];
}
module.exports = function publish({ root, pack, art, defs, introduction, featured }: GalleryOptions) {
  const E = G.attrs,
    pieces = pack.pieces,
    products = pack.products;
  const spacing =
    pack.trackSystem === 'slotless'
      ? 'Not applicable'
      : Number.isFinite(pack.defaults.laneSpacingMm)
        ? `${pack.defaults.laneSpacingMm} mm`
        : 'Unverified';
  const rect = (x: number, y: number, w: number, h: number, fill: string, stroke = 'none', rx = 0) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" rx="${rx}"/>`;
  const text = (x: number, y: number, s: string, size = 14, color = '#e8e6e1') =>
    `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-family="Segoe UI,sans-serif">${E(s)}</text>`;
  const label = (p: PackPiece) =>
    p.geometry?.status === 'approximate'
      ? 'Approximate geometry'
      : p.geometry
        ? 'Nominal geometry'
        : 'Illustration only';
  const fit = (v: Artwork, x: number, y: number, w: number, h: number) => {
    const [bx, by, bw, bh] = v.bounds,
      k = Math.min(w / (bw + 48), h / (bh + 48));
    return `<g transform="translate(${x + (w - bw * k) / 2} ${y + (h - bh * k) / 2}) scale(${k}) translate(${-bx} ${-by})">${v.body}</g>`;
  };
  fs.copyFileSync(
    path.resolve(__dirname, '../../designs/slotforge-reference.css'),
    path.join(root, 'slotforge-reference.css')
  );
  require('./approximate.ts').apply(pack, art, root, undefined, defs);
  fs.writeFileSync(path.join(root, 'pack.json'), JSON.stringify(pack, null, 2));
  const coverage = {
    scope: pack.scope,
    drawingCount: pieces.length,
    productCount: products.length,
    roadGeometryCount: pieces.filter(p => p.capabilities.nominalLaneLength).length,
    borderGeometryCount: pieces.filter(p => p.capabilities.nominalBorderFit).length,
    coveredProductSkus: products.map(p => p.sku),
    unresolved: pack.outstanding,
  };
  fs.writeFileSync(path.join(root, 'coverage.json'), JSON.stringify(coverage, null, 2));
  let board =
    rect(0, 0, 1500, 1080, '#171b21') +
    rect(0, 0, 1500, 64, '#222831') +
    text(28, 41, 'SlotForge Circuit', 22) +
    text(1120, 40, 'TRACK PACKS / ' + pack.manufacturer.toUpperCase(), 15) +
    text(28, 120, pack.title, 34) +
    text(
      28,
      153,
      `${pieces.length} original vector drawings · ${products.length} product definitions · design draft`,
      17,
      '#98a0ab'
    );
  featured.forEach(([id, title, sub], i) => {
    // Featured ids name pieces of this pack, and every piece has artwork.
    const p = pieces.find(p => p.id === id)!,
      v = art.get(id)!,
      x = 28 + (i % 3) * 490,
      y = 182 + Math.floor(i / 3) * 270;
    board +=
      rect(x, y, 474, 252, '#222831', '#343b47', 8) +
      text(x + 18, y + 31, title, 20) +
      text(x + 18, y + 56, sub, 14, '#98a0ab') +
      fit(v, x + 20, y + 76, 434, 133) +
      text(x + 18, y + 232, p.manufacturerSku + ' · ' + label(p), 12, '#e5c66f');
  });
  board += text(
    28,
    1030,
    'Published dimensions and assumptions are separated. Unmeasured artwork does not establish physical fit or lane length.',
    15,
    '#98a0ab'
  );
  fs.writeFileSync(
    path.join(root, 'overview.svg'),
    `<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="1080">${defs}${board}</svg>`
  );
  const h = Math.ceil(pieces.length / 5) * 220 + 70;
  let contact =
    rect(0, 0, 1400, h, '#171b21') + text(20, 35, pack.title.toUpperCase() + ' · complete artwork contact sheet', 23);
  pieces.forEach((p, i) => {
    const x = 15 + (i % 5) * 278,
      y = 60 + Math.floor(i / 5) * 220;
    contact +=
      rect(x, y, 266, 208, '#222831', '#343b47', 8) +
      fit(art.get(p.id)!, x + 10, y + 10, 246, 145) +
      text(x + 12, y + 178, p.id.split(':')[1], 14) +
      text(x + 12, y + 198, p.category, 12, '#98a0ab');
  });
  fs.writeFileSync(
    path.join(root, 'contact-sheet.svg'),
    `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="${h}">${defs}${contact}</svg>`
  );
  const groups = [...new Set<string>(pieces.map(p => p.category))];
  const cards = (g: string) =>
    pieces
      .filter(p => p.category === g)
      .map(
        p =>
          `<article class="card"><div class="art"><img src="${p.asset}" alt="${E(p.name)}"></div><h3>${E(p.name)}</h3><p class="meta">${p.manufacturerSku} · ${label(p)}</p><p>${E(p.notes.join(' '))}</p><a href="${p.asset}">Open SVG</a> · <a href="#${p.id}">Definition</a></article>`
      )
      .join('');
  const css =
    'main{max-width:1500px;margin:auto;padding:24px}a{color:#75b6df}nav a{padding:8px 12px;color:var(--ink);text-decoration:none}nav .selected{border-bottom:3px solid var(--accent)}h2{font-size:24px;margin:0 0 12px}h3{font-size:17px;margin:12px 0 8px}p{color:var(--muted);line-height:1.6}.card{padding:18px;background:var(--panel);border:1px solid var(--line);border-radius:8px}.gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px}.art{height:170px;background:var(--bg);border-radius:6px;padding:14px}.art img{width:100%;height:100%;object-fit:contain}.meta{color:#dfc57b;font-size:13px}.hero{width:100%;height:auto}section{margin:28px 0}.notice{border-left:3px solid #dfc57b}.toc{display:flex;flex-wrap:wrap;gap:18px}details{margin:8px 0;border:1px solid var(--line);border-radius:6px;padding:12px}summary{cursor:pointer}pre{white-space:pre-wrap;word-break:break-word;font-size:12px}.stats{display:flex;gap:32px;flex-wrap:wrap}.stat strong{display:block;font-size:32px}li{margin:8px 0}@media(max-width:650px){header{flex-wrap:wrap}main{padding:12px}}@media print{body{background:white;color:black}.card{background:white;box-shadow:none}.art{background:#eee}header,nav,.toc,details{display:none}p{color:#333}.gallery{grid-template-columns:repeat(2,1fr)}article{break-inside:avoid}}';
  fs.writeFileSync(
    path.join(root, 'index.html'),
    `<!doctype html><html lang="en" data-theme="dark"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SlotForge Circuit · ${E(pack.title)}</title><link rel="stylesheet" href="slotforge-reference.css"><style>${css}</style><header><h1>SlotForge Circuit</h1><nav><a href="../index.html">Track Packs</a><a class="selected" href="#overview">${E(pack.manufacturer)}</a></nav></header><main><section id="overview"><h2>${E(pack.title)}</h2><p>Original vector artwork · ${pack.version}</p><div class="stats"><div class="stat"><strong>${pieces.length}</strong>Drawings</div><div class="stat"><strong>${products.length}</strong>Product definitions</div><div class="stat"><strong>${spacing}</strong>Nominal slot spacing</div></div></section><img class="hero" src="overview.svg" alt="${E(pack.title)} design overview"><section class="card notice"><h2>Appearance and geometry</h2>${introduction.map(t => `<p>${E(t)}</p>`).join('')}</section><section><h2>Catalogue</h2><div class="toc">${groups.map(g => `<a href="#${g.replaceAll(' ', '-')}">${g}</a>`).join('')}</div></section>${groups.map(g => `<section id="${g.replaceAll(' ', '-')}"><h2>${g}</h2><div class="gallery">${cards(g)}</div></section>`).join('')}<section class="card notice"><h2>Source issues and scope</h2><ul>${pack.sourceIssues.map(i => `<li><strong>${E(i.field)}:</strong> ${E(i.detail)}</li>`).join('')}</ul><p>${E(pack.scope.basis)} ${E(pack.scope.availability)}</p><p>Outside this first pack: ${E(pack.scope.excluded.join('; '))}.</p></section><section class="card"><h2>Sources and data</h2><ul>${pack.sources.map(s => `<li><a href="${s.url}">${E(s.title)}</a>${s.note ? ' — ' + E(s.note) : ''}</li>`).join('')}</ul><p><a href="pack.json">Track Pack data</a> · <a href="coverage.json">Coverage</a> · <a href="validation.json">Validation</a> · <a href="contact-sheet.png">All drawings</a></p></section><section><h2>Piece definitions</h2>${pieces.map(p => `<details id="${p.id}"><summary>${p.manufacturerSku} · ${E(p.name)}</summary><pre>${E(JSON.stringify(p, null, 2))}</pre></details>`).join('')}</section></main></html>`
  );
  console.log(
    JSON.stringify({
      drawings: pieces.length,
      products: products.length,
      roadModels: coverage.roadGeometryCount,
      borderModels: coverage.borderGeometryCount,
    })
  );
};
