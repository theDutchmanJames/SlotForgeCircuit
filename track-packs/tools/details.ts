// Markings and trackside items drawn on a piece from its parameters: finish lines, housings, kerbs,
// guardrails and the like. Shared by the pack artwork (geometry.ts render()) and the app's canvas,
// so a piece looks the same in the library and on the table. Millimetres, the piece's own coordinates.

/** The detail names a piece may carry (parameters.detail). */
const DETAILS = [
  'banked',
  'finish',
  'sensors',
  'gap',
  'rise',
  'crest',
  'jump',
  'pit',
  'chevrons',
  'hazard',
  'kerbs',
  'grid',
  'rail',
  'wall',
  'mesh',
  'stone',
  'clip',
  'support',
  'gantry',
  'lights',
  'display',
  'tower',
  'loop',
  'barrels',
  'stripes',
  'barrier',
] as const;
/** What details read from a road: its width, slots and parts. */
type ShapedRoadInputLike = { widthMm: number; laneOffsetsMm?: number[]; parts?: number[][] };
const esc = (s: unknown) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const r = (x: number, y: number, w: number, h: number, fill: string, extra = '') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;
const line = (d: string, stroke: string, width: number, extra = '') =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" ${extra}/>`;
const text = (x: number, y: number, s: string, size: number, fill: string) =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-weight="600">${esc(s)}</text>`;
/** Colours for screen or paper. */
function palette(print: boolean) {
  return print
    ? { ink: '#333', light: '#fff', dark: '#555', red: '#888', kerb: '#bbb', grey: '#999', glow: '#666', box: '#eee' }
    : {
        ink: '#e8e6e1',
        light: '#eeeae4',
        dark: '#15181c',
        red: '#d52b32',
        kerb: '#eeeae4',
        grey: '#8d949b',
        glow: '#e5484d',
        box: '#1d2127',
      };
}
const at = (p: SF.PieceParameters): Partial<SF.PieceParameters> & ShapedRoadInputLike =>
  p.type === 'track' ? p.roads![0] : p;
/** Length and width of the first road, as a straight box to mark (curves mark their start). */
function span(p: SF.PieceParameters): { L: number; w: number } {
  const q = at(p),
    L =
      p.type === 'curve'
        ? Math.min(120, ((p.innerRadiusMm! + p.widthMm / 2) * p.angleDeg! * Math.PI) / 180)
        : p.type === 'track'
          ? q.parts![0].length === 1
            ? q.parts![0][0]
            : 120
          : p.lengthMm!;
  return { L, w: q.widthMm };
}
/** The SVG of a piece's markings and housing, or '' when it has none. */
function details(p: SF.PieceParameters, print = false, g?: SF.PieceGeometry): string {
  const c = palette(print),
    kind = p.detail as string | undefined;
  let s = '';
  if (p.box) {
    const [x, y, w, h] = p.box as number[];
    s += r(x, y, w, h, c.box, `rx="${Math.min(10, h / 4)}" stroke="${c.grey}" stroke-width="1.5"`);
    for (let i = 0; i < 5; i++)
      s += r(x + w * 0.1 + i * w * 0.16, y + h * 0.22, w * 0.1, Math.max(3, h * 0.08), i ? c.grey : c.glow, 'rx="1"');
    if (p.label) s += text(x + w / 2, y + h * 0.72, p.label, Math.max(7, Math.min(16, h * 0.22)), c.ink);
  }
  const slotless = p.slotless || p.roads?.some(q => q.slotless),
    halves = (o: number[][]) => [o.slice(0, o.length / 2), o.slice(o.length / 2)],
    polyline = (o: number[][]) => 'M ' + o.map(q => q.join(' ')).join(' L ');
  // Slotless roads have white edge lines; a single shaped road has its edges in its outline.
  // Both edges of a road made of one shaped road, moved in towards each other by d.
  const inset = (d: number) => {
    const [left, right] = halves(g!.sampledOutline!),
      move = (edge: number[][], other: number[][]) =>
        edge.map((q, i) => {
          const o = other[other.length - 1 - i],
            k = d / Math.max(1, Math.hypot(o[0] - q[0], o[1] - q[1]));
          return [q[0] + (o[0] - q[0]) * k, q[1] + (o[1] - q[1]) * k];
        });
    return [move(left, right), move(right, left)];
  };
  // Slotless Hybrid road: white edge bands, blue arrows on the left edge and red on the right.
  if (slotless && g) {
    const band = (d: string, colour: string) =>
      line(d, c.light, 21) + line(d, print ? c.dark : colour, 14, 'stroke-dasharray="14 31"');
    const [blue, red] = ['#2477bb', '#da4149'];
    if (p.type === 'track' && p.roads!.length === 1 && !p.outline)
      inset(10.5).forEach((edge, i) => (s += band(polyline(edge), i ? red : blue)));
    else if (p.type === 'straight')
      [10.5, p.widthMm - 10.5].forEach((y, i) => (s += band(`M 0 ${y} H ${p.lengthMm}`, i ? red : blue)));
    else if (p.type === 'curve') {
      const a = (p.angleDeg! * Math.PI) / 180;
      // The outer edge is on the left of a right-hand curve.
      [p.innerRadiusMm! + p.widthMm - 10.5, p.innerRadiusMm! + 10.5].forEach(
        (rad, i) =>
          (s += band(`M 0 ${-rad} A ${rad} ${rad} 0 0 1 ${rad * Math.sin(a)} ${-rad * Math.cos(a)}`, i ? red : blue))
      );
    }
  }
  for (const b of kind === 'pit' && g ? g.branches || [] : [])
    s += line(b.d, '#e3c84a', 26, 'opacity=".22" stroke-linecap="round"');
  if (!kind) return s;
  const { L, w } = span(p),
    // A piece made of roads draws on its first road, where it starts.
    road = p.type === 'track' ? p.roads![0] : null,
    move = (body: string) =>
      road
        ? `<g transform="translate(${road.x} ${road.y}) rotate(${road.angleDeg}) translate(0 ${-road.widthMm / 2})">${body}</g>`
        : body,
    curve = p.type === 'curve';
  if (kind === 'finish' && !curve) {
    const x0 = L * 0.57,
      k = w / 10;
    for (let i = 0; i < 10; i++)
      for (let j = 0; j < 2; j++) s += move(r(x0 + j * k, i * k, k, k, (i + j) % 2 ? c.light : c.dark));
  } else if (kind === 'grid' && !curve) {
    for (const [x, y] of [
      [L * 0.2, w * 0.25],
      [L * 0.55, w * 0.75],
    ])
      s += move(line(`M ${x + w * 0.2} ${y - w * 0.12} h ${-w * 0.2} v ${w * 0.24} h ${w * 0.2}`, c.light, 2));
    s += move(r(L * 0.08, 0, 6, w, c.light));
  } else if (kind === 'sensors') {
    for (const y of (curve ? [] : at(p).laneOffsetsMm || []) as number[])
      s += move(
        `<circle cx="${L * 0.15}" cy="${y}" r="7" fill="${c.dark}" stroke="#688696"/><circle cx="${L * 0.15}" cy="${y}" r="2.5" fill="#5294bd"/>`
      );
  } else if (kind === 'gap' && !curve) s += move(r(L / 2 - 6, 0, 12, w, c.grey, 'opacity=".45"'));
  else if ((kind === 'rise' || kind === 'crest') && !curve)
    s += move(text(L / 2, w / 2 + 6, kind === 'rise' ? '↗ RISE' : '↘ CREST', Math.min(18, w / 8), c.ink));
  else if (kind === 'jump' && !curve) {
    for (let x = L * 0.3; x < L * 0.75; x += 14) s += move(line(`M ${x} 4 l 10 ${w - 8}`, c.grey, 2, 'opacity=".7"'));
  } else if (kind === 'pit' && !g?.branches?.length) {
    for (let x = 0; x < L; x += 24) s += move(r(x, w - 8, 12, 8, '#e3c84a') + r(x + 12, w - 8, 12, 8, c.dark));
  } else if (kind === 'chevrons' && !curve) {
    for (const y of [0, w])
      s += move(
        `<path d="M ${L / 2 - 18} ${y} L ${L / 2} ${y ? y - 22 : 22} L ${L / 2 + 18} ${y} Z" fill="${c.red}"/>`
      );
  } else if (kind === 'hazard' && g) {
    // Round the middle of a crossing: the square where the roads meet.
    const [bx, by, bw, bh] = g.boundsMm,
      size = Math.min(w, bw, bh),
      // Two roads: one along x at its own y, one along y at its own x.
      [across, down] = p.type === 'track' && p.roads!.length === 2 ? p.roads! : [];
    s += r(
      (down ? down.x : bx + bw / 2) - size / 2,
      (across ? across.y : by + bh / 2) - size / 2,
      size,
      size,
      'none',
      `stroke="#e3c84a" stroke-width="8" stroke-dasharray="16 12"`
    );
  } else if (kind === 'kerbs') {
    if (p.type === 'track' && g && p.roads!.length === 1 && !p.outline) {
      for (const edge of inset(4)) s += line(polyline(edge), c.red, 8, 'stroke-dasharray="14 14"');
    } else if (curve) {
      const a = (p.angleDeg! * Math.PI) / 180;
      for (const rad of [p.innerRadiusMm! + 4, p.innerRadiusMm! + p.widthMm - 4])
        s += line(
          `M 0 ${-rad} A ${rad} ${rad} 0 0 1 ${rad * Math.sin(a)} ${-rad * Math.cos(a)}`,
          c.red,
          8,
          'stroke-dasharray="14 14"'
        );
    } else for (const y of [4, w - 4]) s += move(line(`M 0 ${y} H ${L}`, c.red, 8, 'stroke-dasharray="14 14"'));
  } else if (kind === 'banked') {
    if (curve) {
      const a = (p.angleDeg! * Math.PI) / 180,
        rad = p.innerRadiusMm! + p.widthMm - 10;
      s += line(
        `M 0 ${-rad} A ${rad} ${rad} 0 0 1 ${rad * Math.sin(a)} ${-rad * Math.cos(a)}`,
        '#a6b6c4',
        7,
        'opacity=".45"'
      );
    } else s += move(line(`M 0 4 H ${L}`, '#a6b6c4', 7, 'opacity=".45"'));
  } else if (p.type.endsWith('border') && g) s += borderDetail(p, kind, c, g);
  else s += scenery(p, kind, c);
  return s;
}
/** Borders: red and white stripes across, a wall along the far edge, or a solid barrier. */
function borderDetail(p: SF.PieceParameters, kind: string, c: ReturnType<typeof palette>, g: SF.PieceGeometry): string {
  const w = p.widthMm,
    curved = p.type === 'curve-border',
    a = ((p.angleDeg || 0) * Math.PI) / 180,
    pt = (rad: number, t: number) => [rad * Math.sin(t), -rad * Math.cos(t)].map(v => Number(v.toFixed(3))).join(' ');
  if (kind === 'wall')
    return `<path d="${g.outlineSvgPath}" fill="${/^#[0-9a-f]{6}$/i.test(p.tint || '') ? p.tint : c.red}"/>`;
  if (kind === 'barrier') {
    // The far edge, away from the road: outer borders meet the road at their inner (or top) edge.
    const far = p.side === 'outer' ? w - 5 : 5;
    return curved
      ? line(
          `M ${pt(p.innerRadiusMm! + far, 0)} A ${p.innerRadiusMm! + far} ${p.innerRadiusMm! + far} 0 0 1 ${pt(p.innerRadiusMm! + far, a)}`,
          c.grey,
          8
        )
      : line(`M 0 ${far} H ${p.lengthMm}`, c.grey, 8);
  }
  if (kind !== 'stripes') return '';
  let s = '';
  if (curved) {
    const r0 = p.innerRadiusMm!,
      r1 = r0 + w,
      n = Math.max(2, Math.round((((r0 + r1) / 2) * a) / 20));
    for (let i = 0; i < n; i += 2) {
      const t0 = (a * i) / n,
        t1 = (a * (i + 1)) / n;
      s += `<path d="M ${pt(r1, t0)} A ${r1} ${r1} 0 0 1 ${pt(r1, t1)} L ${pt(r0, t1)} A ${r0} ${r0} 0 0 0 ${pt(r0, t0)} Z" fill="${c.red}"/>`;
    }
    return `<path d="${g.outlineSvgPath}" fill="${c.kerb}"/>` + s;
  }
  // A tapered border keeps its stripes inside its own outline.
  const id =
    'stripes-' + Math.abs([...g.outlineSvgPath].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7)).toString(36);
  for (let x = 0; x < p.lengthMm!; x += 40) s += r(x, 0, 20, w, c.red);
  return `<clipPath id="${id}"><path d="${g.outlineSvgPath}"/></clipPath><g clip-path="url(#${id})">${r(0, 0, p.lengthMm!, w, c.kerb)}${s}</g>`;
}
/** Trackside items, seen from above, filling their footprint. */
function scenery(p: SF.PieceParameters, kind: string, c: ReturnType<typeof palette>): string {
  if (p.type !== 'scenery') return '';
  const L = p.lengthMm!,
    w = p.widthMm,
    tint = /^#[0-9a-f]{6}$/i.test(p.tint || '') ? p.tint! : c.light;
  let s = '';
  if (kind === 'rail' || kind === 'wall' || kind === 'mesh' || kind === 'stone') {
    s += r(0, 0, L, w, kind === 'stone' ? '#8a8f93' : kind === 'mesh' ? '#5d646b' : tint, 'rx="2"');
    if (kind === 'rail') for (let x = 8; x < L; x += 50) s += r(x, -2, 6, w + 4, c.grey);
    if (kind === 'mesh') for (let x = 0; x < L; x += 8) s += line(`M ${x} 0 l ${w} ${w}`, '#9aa1a8', 0.8);
    if (kind === 'stone') for (let x = 6; x < L; x += 18) s += r(x, 1, 12, w - 2, '#a3a7aa', 'rx="2"');
    return s;
  }
  if (kind === 'clip')
    return r(0, 0, L, w, '#a9aeb3', `rx="${Math.min(L, w) / 4}"`) + r(L * 0.3, w * 0.3, L * 0.4, w * 0.4, '#6b7177');
  if (kind === 'support')
    return (
      r(0, w * 0.3, L, w * 0.4, tint, 'rx="3"') +
      r(0, 0, Math.min(30, L / 5), w, c.red, 'rx="3"') +
      r(L - Math.min(30, L / 5), 0, Math.min(30, L / 5), w, c.red, 'rx="3"')
    );
  if (kind === 'gantry' || kind === 'lights') {
    s +=
      r(0, 0, 18, w, c.grey, 'rx="3"') +
      r(L - 18, 0, 18, w, c.grey, 'rx="3"') +
      r(0, w * 0.3, L, w * 0.4, tint, 'rx="3"');
    if (kind === 'lights')
      for (let i = 0; i < 5; i++)
        s += `<circle cx="${L * (0.25 + i * 0.125)}" cy="${w / 2}" r="${w * 0.12}" fill="${c.glow}"/>`;
    return s;
  }
  if (kind === 'display' || kind === 'tower') {
    s +=
      r(0, 0, L, w, c.box, `rx="8" stroke="${c.grey}" stroke-width="2"`) +
      r(L * 0.12, w * 0.2, L * 0.76, w * 0.6, kind === 'tower' ? c.dark : '#1d6b8c', 'rx="4"');
    if (p.label) s += text(L / 2, w * 0.62, p.label, Math.min(w * 0.3, L / 6), c.ink);
    return s;
  }
  if (kind === 'loop')
    return `<ellipse cx="${L / 2}" cy="${w / 2}" rx="${L / 2}" ry="${w / 2}" fill="none" stroke="${tint}" stroke-width="${Math.min(L, w) / 5}"/>`;
  if (kind === 'barrels') {
    for (let x = 12; x < L; x += 26)
      s += `<circle cx="${x}" cy="${w / 2}" r="10" fill="${c.red}" stroke="${c.light}" stroke-width="2"/>`;
    return s;
  }
  return (
    r(0, 0, L, w, c.box, `rx="6" stroke="${c.grey}"`) +
    (p.label ? text(L / 2, w / 2 + 5, p.label, Math.min(16, w / 3), c.ink) : '')
  );
}
export { DETAILS, details };
