// Exact pieces in FreeForm: straights and circular corners added by size, a DXF path turned
// into a drawing, dimensions found on the drawn slot and edited by number, and sections
// raised to a height with ramps worked out from the steepest slope allowed.
import * as F from './core.ts';
import * as Dxf from './dxf.ts';
import * as Tools from './freeform-tools.ts';
import type { DxfPath, DxfSegment } from './dxf.ts';
import type { FreeformModel, FreeformNode } from './freeform.ts';
import type { StretchSplit } from './freeform-tools.ts';

type Vec = number[];
/** One run of the drawn slot that is exactly straight or exactly circular. */
export interface ExactPiece {
  kind: 'straight' | 'corner';
  /** The first span (span i runs from node i to node i + 1) and how many spans it covers. */
  first: number;
  count: number;
  lengthMm: number;
  /** Corners: radius, centre and signed angle (positive turns right, as Y counts down). */
  radiusMm: number;
  centre: Vec;
  sweepDeg: number;
  /** Where its label goes, and the side to put it on (a unit vector). */
  mid: Vec;
  side: Vec;
}
/** What a dimension edit did: the new drawing, and any other piece that changed to keep the loop closed. */
export interface ExactEdit {
  model: FreeformModel;
  notes: string[];
}

const FF = F.FreeForm,
  S = F.Routed.Spline,
  QUARTER = Math.PI / 4,
  clone = <T>(v: T): T => structuredClone(v),
  add = (a: Vec, b: Vec) => [a[0] + b[0], a[1] + b[1]],
  sub = (a: Vec, b: Vec) => [a[0] - b[0], a[1] - b[1]],
  mul = (a: Vec, k: number) => [a[0] * k, a[1] * k],
  dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1],
  cross = (a: Vec, b: Vec) => a[0] * b[1] - a[1] * b[0],
  len = (a: Vec) => Math.hypot(a[0], a[1]),
  unit = (a: Vec) => mul(a, 1 / (len(a) || 1)),
  wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)),
  round = (v: number) => Number(v.toFixed(4)),
  /** Right of travel (Y counts down). */
  right = (d: Vec) => [-d[1], d[0]];

// ---------------------------------------------------------------- spans and nodes
/** A cubic span between two points, with its handles relative to each end. */
interface Span {
  a: Vec;
  b: Vec;
  out: Vec;
  in: Vec;
  za: number;
  zb: number;
}
/** Spans for a straight. */
function straightSpan(a: Vec, b: Vec, za = 0, zb = za): Span {
  const third = mul(sub(b, a), 1 / 3);
  return { a, b, out: third, in: mul(third, -1), za, zb };
}
/** Spans for a circular arc around c from angle a0 turning by sweep, in pieces of 45° or less. */
function arcSpans(c: Vec, r: number, a0: number, sweep: number, za = 0, zb = za): Span[] {
  const k = Math.max(1, Math.ceil(Math.abs(sweep) / QUARTER - 1e-9)),
    step = sweep / k,
    h = (4 / 3) * Math.tan(Math.abs(step) / 4) * r,
    at = (t: number) => [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)],
    dir = (t: number) => mul([-Math.sin(t), Math.cos(t)], Math.sign(step));
  return Array.from({ length: k }, (_, j) => {
    const t0 = a0 + step * j,
      t1 = t0 + step;
    return {
      a: at(t0),
      b: at(t1),
      out: mul(dir(t0), h),
      in: mul(dir(t1), -h),
      za: za + ((zb - za) * j) / k,
      zb: za + ((zb - za) * (j + 1)) / k,
    };
  });
}
function spansOf(s: DxfSegment): Span[] {
  return s.kind === 'line' ? [straightSpan(s.a, s.b, s.za, s.zb)] : arcSpans(s.c, s.r, s.a0, s.sweep, s.za, s.zb);
}
/** How a node bends: smooth where the curve carries straight on through it, manual at a kink. */
function modeOf(n: { in: Vec; out: Vec }) {
  return len(n.in) > 1e-9 &&
    len(n.out) > 1e-9 &&
    Math.abs(cross(unit(n.in), unit(n.out))) < 1e-6 &&
    dot(n.in, n.out) < 0
    ? 'smooth'
    : 'manual';
}
function nodesOf(spans: Span[], closed: boolean, heights: boolean): FreeformNode[] {
  const nodes = spans.map(
    (s, j): FreeformNode => ({
      id: FF.uid(),
      p: s.a.map(round),
      in: j || closed ? spans[(j + spans.length - 1) % spans.length].in.map(round) : [0, 0],
      out: s.out.map(round),
      mode: 'manual',
      locked: false,
      ...(heights ? { heightMm: round(s.za) } : {}),
    })
  );
  if (!closed) {
    const last = spans.at(-1)!;
    nodes.push({
      id: FF.uid(),
      p: last.b.map(round),
      in: last.in.map(round),
      out: [0, 0],
      mode: 'manual',
      locked: false,
      ...(heights ? { heightMm: round(last.zb) } : {}),
    });
  }
  for (const n of nodes) n.mode = modeOf(n);
  return nodes;
}

// ---------------------------------------------------------------- DXF import
/** Lane settings for a drawing made from a DXF path. */
export interface ImportLanes {
  laneCount: number;
  referenceLane: number;
  side: number;
}
/**
 * The drawing for one DXF path, moved so `centre` (when given) is the middle of `frame`
 * (the bounds of everything imported with it).
 */
function fromPath(path: DxfPath, lanes: ImportLanes, move: Vec = [0, 0]): FreeformModel {
  const spans = path.segments.flatMap(spansOf).map(s => ({ ...s, a: add(s.a, move), b: add(s.b, move) })),
    count = spans.length + (path.closed ? 0 : 1);
  if (count > FF.MAX)
    throw Error(
      'This path needs ' +
        count +
        ' points; FreeForm takes up to ' +
        FF.MAX +
        '. Join short lines in the CAD sketch first.'
    );
  const heights = path.segments.some(s => Math.abs(s.za) > 1e-6 || Math.abs(s.zb) > 1e-6),
    m = FF.configure(FF.empty(1), lanes.laneCount, lanes.referenceLane, lanes.side);
  m.nodes = nodesOf(spans, path.closed, heights);
  m.closed = path.closed && m.nodes.length >= 3;
  return FF.validate(m);
}
/** Bounds [x, y, width, height] of some paths. */
function bounds(paths: DxfPath[]): number[] {
  const pts = paths.flatMap(p => Dxf.sample(p, 20));
  const xs = pts.map(p => p[0]),
    ys = pts.map(p => p[1]),
    x = Math.min(...xs),
    y = Math.min(...ys);
  return [x, y, Math.max(...xs) - x, Math.max(...ys) - y];
}
/**
 * Lane settings for an imported track: `drawn` is the path to draw from, and the other lanes
 * lie to one side of it, spacing apart.
 */
function lanesFor(paths: DxfPath[], lanes: number[], drawn: number): ImportLanes & { order: number } {
  const line = Dxf.sample(paths[drawn], 5),
    sides = lanes
      .filter(i => i !== drawn)
      .map(i => {
        const p = Dxf.sample(paths[i], 50),
          k = Math.floor(p.length / 2),
          d = [p[k + 1][0] - p[k - 1][0], p[k + 1][1] - p[k - 1][1]];
        return Dxf.offset(p[k], line, paths[drawn].closed, unit(d));
      }),
    rightCount = sides.filter(v => v > 0).length,
    leftCount = sides.length - rightCount;
  // FreeForm numbers lanes from one side: the drawn one sits between its left and right neighbours.
  const side = rightCount >= leftCount ? 1 : -1,
    before = side === 1 ? leftCount : rightCount;
  return { laneCount: lanes.length, referenceLane: before + 1, side, order: before };
}

// ---------------------------------------------------------------- drawing pieces by size
/** Where the drawing ends and which way it is heading (null for an empty drawing). */
function end(model: FreeformModel): { p: Vec; dir: Vec | null } | null {
  const n = model.nodes.length;
  if (!n) return null;
  const last = model.nodes[n - 1];
  if (len(last.in) > 1e-9) return { p: last.p, dir: unit(mul(last.in, -1)) };
  if (n > 1) return { p: last.p, dir: unit(sub(last.p, model.nodes[n - 2].p)) };
  if (len(last.out) > 1e-9) return { p: last.p, dir: unit(last.out) };
  return { p: last.p, dir: null };
}
/** A start for the first piece: a point and a heading in degrees (0 is to the right, 90 down). */
export interface ExactStart {
  p: Vec;
  headingDeg: number;
}
function begin(model: FreeformModel, start: ExactStart | null) {
  if (model.closed) throw Error('Reopen the loop to add pieces.');
  const m = clone(model);
  let at = end(m);
  if (!at) {
    if (!start || !start.p.every(Number.isFinite) || !Number.isFinite(start.headingDeg))
      throw Error('Enter where the first piece starts.');
    m.nodes.push({ id: FF.uid(), p: start.p.slice(), in: [0, 0], out: [0, 0], mode: 'manual', locked: false });
    at = { p: start.p, dir: null };
  }
  const dir =
    at.dir ||
    (start ? [Math.cos((start.headingDeg * Math.PI) / 180), Math.sin((start.headingDeg * Math.PI) / 180)] : [1, 0]);
  const last = m.nodes.at(-1)!;
  if (last.locked) throw Error('Unlock the last point to add pieces after it.');
  return { m, last, dir };
}
function finishAppend(m: FreeformModel, last: FreeformNode, spans: Span[]) {
  if (m.nodes.length + spans.length > FF.MAX) throw Error('FreeForm takes up to ' + FF.MAX + ' points.');
  last.out = spans[0].out.map(round);
  last.mode = modeOf(last);
  const height = last.heightMm;
  spans.forEach((s, j) => {
    const next = spans[j + 1];
    m.nodes.push({
      id: FF.uid(),
      p: s.b.map(round),
      in: s.in.map(round),
      out: next ? next.out.map(round) : [0, 0],
      mode: next ? 'smooth' : 'manual',
      locked: false,
      ...(height !== undefined ? { heightMm: height } : {}),
    });
  });
  return FF.validate(m);
}
/** Adds a straight of `lengthMm` to the end of the drawing, carrying on in its direction. */
function addStraight(model: FreeformModel, lengthMm: number, start: ExactStart | null = null) {
  if (!Number.isFinite(lengthMm) || lengthMm < 1 || lengthMm > 50000) throw Error('Enter a length of 1–50,000 mm.');
  const { m, last, dir } = begin(model, start);
  return finishAppend(m, last, [straightSpan(last.p, add(last.p, mul(dir, lengthMm)))]);
}
/** Adds a circular corner of `radiusMm` turning `angleDeg` to the left or right. */
function addCorner(
  model: FreeformModel,
  radiusMm: number,
  angleDeg: number,
  turn: 'left' | 'right',
  start: ExactStart | null = null
) {
  if (!Number.isFinite(radiusMm) || radiusMm < 10 || radiusMm > 50000) throw Error('Enter a radius of 10–50,000 mm.');
  if (!Number.isFinite(angleDeg) || angleDeg <= 0 || angleDeg > 360) throw Error('Enter an angle of up to 360°.');
  const { m, last, dir } = begin(model, start),
    k = turn === 'right' ? 1 : -1,
    centre = add(last.p, mul(right(dir), radiusMm * k)),
    a0 = Math.atan2(last.p[1] - centre[1], last.p[0] - centre[0]);
  return finishAppend(m, last, arcSpans(centre, radiusMm, a0, ((k * angleDeg) / 180) * Math.PI));
}

// ---------------------------------------------------------------- finding dimensions
type Shape = { kind: 'line'; dir: Vec; length: number } | { kind: 'arc'; c: Vec; r: number; sweep: number };
/** Whether span i is exactly straight or (to within a tiny tolerance) circular. */
function shape(model: FreeformModel, i: number): Shape | null {
  const c = FF.controls(model, i),
    chord = sub(c[3], c[0]),
    l = len(chord);
  if (l < 0.01) return null;
  const u = unit(chord),
    inside = (p: Vec) => {
      const v = sub(p, c[0]),
        along = dot(v, u);
      return Math.abs(cross(u, v)) < 0.005 && along > -0.005 && along < l + 0.005;
    };
  if (inside(c[1]) && inside(c[2])) return { kind: 'line', dir: u, length: l };
  // The circle through both ends and the middle of the span; a near-circular span fits it closely.
  const p = c[0],
    q = S.evaluate(c, 0.5).p,
    w = c[3],
    fit = circle(p, q, w);
  if (!fit) return null;
  const centre = fit.c,
    r = fit.r,
    angle = (v: Vec) => Math.atan2(v[1] - centre[1], v[0] - centre[0]),
    sweep = wrap(angle(q) - angle(p)) + wrap(angle(w) - angle(q)),
    tolerance = Math.max(0.05, r * 3e-4);
  if (Math.abs(sweep) < 1e-3) return null;
  for (const t of [0.1, 0.25, 0.75, 0.9])
    if (Math.abs(len(sub(S.evaluate(c, t).p, centre)) - r) > tolerance) return null;
  // The ends must leave along the circle, not cut across it.
  const t0 = S.evaluate(c, 0).normal,
    radial = unit(sub(p, centre));
  if (Math.abs(dot(t0, radial)) < 1 - 1e-4) return null;
  return { kind: 'arc', c: centre, r, sweep };
}
/** The straights and corners of the drawn slot, each run of spans that continue one another joined. */
function pieces(model: FreeformModel): ExactPiece[] {
  const n = model.nodes.length,
    spans = model.closed ? n : Math.max(0, n - 1),
    shapes = Array.from({ length: spans }, (_, i) => {
      try {
        return shape(model, i);
      } catch {
        return null;
      }
    });
  // Points along spans first… (four on each) and the last end.
  const along = (first: number, count: number) => {
    const pts: Vec[] = [];
    for (let j = 0; j < count; j++) {
      const c = FF.controls(model, (first + j) % spans);
      for (const t of [0, 0.25, 0.5, 0.75]) pts.push(S.evaluate(c, t).p);
    }
    pts.push(model.nodes[(first + count) % n].p);
    return pts;
  };
  // The circle a run of spans lies on, fitted over the whole run (a short piece alone is too rough).
  const circleOf = (first: number, count: number) => {
    const pts = along(first, count),
      k = pts.length - 1,
      full = len(sub(pts[0], pts[k])) < 1e-6,
      fit = full
        ? circle(pts[0], pts[Math.round(k / 3)], pts[Math.round((2 * k) / 3)])
        : circle(pts[0], pts[Math.round(k / 2)], pts[k]);
    if (!fit) return null;
    const tolerance = Math.max(0.05, fit.r * 3e-4),
      angle = (v: Vec) => Math.atan2(v[1] - fit.c[1], v[0] - fit.c[0]);
    if (pts.some(p => Math.abs(len(sub(p, fit.c)) - fit.r) > tolerance)) return null;
    let sweep = 0,
      turn = 0;
    for (let j = 1; j <= k; j++) {
      const step = wrap(angle(pts[j]) - angle(pts[j - 1]));
      if (turn && Math.sign(step) !== turn) return null;
      turn = Math.sign(step);
      sweep += step;
    }
    return { c: fit.c, r: fit.r, sweep };
  };
  const runs: { first: number; count: number }[] = [];
  const joins = (first: number, count: number) => {
    const s = shapes[first]!;
    if (s.kind === 'line') {
      const t = shapes[(first + count - 1) % spans]!;
      return t.kind === 'line' && dot(s.dir, t.dir) > 1 - 1e-9;
    }
    return shapes[(first + count - 1) % spans]?.kind === 'arc' && !!circleOf(first, count);
  };
  for (let i = 0; i < spans; i++) {
    if (!shapes[i]) continue;
    const last = runs.at(-1);
    if (last && last.first + last.count === i && joins(last.first, last.count + 1)) last.count++;
    else runs.push({ first: i, count: 1 });
  }
  // Across the closing seam of a loop.
  if (model.closed && runs.length > 1) {
    const first = runs[0],
      last = runs.at(-1)!;
    if (
      first.first === 0 &&
      last.first + last.count === spans &&
      shapes[last.first]!.kind === shapes[0]!.kind &&
      joins(last.first, last.count + first.count)
    ) {
      last.count += first.count;
      runs.shift();
    }
  }
  return runs.map(({ first, count }): ExactPiece => {
    const s = shapes[first]!,
      start = model.nodes[first].p,
      finish = model.nodes[(first + count) % n].p;
    if (s.kind === 'line') {
      const length = len(sub(finish, start)),
        mid = mul(add(start, finish), 0.5);
      return {
        kind: 'straight',
        first,
        count,
        lengthMm: length,
        radiusMm: 0,
        centre: mid,
        sweepDeg: 0,
        mid,
        side: mul(right(s.dir), -1),
      };
    }
    const fit = circleOf(first, count) || s,
      a0 = Math.atan2(start[1] - fit.c[1], start[0] - fit.c[0]),
      middle = a0 + fit.sweep / 2,
      mid = [fit.c[0] + fit.r * Math.cos(middle), fit.c[1] + fit.r * Math.sin(middle)];
    return {
      kind: 'corner',
      first,
      count,
      lengthMm: fit.r * Math.abs(fit.sweep),
      radiusMm: fit.r,
      centre: fit.c,
      sweepDeg: (fit.sweep * 180) / Math.PI,
      mid,
      side: unit(sub(fit.c, mid)),
    };
  });
}
/** The circle through three points (null when they are in a line). */
function circle(p: Vec, q: Vec, w: Vec): { c: Vec; r: number } | null {
  const den = 2 * (p[0] * (q[1] - w[1]) + q[0] * (w[1] - p[1]) + w[0] * (p[1] - q[1])),
    scale = Math.max(len(sub(q, p)), len(sub(w, p)), 1e-9);
  if (Math.abs(den) < 1e-9 * scale * scale) return null;
  const s2 = (v: Vec) => v[0] * v[0] + v[1] * v[1],
    c = [
      (s2(p) * (q[1] - w[1]) + s2(q) * (w[1] - p[1]) + s2(w) * (p[1] - q[1])) / den,
      (s2(p) * (w[0] - q[0]) + s2(q) * (p[0] - w[0]) + s2(w) * (q[0] - p[0])) / den,
    ],
    r = len(sub(p, c));
  return r > 1e6 ? null : { c, r };
}

// ---------------------------------------------------------------- editing dimensions
/** Node indexes from `from` to `to`, both included, going forward (empty when `from` is just past `to`). */
function between(model: FreeformModel, from: number, to: number): number[] {
  const n = model.nodes.length,
    out: number[] = [];
  if ((to + 1) % n === from % n && model.closed) return out;
  if (!model.closed && from > to) return out;
  for (let i = from % n; ; i = (i + 1) % n) {
    out.push(i);
    if (i === to || out.length > n) break;
  }
  return out;
}
function shift(model: FreeformModel, indexes: number[], delta: Vec) {
  for (const i of indexes) {
    const node = model.nodes[i];
    if (node.locked) throw Error('Unlock Point ' + (i + 1) + ' first: this change moves it.');
    node.p = add(node.p, delta).map(round);
  }
}
/** Puts the nodes inside straight `piece` back on the line between its (moved) ends, as far along as before. */
function restraighten(model: FreeformModel, piece: ExactPiece, before: Vec[]) {
  const n = model.nodes.length,
    ids = Array.from({ length: piece.count + 1 }, (_, j) => (piece.first + j) % n),
    a0 = before[ids[0]],
    b0 = before[ids.at(-1)!],
    l0 = len(sub(b0, a0)),
    a = model.nodes[ids[0]].p,
    b = model.nodes[ids.at(-1)!].p,
    l = len(sub(b, a));
  if (l < 1 || dot(sub(b, a), sub(b0, a0)) <= 0)
    throw Error('That is too far: the straight from Point ' + (ids[0] + 1) + ' would shrink to nothing.');
  for (const [j, i] of ids.entries()) {
    if (j && j < ids.length - 1) {
      const f = dot(sub(before[i], a0), sub(b0, a0)) / (l0 * l0);
      model.nodes[i].p = add(a, mul(sub(b, a), f)).map(round);
    }
  }
  for (let j = 0; j < piece.count; j++) {
    const p = model.nodes[ids[j]],
      q = model.nodes[ids[j + 1]],
      third = mul(sub(q.p, p.p), 1 / 3);
    p.out = third.map(round);
    q.in = mul(third, -1).map(round);
  }
  return l;
}
/**
 * Moves everything after `piece` by `delta`. An open drawing just moves along; a loop stays
 * closed by lengthening or shortening one straight parallel to the move, or two that aren't.
 */
function carry(model: FreeformModel, list: ExactPiece[], index: number, delta: Vec, before: Vec[]): string[] {
  const piece = list[index],
    n = model.nodes.length,
    e = (piece.first + piece.count) % n;
  if (len(delta) < 1e-9) return [];
  if (!model.closed) {
    if (e < n - 1) shift(model, between(model, e + 1, n - 1), delta);
    return [];
  }
  const after = list
      .map((p, i) => ({ p, i }))
      .filter(x => x.i !== index)
      .sort((x, y) => ((x.p.first - e + n) % n) - ((y.p.first - e + n) % n)),
    straights = after.filter(x => x.p.kind === 'straight').map(x => x.p),
    // Directions as they were before anything moved.
    dirOf = (p: ExactPiece) => unit(sub(before[(p.first + p.count) % n], before[p.first])),
    u = unit(delta),
    describe = (p: ExactPiece, old: number, now: number) =>
      'The straight from Point ' +
      (p.first + 1) +
      ' is now ' +
      Number(now.toFixed(1)) +
      ' mm (was ' +
      Number(old.toFixed(1)) +
      ').';
  const one = straights.find(p => Math.abs(cross(dirOf(p), u)) < 1e-6);
  if (one) {
    const old = one.lengthMm;
    shift(model, between(model, e + 1, one.first), delta);
    return [describe(one, old, restraighten(model, one, before))];
  }
  for (let a = 0; a < straights.length; a++)
    for (let b = a + 1; b < straights.length; b++) {
      const u1 = dirOf(straights[a]),
        u2 = dirOf(straights[b]),
        det = cross(u1, u2);
      if (Math.abs(det) < 1e-6) continue;
      // delta = alpha·u1 + beta·u2
      const beta = cross(u1, delta) / det,
        first = straights[a],
        second = straights[b],
        oldA = first.lengthMm,
        oldB = second.lengthMm;
      shift(model, between(model, e + 1, first.first), delta);
      shift(model, between(model, (first.first + first.count) % n, second.first), mul(u2, beta));
      return [
        describe(first, oldA, restraighten(model, first, before)),
        describe(second, oldB, restraighten(model, second, before)),
      ];
    }
  throw Error(
    'Nothing else can change to keep the loop closed: it needs a straight that can grow or shrink. Reopen the loop, or move points instead.'
  );
}
function editable(model: FreeformModel, piece: ExactPiece) {
  const n = model.nodes.length;
  for (let j = 0; j <= piece.count; j++)
    if (model.nodes[(piece.first + j) % n].locked) throw Error('Unlock the points of this piece first.');
}
/** Sets the length of straight number `index` (from pieces()). */
function setLength(model: FreeformModel, index: number, lengthMm: number): ExactEdit {
  if (!Number.isFinite(lengthMm) || lengthMm < 1 || lengthMm > 50000) throw Error('Enter a length of 1–50,000 mm.');
  const list = pieces(model),
    piece = list[index];
  if (piece?.kind !== 'straight') throw Error('Choose a straight.');
  editable(model, piece);
  const m = clone(model),
    n = m.nodes.length,
    before = m.nodes.map(x => x.p.slice()),
    a = m.nodes[piece.first].p,
    endIndex = (piece.first + piece.count) % n,
    dir = unit(sub(m.nodes[endIndex].p, a)),
    delta = mul(dir, lengthMm - piece.lengthMm);
  m.nodes[endIndex].p = add(m.nodes[endIndex].p, delta).map(round);
  restraighten(m, piece, before);
  const notes = carry(m, list, index, delta, before);
  return { model: FF.validate(m), notes };
}
/** Sets the radius of corner number `index`, keeping where it starts and its angle. */
function setRadius(model: FreeformModel, index: number, radiusMm: number): ExactEdit {
  if (!Number.isFinite(radiusMm) || radiusMm < 10 || radiusMm > 50000) throw Error('Enter a radius of 10–50,000 mm.');
  const list = pieces(model),
    piece = list[index];
  if (piece?.kind !== 'corner') throw Error('Choose a corner.');
  editable(model, piece);
  const m = clone(model),
    n = m.nodes.length,
    before = m.nodes.map(x => x.p.slice()),
    ids = Array.from({ length: piece.count + 1 }, (_, j) => (piece.first + j) % n),
    start = m.nodes[ids[0]].p,
    k = radiusMm / piece.radiusMm,
    centre = add(start, mul(sub(piece.centre, start), k)),
    angles = ids.map(i => Math.atan2(before[i][1] - piece.centre[1], before[i][0] - piece.centre[0])),
    sign = Math.sign(piece.sweepDeg);
  for (const [j, i] of ids.entries())
    if (j)
      m.nodes[i].p = [centre[0] + radiusMm * Math.cos(angles[j]), centre[1] + radiusMm * Math.sin(angles[j])].map(
        round
      );
  for (let j = 0; j < piece.count; j++) {
    const step = Math.abs(wrap(angles[j + 1] - angles[j])),
      h = (4 / 3) * Math.tan(step / 4) * radiusMm,
      dir = (t: number) => mul([-Math.sin(t), Math.cos(t)], sign);
    m.nodes[ids[j]].out = mul(dir(angles[j]), h).map(round);
    m.nodes[ids[j + 1]].in = mul(dir(angles[j + 1]), -h).map(round);
  }
  const last = ids.at(-1)!,
    delta = sub(m.nodes[last].p, before[last]),
    notes = carry(m, list, index, delta, before);
  return { model: FF.validate(m), notes };
}

// ---------------------------------------------------------------- heights by section
/** Distance along the drawn slot to each node (and the total). */
function distances(model: FreeformModel) {
  const n = model.nodes.length,
    spans = model.closed ? n : n - 1,
    lengths = Array.from({ length: spans }, (_, i) => S.arcMeasure(FF.controls(model, i)).length),
    at = [0];
  for (const l of lengths) at.push(at.at(-1)! + l);
  return { at, lengths, total: at.at(-1)! };
}
/** The node at distance d along the drawn slot, adding one when none is within 1 mm. */
function nodeAt(model: FreeformModel, d: number): { model: FreeformModel; id: string; split?: StretchSplit } {
  const { at, total } = distances(model),
    n = model.nodes.length;
  if (model.closed) d = ((d % total) + total) % total;
  for (let i = 0; i < at.length; i++)
    if (Math.abs(at[i] - d) < 1 || (model.closed && Math.abs(at[i] - d - total) < 1))
      return { model, id: model.nodes[i % n].id };
  const i = at.findIndex((v, j) => j < at.length - 1 && d > v && d < at[j + 1]);
  if (i < 0) throw Error('That ramp runs off the end of the drawing.');
  const arc = S.arcMeasure(FF.controls(model, i)),
    t = arc.parameter(d - at[i]),
    nodeId = model.nodes[i].id,
    out = FF.split(model, i, t);
  return { model: out.model, id: out.nodeId, split: { nodeId, t, newNodeId: out.nodeId } };
}
/** The height of the drawn slot at distance d (heights change evenly between points). */
function heightAt(model: FreeformModel, d: number) {
  const { at, total } = distances(model),
    n = model.nodes.length;
  if (model.closed) d = ((d % total) + total) % total;
  const i = Math.max(
    0,
    Math.min(
      at.length - 2,
      at.findIndex((_, j) => j < at.length - 1 && d <= at[j + 1])
    )
  );
  const arc = S.arcMeasure(FF.controls(model, i)),
    t = arc.parameter(Math.max(0, d - at[i])),
    a = model.nodes[i].heightMm || 0,
    b = model.nodes[(i + 1) % n].heightMm || 0;
  return a + (b - a) * t;
}
/**
 * Raises (or lowers) the stretch from `startId` to `endId` to `heightMm`, with a smooth ramp on
 * each side long enough that it is nowhere steeper than `slopePct`.
 */
function lift(model: FreeformModel, startId: string, endId: string, heightMm: number, slopePct: number) {
  if (!Number.isFinite(heightMm) || Math.abs(heightMm) > 5000) throw Error('Enter a height within ±5,000 mm.');
  if (!Number.isFinite(slopePct) || slopePct < 0.5 || slopePct > 30) throw Error('Enter a steepest slope of 0.5–30%.');
  Tools.span(model, startId, endId);
  const index = (id: string) => model.nodes.findIndex(n => n.id === id),
    { at, total } = distances(model),
    dS = at[index(startId)],
    dE0 = at[index(endId)],
    dE = dE0 >= dS ? dE0 : dE0 + total,
    // A smooth ramp is steepest in its middle, at 1.5 times its average slope.
    rampFor = (from: number) => (1.5 * Math.abs(heightMm - from)) / (slopePct / 100);
  let before = rampFor(model.nodes[index(startId)].heightMm || 0),
    after = rampFor(model.nodes[index(endId)].heightMm || 0);
  for (let k = 0; k < 2; k++) {
    if (model.closed || dS - before >= 0) before = rampFor(heightAt(model, dS - before));
    if (model.closed || dE + after <= total) after = rampFor(heightAt(model, dE + after));
  }
  const need = (v: number) => Number((v / 1000).toFixed(2)) + ' m';
  if (!model.closed && dS - before < -1)
    throw Error('There is not enough track before the start for a ramp that gentle: it needs ' + need(before) + '.');
  if (!model.closed && dE + after > total + 1)
    throw Error('There is not enough track after the finish for a ramp that gentle: it needs ' + need(after) + '.');
  if (model.closed && before + after + (dE - dS) > total - 2)
    throw Error(
      'The ramps need ' + need(before + after) + ' of track and the loop has only ' + need(total - (dE - dS)) + ' left.'
    );
  const fromHeight = before >= 1 ? heightAt(model, dS - before) : heightMm,
    toHeight = after >= 1 ? heightAt(model, dE + after) : heightMm,
    splits: StretchSplit[] = [];
  let m = clone(model),
    rampStart: string | null = null,
    rampEnd: string | null = null;
  if (after >= 1) {
    const r = nodeAt(m, Math.min(dE + after, model.closed ? Infinity : total));
    m = r.model;
    rampEnd = r.id;
    if (r.split) splits.push(r.split);
  }
  if (before >= 1) {
    const r = nodeAt(m, Math.max(dS - before, model.closed ? -Infinity : 0));
    m = r.model;
    rampStart = r.id;
    if (r.split) splits.push(r.split);
  }
  for (const i of between(m, index2(m, startId), index2(m, endId))) m.nodes[i].heightMm = heightMm;
  let steepest = 0;
  if (rampStart) {
    const r = Tools.ramp(m, null as unknown as SF.RoutedProfile, rampStart, startId, fromHeight, heightMm);
    m = r.model;
    splits.push(...r.splits);
    steepest = Math.max(steepest, r.maxGradientPct);
  }
  if (rampEnd) {
    const r = Tools.ramp(m, null as unknown as SF.RoutedProfile, endId, rampEnd, heightMm, toHeight);
    m = r.model;
    splits.push(...r.splits);
    steepest = Math.max(steepest, r.maxGradientPct);
  }
  return {
    model: FF.validate(m),
    splits,
    steepestPct: steepest,
    rampsMm: [before >= 1 ? before : 0, after >= 1 ? after : 0],
  };
}
function index2(model: FreeformModel, id: string) {
  return model.nodes.findIndex(n => n.id === id);
}

export {
  fromPath,
  bounds,
  lanesFor,
  end,
  addStraight,
  addCorner,
  pieces,
  setLength,
  setRadius,
  lift,
  heightAt,
  distances,
};
