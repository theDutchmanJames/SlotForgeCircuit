// Reads the lines and arcs of a DXF drawing (for example a sketch saved from Fusion) and joins
// them into paths. Y is flipped so the drawing reads the same way up as in the CAD program.

/** A straight from a to b, or an arc around c of radius r from angle a0 turning by sweep (radians, Y down). */
export type DxfSegment =
  | { kind: 'line'; a: number[]; b: number[]; za: number; zb: number }
  | { kind: 'arc'; c: number[]; r: number; a0: number; sweep: number; za: number; zb: number };
/** Joined segments: closed when the last one ends where the first starts. */
export interface DxfPath {
  segments: DxfSegment[];
  closed: boolean;
  lengthMm: number;
}
export interface DxfDrawing {
  segments: DxfSegment[];
  /** Millimetres per drawing unit, from the file's $INSUNITS (1 when it doesn't say). */
  unitMm: number;
  /** Whether the file named its units. */
  unitsKnown: boolean;
  /** Entities that aren't lines, arcs, circles or polylines, by type. */
  skipped: Record<string, number>;
}
/** Parallel paths a fixed distance apart: the slots of one track. */
export interface DxfTrack {
  /** Path indexes, from one outside lane across to the other. */
  lanes: number[];
  spacingMm: number;
  /** The largest difference from spacingMm along the track. */
  spreadMm: number;
}

const UNITS: Record<number, number> = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 8: 0.0000254, 9: 0.0254, 10: 914.4 };
const TAU = Math.PI * 2;

/** Pairs of group code and value. */
function pairs(text: string): [number, string][] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/),
    out: [number, string][] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i].trim());
    if (!Number.isInteger(code)) throw Error('This is not a text DXF file. Save the sketch as DXF (not binary DXF).');
    out.push([code, lines[i + 1].trim()]);
  }
  return out;
}
/** Reads a DXF file's text. */
function parse(text: string): DxfDrawing {
  if (!/\bSECTION\b/.test(text.slice(0, 4000)) && !/\bENTITIES\b/.test(text)) throw Error('This is not a DXF drawing.');
  const all = pairs(text),
    segments: DxfSegment[] = [],
    skipped: Record<string, number> = {};
  let unitMm = 1,
    unitsKnown = false;
  for (let i = 0; i < all.length - 1; i++)
    if (all[i][0] === 9 && all[i][1] === '$INSUNITS') {
      const code = Number(all[i + 1][1]);
      if (UNITS[code]) {
        unitMm = UNITS[code];
        unitsKnown = true;
      }
    }
  // Only the ENTITIES section: blocks hold definitions that may never be placed.
  let start = all.findIndex((p, i) => p[0] === 2 && p[1] === 'ENTITIES' && all[i - 1]?.[1] === 'SECTION');
  if (start < 0) throw Error('This DXF has no drawing entities.');
  const entities: { type: string; codes: [number, string][] }[] = [];
  for (let i = start + 1; i < all.length; i++) {
    const [code, value] = all[i];
    if (code !== 0) {
      entities.at(-1)?.codes.push([code, value]);
      continue;
    }
    if (value === 'ENDSEC') break;
    entities.push({ type: value, codes: [] });
  }
  const num = (codes: [number, string][], code: number, fallback = 0) => {
    const hit = codes.find(c => c[0] === code);
    return hit ? Number(hit[1]) : fallback;
  };
  // Polylines of the older kind: POLYLINE, its VERTEX entities, then SEQEND.
  let poly: { closed: boolean; vertices: number[][] } | null = null;
  const addPolyline = (vertices: number[][], closed: boolean) => {
    const n = vertices.length;
    for (let j = 0; j < (closed ? n : n - 1); j++) {
      const p = vertices[j],
        q = vertices[(j + 1) % n];
      bulge(segments, [p[0], p[1]], [q[0], q[1]], p[3], p[2], q[2]);
    }
  };
  for (const e of entities) {
    const c = e.codes;
    if (e.type === 'LINE')
      segments.push({
        kind: 'line',
        a: [num(c, 10), num(c, 20)],
        b: [num(c, 11), num(c, 21)],
        za: num(c, 30),
        zb: num(c, 31),
      });
    else if (e.type === 'ARC' || e.type === 'CIRCLE') {
      const a0 = e.type === 'ARC' ? num(c, 50) : 0;
      let a1 = e.type === 'ARC' ? num(c, 51) : 360;
      while (a1 <= a0) a1 += 360;
      const z = num(c, 30);
      segments.push({
        kind: 'arc',
        c: [num(c, 10), num(c, 20)],
        r: num(c, 40),
        a0: (a0 * Math.PI) / 180,
        sweep: ((a1 - a0) * Math.PI) / 180,
        za: z,
        zb: z,
      });
    } else if (e.type === 'LWPOLYLINE') {
      const vertices: number[][] = [],
        z = num(c, 38);
      for (const [code, value] of c) {
        if (code === 10) vertices.push([Number(value), 0, z, 0]);
        else if (code === 20 && vertices.length) vertices.at(-1)![1] = Number(value);
        else if (code === 42 && vertices.length) vertices.at(-1)![3] = Number(value);
      }
      addPolyline(vertices, (num(c, 70) & 1) === 1);
    } else if (e.type === 'POLYLINE') poly = { closed: (num(c, 70) & 1) === 1, vertices: [] };
    else if (e.type === 'VERTEX' && poly) poly.vertices.push([num(c, 10), num(c, 20), num(c, 30), num(c, 42)]);
    else if (e.type === 'SEQEND' && poly) {
      addPolyline(poly.vertices, poly.closed);
      poly = null;
    } else if (!['POINT', 'VERTEX', 'SEQEND'].includes(e.type)) skipped[e.type] = (skipped[e.type] || 0) + 1;
  }
  // Flip Y (DXF counts up, Circuit counts down); an arc then turns the other way.
  const flipped = segments
    .filter(s => (s.kind === 'line' ? dist(s.a, s.b) > 1e-9 : s.r > 1e-9 && s.sweep > 1e-12))
    .map(
      (s): DxfSegment =>
        s.kind === 'line'
          ? { ...s, a: [s.a[0], -s.a[1]], b: [s.b[0], -s.b[1]] }
          : { ...s, c: [s.c[0], -s.c[1]], a0: -s.a0, sweep: -s.sweep }
    );
  if (!flipped.length) throw Error('No lines or arcs were found in this DXF.');
  return { segments: flipped, unitMm, unitsKnown, skipped };
}
/** A polyline step from p to q: straight, or an arc when bulge (tan of a quarter of its angle) isn't 0. */
function bulge(out: DxfSegment[], p: number[], q: number[], b: number, za: number, zb: number) {
  za ||= 0;
  zb ||= za;
  if (!b || Math.abs(b) < 1e-9) {
    out.push({ kind: 'line', a: p, b: q, za, zb });
    return;
  }
  const sweep = 4 * Math.atan(b),
    chord = dist(p, q),
    r = chord / (2 * Math.abs(Math.sin(sweep / 2))),
    mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2],
    // Distance from the chord's middle to the centre, on the left for an anticlockwise arc.
    h = Math.sqrt(Math.max(0, r * r - (chord / 2) ** 2)) * (Math.abs(sweep) > Math.PI ? -1 : 1) * Math.sign(b),
    n = [-(q[1] - p[1]) / chord, (q[0] - p[0]) / chord],
    c = [mid[0] + n[0] * h, mid[1] + n[1] * h];
  out.push({ kind: 'arc', c, r, a0: Math.atan2(p[1] - c[1], p[0] - c[0]), sweep, za, zb });
}
function dist(a: number[], b: number[]) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}
function ends(s: DxfSegment): [number[], number[]] {
  if (s.kind === 'line') return [s.a, s.b];
  const at = (t: number) => [s.c[0] + s.r * Math.cos(t), s.c[1] + s.r * Math.sin(t)];
  return [at(s.a0), at(s.a0 + s.sweep)];
}
/** Direction of travel at the start (0) or end (1) of a segment. */
function tangent(s: DxfSegment, end: 0 | 1): number[] {
  if (s.kind === 'line') {
    const d = dist(s.a, s.b);
    return [(s.b[0] - s.a[0]) / d, (s.b[1] - s.a[1]) / d];
  }
  const t = s.a0 + (end ? s.sweep : 0),
    k = Math.sign(s.sweep);
  return [-Math.sin(t) * k, Math.cos(t) * k];
}
function reverse(s: DxfSegment): DxfSegment {
  return s.kind === 'line'
    ? { ...s, a: s.b, b: s.a, za: s.zb, zb: s.za }
    : { ...s, a0: s.a0 + s.sweep, sweep: -s.sweep, za: s.zb, zb: s.za };
}
function length(s: DxfSegment) {
  return s.kind === 'line' ? dist(s.a, s.b) : s.r * Math.abs(s.sweep);
}
function scale(s: DxfSegment, k: number): DxfSegment {
  return s.kind === 'line'
    ? { ...s, a: s.a.map(v => v * k), b: s.b.map(v => v * k), za: s.za * k, zb: s.zb * k }
    : { ...s, c: s.c.map(v => v * k), r: s.r * k, za: s.za * k, zb: s.zb * k };
}
/**
 * Joins segments end to end into paths. Where several segments meet at one point, the path
 * carries on along the one that turns least, so a crossing in the drawing doesn't end a path.
 */
function chain(segments: DxfSegment[], tolerance = 0.05): DxfPath[] {
  const used = new Array(segments.length).fill(false),
    cell = Math.max(tolerance * 4, 1),
    grid = new Map<string, number[]>(),
    key = (p: number[]) => Math.floor(p[0] / cell) + ',' + Math.floor(p[1] / cell),
    endpoints = segments.map(ends);
  endpoints.forEach(([a, b], i) => {
    for (const p of [a, b]) {
      const k = key(p);
      if (!grid.get(k)?.includes(i)) grid.set(k, [...(grid.get(k) || []), i]);
    }
  });
  const near = (p: number[]) => {
    const [x, y] = [Math.floor(p[0] / cell), Math.floor(p[1] / cell)],
      out = new Set<number>();
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) for (const i of grid.get(x + dx + ',' + (y + dy)) || []) out.add(i);
    return [...out];
  };
  // The unused segment that best carries on from point p heading in direction d.
  const next = (p: number[], d: number[]): DxfSegment | null => {
    let best: { i: number; s: DxfSegment; score: number } | null = null;
    for (const i of near(p)) {
      if (used[i]) continue;
      const [a, b] = endpoints[i];
      for (const [q, s] of [
        [a, segments[i]],
        [b, reverse(segments[i])],
      ] as const) {
        if (dist(p, q) > tolerance) continue;
        const t = tangent(s, 0),
          score = t[0] * d[0] + t[1] * d[1];
        if (!best || score > best.score) best = { i, s, score };
      }
    }
    if (!best) return null;
    used[best.i] = true;
    return best.s;
  };
  const paths: DxfPath[] = [];
  for (let i = 0; i < segments.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    const list = [segments[i]];
    for (;;) {
      const last = list.at(-1)!,
        s = next(ends(last)[1], tangent(last, 1));
      if (!s) break;
      list.push(s);
    }
    let closed = list.length > 1 && dist(ends(list.at(-1)!)[1], ends(list[0])[0]) <= tolerance;
    if (list.length === 1 && list[0].kind === 'arc' && Math.abs(Math.abs(list[0].sweep) - TAU) < 1e-9) closed = true;
    if (!closed)
      for (;;) {
        const first = list[0],
          back = tangent(first, 0),
          s = next(ends(first)[0], [-back[0], -back[1]]);
        if (!s) break;
        list.unshift(reverse(s));
      }
    if (!closed) closed = list.length > 1 && dist(ends(list.at(-1)!)[1], ends(list[0])[0]) <= tolerance;
    paths.push({ segments: list, closed, lengthMm: list.reduce((n, s) => n + length(s), 0) });
  }
  return paths.sort((a, b) => b.lengthMm - a.lengthMm);
}
/** Points every `step` mm along a path. */
function sample(path: DxfPath, step = 10): number[][] {
  const out: number[][] = [];
  for (const s of path.segments) {
    const n = Math.max(1, Math.ceil(length(s) / step));
    for (let j = 0; j < n; j++) {
      const t = j / n;
      out.push(
        s.kind === 'line'
          ? [s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t]
          : [s.c[0] + s.r * Math.cos(s.a0 + s.sweep * t), s.c[1] + s.r * Math.sin(s.a0 + s.sweep * t)]
      );
    }
  }
  if (!path.closed) out.push(ends(path.segments.at(-1)!)[1]);
  return out;
}
/**
 * Signed distance from p to the nearest point of polyline `line` (positive on the right of travel).
 * With `dir`, only parts of the line running that way (or back) count: where a figure eight
 * crosses itself, the nearest point may be on the road crossing over.
 */
function offset(p: number[], line: number[][], closed: boolean, dir?: number[]): number {
  let best = Infinity,
    sign = 1;
  const n = line.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = line[i],
      b = line[(i + 1) % n],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      l2 = dx * dx + dy * dy || 1e-12,
      t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)),
      q = [a[0] + dx * t, a[1] + dy * t],
      d = dist(p, q);
    if (dir && Math.abs(dx * dir[0] + dy * dir[1]) < 0.7 * Math.sqrt(l2)) continue;
    if (d < best) {
      best = d;
      // Y counts down, so a positive cross product is on the right of travel.
      sign = dx * (p[1] - a[1]) - dy * (p[0] - a[0]) >= 0 ? 1 : -1;
    }
  }
  return best * sign;
}
/**
 * Finds the track: the largest group of paths that run parallel at a steady distance from each
 * other. Lanes come back in order across the track, with their usual spacing.
 */
function track(paths: DxfPath[]): DxfTrack | null {
  const candidates = paths.map((p, i) => ({ p, i })).filter(x => x.p.lengthMm >= 200);
  if (!candidates.length) return null;
  const samples = new Map(candidates.map(x => [x.i, sample(x.p, 5)])),
    pair = (a: number, b: number) => {
      const line = samples.get(a)!,
        pts = samples.get(b)!,
        stride = Math.max(1, Math.floor(pts.length / 80)),
        values: number[] = [];
      for (let j = 0; j < pts.length; j += stride) {
        const q = pts[(j + 1) % pts.length],
          o = pts[(j + pts.length - 1) % pts.length],
          l = dist(q, o) || 1;
        values.push(offset(pts[j], line, paths[a].closed, [(q[0] - o[0]) / l, (q[1] - o[1]) / l]));
      }
      const mean = values.reduce((n, v) => n + v, 0) / values.length,
        spread = Math.max(...values.map(v => Math.abs(v - mean)));
      return { mean, spread };
    };
  let best: DxfTrack | null = null,
    bestLength = 0;
  for (const { p, i } of candidates) {
    const members = [{ i, at: 0, spread: 0 }];
    for (const other of candidates) {
      if (other.i === i || other.p.closed !== p.closed) continue;
      // A lane's length differs from its neighbours' only through the corners: allow plenty.
      if (Math.abs(other.p.lengthMm - p.lengthMm) > 0.5 * p.lengthMm) continue;
      const r = pair(i, other.i);
      if (Math.abs(r.mean) >= 5 && Math.abs(r.mean) <= 2500 && r.spread <= Math.max(0.5, Math.abs(r.mean) * 0.005))
        members.push({ i: other.i, at: r.mean, spread: r.spread });
    }
    if (members.length < 2) continue;
    members.sort((a, b) => a.at - b.at);
    const gaps = members.slice(1).map((m, k) => m.at - members[k].at),
      spacing = gaps.reduce((n, v) => n + v, 0) / gaps.length,
      spread = Math.max(...gaps.map(g => Math.abs(g - spacing)), ...members.map(m => m.spread));
    // Lanes are evenly spaced: drop groups whose gaps differ a lot (a border is not a lane).
    if (gaps.some(g => Math.abs(g - spacing) > Math.max(1, spacing * 0.02))) continue;
    const total = members.reduce((n, m) => n + paths[m.i].lengthMm, 0);
    if (!best || members.length > best.lanes.length || (members.length === best.lanes.length && total > bestLength)) {
      best = { lanes: members.map(m => m.i), spacingMm: spacing, spreadMm: spread };
      bestLength = total;
    }
  }
  return best;
}

export { parse, chain, track, sample, scale, ends, tangent, reverse, length, offset };
