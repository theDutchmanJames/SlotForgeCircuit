// The track in your space: which pieces stick out and how far, the smallest room the track needs at any angle,
// how much of the space it covers, and where it fits. The space is the builder's guide or table (table-shape.ts):
// a rectangle, an L or a set of boards.
//
// Finding a place works on positions instead of shapes. For a given turn, every part of the track rules out the
// positions where it would touch something outside the space; what is left over are all the positions that fit.
import * as F from './core.ts';
import type { SpaceGuide } from './table-shape.ts';

type Pt = number[];
/** How the track moves as a whole: turned round the drawing's origin, then shifted. */
export interface Move {
  x: number;
  y: number;
  angle: number;
}
export interface Room {
  lengthMm: number;
  widthMm: number;
  /** Turn the track this far to fit a room of this size. */
  angle: number;
}
/** Pieces of a run of points that is this long, in mm, count as one convex part. */
const PART = 60;
/** The search gives up after this long, in ms. */
const PATIENCE = 4000;

/** The convex outline round some points. */
export function hull(points: Pt[]): Pt[] {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const half = (list: Pt[]) => {
    const out: Pt[] = [];
    for (const q of list) {
      while (out.length > 1) {
        const a = out[out.length - 2],
          b = out[out.length - 1];
        if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half(p.reverse())];
}
const turned = (points: Pt[], angle: number): Pt[] => {
  const c = Math.cos(F.rad(angle)),
    s = Math.sin(F.rad(angle));
  return points.map(([x, y]) => [x * c - y * s, x * s + y * c]);
};
function box(points: Pt[]) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const [x, y] of points) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
const outlineOf = (p: SF.PlacedPiece, defs: SF.Definitions): Pt[] =>
  F.outline(defs[p.definitionId]).map(v => F.point(v, p));
/** A piece as convex parts: a bend is cut across its length. */
function parts(p: SF.PlacedPiece, defs: SF.Definitions): Pt[][] {
  const d = defs[p.definitionId],
    points = outlineOf(p, defs),
    n = points.length / 2;
  // Bends list one edge and then the other one back, so point i lies across from the last but i.
  if (points.length <= 4 || !Number.isInteger(n) || d.parameters.planning) return [hull(points)];
  const out: Pt[][] = [];
  for (let i = 0; i < n - 1; ) {
    let j = i + 1;
    while (j < n - 1 && F.dist(points[i], points[j + 1]) < PART) j++;
    const last = points.length - 1;
    out.push(hull([...points.slice(i, j + 1), ...points.slice(last - j, last - i + 1)]));
    i = j;
  }
  return out;
}

/** The smallest rectangle the track fits in, at any angle; null for an empty track. */
export function smallestRoom(items: SF.PlacedPiece[], defs: SF.Definitions): Room | null {
  const edge = hull(items.flatMap(p => outlineOf(p, defs)));
  if (edge.length < 3) return null;
  let best: Room | null = null;
  // The smallest rectangle always lies along one side of the convex outline.
  edge.forEach((a, i) => {
    const b = edge[(i + 1) % edge.length],
      angle = -F.deg(Math.atan2(b[1] - a[1], b[0] - a[0])),
      r = box(turned(edge, angle)),
      flat = r.w >= r.h,
      room = {
        lengthMm: Math.max(r.w, r.h),
        widthMm: Math.min(r.w, r.h),
        // The nearest turn: a rectangle looks the same after half a turn.
        angle: ((((angle + (flat ? 0 : 90) + 90) % 180) + 180) % 180) - 90,
      };
    const area = room.lengthMm * room.widthMm,
      least = best ? best.lengthMm * best.widthMm : Infinity;
    if (area < least - 1 || (area < least + 1 && Math.abs(room.angle) < Math.abs(best!.angle) - 0.01)) best = room;
  });
  return best;
}

/** The surface the track covers and what is left of the space, in mm²; null while the library is not loaded. */
export function areas(items: SF.PlacedPiece[], defs: SF.Definitions, space: SpaceGuide | null) {
  if (!F.Overlaps.ready() || !items.length) return null;
  const track = F.Overlaps.section(items.map(p => outlineOf(p, defs))),
    out = { trackMm2: track.area(), freeMm2: null as number | null };
  if (space) {
    const room = F.Overlaps.section(F.Routed.Table.contours(space), 'EvenOdd'),
      rest = room.subtract(track);
    out.freeMm2 = rest.area();
    room.delete();
    rest.delete();
  }
  track.delete();
  return out;
}

/** The pieces that reach past the edge of the space, the worst first; null while the library is not loaded. */
export function sticksOut(items: SF.PlacedPiece[], defs: SF.Definitions, space: SpaceGuide) {
  if (!F.Overlaps.ready()) return null;
  const room = F.Overlaps.section(F.Routed.Table.contours(space), 'EvenOdd'),
    out: { pieceId: string; overMm: number; point: Pt }[] = [];
  for (const p of items) {
    const polygon = outlineOf(p, defs),
      b = box(polygon);
    // Well inside a plain rectangle: no need to look closer.
    if (
      !space.shape &&
      b.x >= space.x &&
      b.y >= space.y &&
      b.x + b.w <= space.x + space.lengthMm &&
      b.y + b.h <= space.y + space.widthMm
    )
      continue;
    const piece = F.Overlaps.section([polygon]),
      rest = piece.subtract(room);
    let worst = { pieceId: p.id, overMm: 0, point: [0, 0] as Pt };
    for (const v of rest.toPolygons().flat()) {
      const overMm = -F.Routed.Table.clearance(space, v);
      if (overMm > worst.overMm) worst = { pieceId: p.id, overMm, point: v };
    }
    piece.delete();
    rest.delete();
    if (worst.overMm > 0.5) out.push(worst);
  }
  room.delete();
  return out.sort((a, b) => b.overMm - a.overMm);
}

/** What lies inside the space's bounding box but outside the space itself, as rectangles. */
function missing(space: SpaceGuide): Pt[][] {
  const corners = F.Routed.Table.contours(space).flat(),
    xs = [...new Set(corners.map(p => p[0]))].sort((a, b) => a - b),
    ys = [...new Set(corners.map(p => p[1]))].sort((a, b) => a - b),
    out: Pt[][] = [];
  for (let j = 1; j < ys.length; j++) {
    let from: number | null = null;
    for (let i = 1; i <= xs.length; i++) {
      const gone = i < xs.length && !F.Routed.Table.contains(space, [(xs[i - 1] + xs[i]) / 2, (ys[j - 1] + ys[j]) / 2]);
      if (gone && from === null) from = xs[i - 1];
      if (!gone && from !== null) {
        out.push([
          [from, ys[j - 1]],
          [xs[i - 1], ys[j - 1]],
          [xs[i - 1], ys[j]],
          [from, ys[j]],
        ]);
        from = null;
      }
    }
  }
  return out;
}

export interface Fit extends Move {
  /** The room left all round, in mm, at this place. */
  spareMm: number;
}
/**
 * A place for the whole track inside the space: the one with the most room round it. Straight turns come first;
 * other angles are used only when none of those fits. Null when it does not fit, or (for an L or boards) while
 * the library is not loaded.
 */
export function findPlace(items: SF.PlacedPiece[], defs: SF.Definitions, space: SpaceGuide): Fit | null {
  if (!items.length) return null;
  const edge = hull(items.flatMap(p => outlineOf(p, defs))),
    frame = box(F.Routed.Table.contours(space).flat()),
    gone = missing(space),
    convex = gone.length ? items.flatMap(p => parts(p, defs)) : [],
    started = performance.now();
  if (gone.length && !F.Overlaps.ready()) return null;
  function at(angle: number): Fit | null {
    const b = box(turned(edge, angle)),
      spareX = frame.w - b.w,
      spareY = frame.h - b.h;
    if (spareX < -0.01 || spareY < -0.01) return null;
    const middle = { x: frame.x - b.x + spareX / 2, y: frame.y - b.y + spareY / 2, angle };
    if (!gone.length) return { ...middle, spareMm: Math.max(0, Math.min(spareX, spareY) / 2) };
    // The positions that keep the track inside the bounding box…
    const x = frame.x - b.x,
      y = frame.y - b.y,
      w = Math.max(spareX, 0.02),
      h = Math.max(spareY, 0.02),
      inside = F.Overlaps.section([
        [
          [x, y],
          [x + w, y],
          [x + w, y + h],
          [x, y + h],
        ],
      ]);
    // …less those where a part of it would lie on something that is not there.
    const blocked: Pt[][] = [];
    for (const part of convex) {
      const q = turned(part, angle),
        r = box(q);
      for (const o of gone) {
        const [x0, y0] = [o[0][0] - r.x - r.w, o[0][1] - r.y - r.h],
          [x1, y1] = [o[2][0] - r.x, o[2][1] - r.y];
        if (x1 <= x || x0 >= x + w || y1 <= y || y0 >= y + h) continue;
        blocked.push(hull(o.flatMap(a => q.map(v => [a[0] - v[0], a[1] - v[1]]))));
      }
    }
    let free = inside;
    if (blocked.length) {
      const no = F.Overlaps.section(blocked);
      free = inside.subtract(no);
      no.delete();
      inside.delete();
    }
    let place: Fit | null = null;
    if (free.area() > 1e-4) {
      // Shrink what is left until only its middle remains.
      let lo = 0,
        hi = Math.max(w, h),
        spot = free.toPolygons()[0][0] as Pt;
      while (hi - lo > 0.5) {
        const mid = (lo + hi) / 2,
          smaller = free.offset(-mid, 'Miter');
        if (smaller.area() > 1e-6) {
          lo = mid;
          spot = smaller.toPolygons()[0][0] as Pt;
        } else hi = mid;
        smaller.delete();
      }
      place = { x: spot[0], y: spot[1], angle, spareMm: lo };
    }
    free.delete();
    return place;
  }
  const best = (angles: number[]) => {
    let out: Fit | null = null;
    for (const angle of angles) {
      if (performance.now() - started > PATIENCE) break;
      const fit = at(angle);
      if (fit && (!out || fit.spareMm > out.spareMm + 0.5)) out = fit;
    }
    return out;
  };
  const every = (step: number) => Array.from({ length: 360 / step }, (_, i) => i * step).filter(a => a % 90);
  return best([0, 90, 180, 270]) || best(every(5)) || best(every(1).filter(a => a % 5)) || best(every(0.25));
}
/** The track and its measurements moved as one. */
export function moved(items: SF.PlacedPiece[], move: Move) {
  const to = { ...move, flip: false };
  return {
    items: F.repositionGroup(items, { x: 0, y: 0, angle: 0, flip: false } as SF.Pose, to as SF.Pose),
    point: (v: Pt) => F.point(v, to as SF.Pose),
  };
}
