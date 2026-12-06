import * as B from './table-boards.ts';
import type { SpaceGuide } from './core.ts';

/** The available-space guide or table these functions measure (core.ts validateSpaceGuide()). */
export type { SpaceGuide };
type Pt = number[];

/**
 * Checks a table shape; undefined means a plain rectangle.

 * @param l table length
 * @param w table width

 */
// any: an untrusted saved table shape, checked here
function shape(raw: any, l: number, w: number): SF.TableShape | undefined {
  if (raw?.type === 'boards') return B.validate(raw, l, w);
  if (raw === undefined) return undefined;
  if (
    !raw ||
    Array.isArray(raw) ||
    Object.keys(raw).some(k => !['type', 'corner', 'cutoutLengthMm', 'cutoutWidthMm'].includes(k)) ||
    raw.type !== 'l' ||
    !['top-left', 'top-right', 'bottom-left', 'bottom-right'].includes(raw.corner)
  )
    throw Error('Choose a supported L-table shape and cut-out corner.');
  if (
    !Number.isFinite(raw.cutoutLengthMm) ||
    raw.cutoutLengthMm < 10 ||
    raw.cutoutLengthMm > l - 10 ||
    !Number.isFinite(raw.cutoutWidthMm) ||
    raw.cutoutWidthMm < 10 ||
    raw.cutoutWidthMm > w - 10
  )
    throw Error('The cut-out and both remaining table legs must be at least 10 mm wide.');
  return { type: 'l', corner: raw.corner, cutoutLengthMm: raw.cutoutLengthMm, cutoutWidthMm: raw.cutoutWidthMm };
}
function polygon(g: SpaceGuide): Pt[] {
  const l = g.lengthMm,
    w = g.widthMm,
    s = shape(g.shape, l, w);
  let points = s
    ? [
        [0, 0],
        [l - s.cutoutLengthMm!, 0],
        [l - s.cutoutLengthMm!, s.cutoutWidthMm!],
        [l, s.cutoutWidthMm!],
        [l, w],
        [0, w],
      ]
    : [
        [0, 0],
        [l, 0],
        [l, w],
        [0, w],
      ];
  if (s) {
    if (s.corner!.endsWith('left')) points = points.map(([x, y]) => [l - x, y]);
    if (s.corner!.startsWith('bottom')) points = points.map(([x, y]) => [x, w - y]);
  }
  return points.map(([x, y]) => [x + g.x, y + g.y]);
}
function contours(g: SpaceGuide): Pt[][] {
  return g.shape?.type === 'boards'
    ? B.contours(g.shape as B.BoardShape).map(poly => poly.map(([x, y]) => [x + g.x, y + g.y]))
    : [polygon(g)];
}
const path = (g: SpaceGuide) =>
  contours(g)
    .map(poly => 'M ' + poly.map(p => p.join(' ')).join(' L ') + ' Z')
    .join(' ');
function contains(g: SpaceGuide, p: Pt, tol = 1e-7) {
  if (g.shape?.type === 'boards') return B.contains(g.shape as B.BoardShape, [p[0] - g.x, p[1] - g.y], tol);
  const x = p[0] - g.x,
    y = p[1] - g.y;
  if (x < -tol || y < -tol || x > g.lengthMm + tol || y > g.widthMm + tol) return false;
  const s = g.shape;
  if (!s) return true;
  const xx = s.corner!.endsWith('right') ? g.lengthMm - x : x,
    yy = s.corner!.startsWith('bottom') ? g.widthMm - y : y;
  return !(xx < s.cutoutLengthMm! - tol && yy < s.cutoutWidthMm! - tol);
}
function distanceSegment(p: Pt, a: Pt, b: Pt) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
function clearance(g: SpaceGuide, p: Pt) {
  const d = Math.min(
    ...contours(g).flatMap(poly => poly.map((a, i) => distanceSegment(p, a, poly[(i + 1) % poly.length])))
  );
  return contains(g, p) ? d : -d;
}
function fits(g: SpaceGuide, points: Pt[], closed = false, margin = 0) {
  if (points.some(p => clearance(g, p) < margin - 0.1)) return false;
  const poly = contours(g).flat();
  for (let i = 1; i < points.length + (closed ? 1 : 0); i++) {
    const a = points[i - 1],
      b = points[i % points.length],
      cuts = [0, 1];
    for (const v of poly)
      for (let axis = 0; axis < 2; axis++) {
        const t = (v[axis] - a[axis]) / (b[axis] - a[axis]);
        if (t > 0 && t < 1) cuts.push(t);
      }
    cuts.sort((a, b) => a - b);
    for (let j = 1; j < cuts.length; j++) {
      const t = (cuts[j - 1] + cuts[j]) / 2,
        p = a.map((v, k) => v + (b[k] - v) * t);
      if (!contains(g, p, 0.1)) return false;
    }
    if (margin) for (const v of poly) if (distanceSegment(v, a, b) < margin - 0.1) return false;
  }
  return true;
}
function resized(g: SpaceGuide, l: number, w: number): SpaceGuide {
  if (g.shape?.type === 'boards') {
    if (g.shape.boards!.some(b => b.locked) && (l !== g.lengthMm || w !== g.widthMm))
      throw Error('Unlock the individual boards before scaling the whole table.');
    const shape = {
      ...g.shape,
      boards: g.shape.boards!.map(b => ({
        ...b,
        x: (b.x * l) / g.lengthMm,
        y: (b.y * w) / g.widthMm,
        lengthMm: (b.lengthMm * l) / g.lengthMm,
        widthMm: (b.widthMm * w) / g.widthMm,
      })),
    };
    B.validate(shape, l, w);
    return { ...g, lengthMm: l, widthMm: w, shape };
  }
  if (g.shape) {
    l = Math.max(20, l);
    w = Math.max(20, w);
  }
  return {
    ...g,
    lengthMm: l,
    widthMm: w,
    ...(g.shape
      ? {
          shape: {
            ...g.shape,
            cutoutLengthMm: Math.max(10, Math.min(l - 10, (g.shape.cutoutLengthMm! * l) / g.lengthMm)),
            cutoutWidthMm: Math.max(10, Math.min(w - 10, (g.shape.cutoutWidthMm! * w) / g.widthMm)),
          },
        }
      : {}),
  };
}
const description = (g: SpaceGuide) =>
  g.shape?.type === 'boards'
    ? g.shape.boards!.length + ' boards · ' + g.lengthMm + ' × ' + g.widthMm + ' mm'
    : g.shape
      ? 'L-shaped table · ' +
        g.lengthMm +
        ' × ' +
        g.widthMm +
        ' mm; ' +
        g.shape.corner +
        ' cut-out ' +
        g.shape.cutoutLengthMm +
        ' × ' +
        g.shape.cutoutWidthMm +
        ' mm'
      : g.lengthMm + ' × ' + g.widthMm + ' mm';
const boardPath = (g: SpaceGuide) =>
  g.shape?.type === 'boards'
    ? g.shape
        .boards!.map(
          (b: B.Board) =>
            'M ' +
            B.rectangle({ ...b, x: b.x + g.x, y: b.y + g.y })
              .map(p => p.join(' '))
              .join(' L ') +
            ' Z'
        )
        .join(' ')
    : '';
export { B as Boards, shape, polygon, contours, path, boardPath, contains, clearance, fits, resized, description };
