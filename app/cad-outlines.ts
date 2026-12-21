// Merged outlines and cutter-centre lines for the CAD export, made with the Manifold geometry library
// (overlaps.ts loads it). The library works on polygons, so arcs go in as fine steps and come back out as
// real arcs: refit() finds the runs of points that lie on one circle.
import type { CrossSection } from 'manifold-3d';
import * as F from './core.ts';
import type { Vec } from './routed-spline.ts';

/** A closed contour; bulges[i] is the DXF bulge of the span from points[i] (0 = straight). */
export interface Contour {
  points: Vec[];
  bulges: number[];
}
/** How far a step along an arc may stray from the arc, in mm. */
const FLATNESS = 0.002;
/** Points this close to a circle belong to it, in mm. */
const FIT = 0.001;
/** Gaps between joined pieces up to this wide are closed, in mm. */
export const CLOSE_GAP = 0.1;

const ready = () => F.Overlaps.ready();
/** The angle of one step along an arc of this radius. */
const step = (radius: number) => 2 * Math.acos(Math.max(0, 1 - FLATNESS / Math.max(radius, FLATNESS * 2)));

/** The points of an open path with its arcs in fine steps. */
function flatten(points: Vec[], bulges: number[]): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i < points.length; i++) {
    out.push(points[i]);
    const bulge = bulges[i];
    if (!bulge || i === points.length - 1) continue;
    const a = points[i],
      b = points[i + 1],
      h = (1 - bulge * bulge) / (4 * bulge),
      center = [(a[0] + b[0]) / 2 - (b[1] - a[1]) * h, (a[1] + b[1]) / 2 + (b[0] - a[0]) * h],
      radius = F.dist(a, center),
      start = Math.atan2(a[1] - center[1], a[0] - center[0]),
      sweep = 4 * Math.atan(bulge),
      n = Math.max(1, Math.ceil(Math.abs(sweep) / step(radius)));
    for (let k = 1; k < n; k++) {
      const t = start + (sweep * k) / n;
      out.push([center[0] + radius * Math.cos(t), center[1] + radius * Math.sin(t)]);
    }
  }
  return out;
}

function circle(a: Vec, b: Vec, c: Vec) {
  const bx = b[0] - a[0],
    by = b[1] - a[1],
    cx = c[0] - a[0],
    cy = c[1] - a[1],
    d = 2 * (bx * cy - by * cx);
  if (Math.abs(d) < 1e-9) return null;
  const x = (cy * (bx * bx + by * by) - by * (cx * cx + cy * cy)) / d,
    y = (bx * (cx * cx + cy * cy) - cx * (bx * bx + by * by)) / d;
  return { center: [a[0] + x, a[1] + y], radius: Math.hypot(x, y) };
}
/** The bulge of points i…j when they all lie on one arc, 0 for a straight run, or null. */
function fit(p: Vec[], i: number, j: number): number | null {
  const a = p[i],
    b = p[j],
    chord = F.dist(a, b);
  let straight = chord > 0;
  for (let k = i + 1; straight && k < j; k++) {
    const q = p[k],
      along = ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / chord,
      away = Math.abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / chord;
    straight = away < 1e-5 && along >= 0 && along <= chord;
  }
  if (straight) return 0;
  // Any three points share a circle, so an arc needs more of them.
  if (j - i < 4) return null;
  const c = circle(a, p[(i + j) >> 1], b);
  if (!c || c.radius > 1e5) return null;
  let sweep = 0;
  for (let k = i; k < j; k++) {
    const u = p[k],
      v = p[k + 1],
      half = F.dist(u, v) / 2;
    if (Math.abs(F.dist(v, c.center) - c.radius) > FIT) return null;
    // The steps are fine: a long one is a real straight side with its ends on the circle.
    if (c.radius - Math.sqrt(Math.max(0, c.radius * c.radius - half * half)) > FLATNESS * 4) return null;
    const turn = Math.atan2(
      (u[0] - c.center[0]) * (v[1] - c.center[1]) - (u[1] - c.center[1]) * (v[0] - c.center[0]),
      (u[0] - c.center[0]) * (v[0] - c.center[0]) + (u[1] - c.center[1]) * (v[1] - c.center[1])
    );
    if (sweep && Math.sign(turn) !== Math.sign(sweep)) return null;
    sweep += turn;
  }
  // At most half a circle in one span, as DXF and SVG readers like it.
  return Math.abs(sweep) <= Math.PI ? Math.tan(sweep / 4) : null;
}
/** The end of the longest run from i that is one line or arc. */
function reach(p: Vec[], i: number, last: number): [end: number, bulge: number] {
  let good = i + 1,
    bulge = 0,
    size = 4;
  // Grow in doubling steps, then narrow down.
  while (i + size <= last) {
    const b = fit(p, i, i + size);
    if (b === null) break;
    good = i + size;
    bulge = b;
    size *= 2;
  }
  let lo = good,
    hi = Math.min(last, i + size);
  if (hi === last && hi > lo) {
    const b = fit(p, i, hi);
    if (b !== null) return [hi, b];
  }
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1,
      b = fit(p, i, mid);
    if (b === null) hi = mid;
    else {
      lo = mid;
      bulge = b;
    }
  }
  return [lo, bulge];
}
/** A closed polygon as lines and arcs. */
export function refit(polygon: Vec[]): Contour {
  if (polygon.length < 3) return { points: polygon, bulges: polygon.map(() => 0) };
  // Start at the end of a run, so no arc is cut in two by where the polygon happens to begin.
  const [first] = reach([...polygon, polygon[0]], 0, polygon.length),
    p = [...polygon.slice(first % polygon.length), ...polygon.slice(0, first % polygon.length)];
  p.push(p[0]);
  const points: Vec[] = [],
    bulges: number[] = [];
  for (let i = 0; i < p.length - 1; ) {
    const [end, bulge] = reach(p, i, p.length - 1);
    points.push(p[i]);
    bulges.push(bulge);
    i = end;
  }
  return { points, bulges };
}

const contours = (cs: CrossSection): Contour[] => cs.toPolygons().map(polygon => refit(polygon as Vec[]));
const segments = (radius: number) => Math.max(16, Math.ceil((2 * Math.PI) / step(radius)));

/** One footprint from its two long edges (open paths running the same way). */
export function footprint(a: { points: Vec[]; bulges: number[] }, b: { points: Vec[]; bulges: number[] }): Vec[] {
  return [...flatten(a.points, a.bulges), ...flatten(b.points, b.bulges).reverse()];
}
/** What the merged outline and its cut line look like for these polygons. */
export interface Outline {
  outline: Contour[];
  cut: Contour[];
  /** Openings the cutter does not fit in, so they have no cut line. */
  narrow: number;
}
/**
 * Merges polygons into one outline and puts the centre of a cutter around it, on the waste side: outside the
 * board, inside its openings. Gaps up to CLOSE_GAP between joined pieces are closed. With `holes`, a polygon
 * inside another one is an opening (a table's contours).
 */
export function outline(polygons: Vec[][], cutterMm: number, holes = false): Outline {
  if (!ready())
    throw Error('Merged outlines and cut lines need the geometry library, which has not loaded. Restart Circuit.');
  const separate = F.Overlaps.section(polygons, holes ? 'EvenOdd' : 'NonZero'),
    grown = separate.offset(CLOSE_GAP / 2, 'Miter', 4),
    merged = grown.offset(-CLOSE_GAP / 2, 'Miter', 4),
    result: Outline = { outline: contours(merged), cut: [], narrow: 0 };
  if (cutterMm) {
    const cut = merged.offset(cutterMm / 2, 'Round', 2, segments(cutterMm / 2)),
      openings = (list: Contour[]) => list.filter(c => signedArea(c.points) < 0).length;
    result.cut = contours(cut);
    result.narrow = Math.max(0, openings(result.outline) - openings(result.cut));
    cut.delete();
  }
  for (const cs of [separate, grown, merged]) cs.delete();
  return result;
}
function signedArea(points: Vec[]) {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area;
}
/**
 * Where the centre of a cutter runs to clear a groove, as distances from the middle of the groove: one pass when
 * the cutter is as wide as the groove, otherwise both sides and enough passes between them. Null when the cutter
 * does not fit.
 */
export function passes(widthMm: number, cutterMm: number): number[] | null {
  const spare = widthMm - cutterMm;
  if (spare < -0.01) return null;
  if (spare < 0.01) return [0];
  const n = Math.ceil(spare / (cutterMm * 0.8));
  return Array.from({ length: n + 1 }, (_, i) => -spare / 2 + (spare * i) / n);
}
/** The path of a cutter round the outside of a rectangle that starts at 0, 0. */
export function aroundRectangle(lengthMm: number, widthMm: number, cutterMm: number): Contour {
  const r = cutterMm / 2,
    quarter = Math.tan(Math.PI / 8);
  return {
    points: [
      [0, -r],
      [lengthMm, -r],
      [lengthMm + r, 0],
      [lengthMm + r, widthMm],
      [lengthMm, widthMm + r],
      [0, widthMm + r],
      [-r, widthMm],
      [-r, 0],
    ],
    bulges: [0, quarter, 0, quarter, 0, quarter, 0, quarter],
  };
}
