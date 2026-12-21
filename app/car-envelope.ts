// The road a car body takes up as it drives each lane: the true swept area, with the Manifold geometry library.
// The car is centred on the slot and points along it. It is followed in small steps; the area between two steps
// is covered too, so nothing is missed however long the track is.
//
// Used when the library is loaded (overlaps.ts); design-tools.ts has a sampled check for when it is not.
import type { CrossSection } from 'manifold-3d';
import * as F from './core.ts';
import type { SpaceGuide } from './table-shape.ts';
import type { DesignIssue, LaneSample } from './design-tools.ts';

/** The car's body, with room for sliding at both sides. */
export interface CarBody {
  lengthMm: number;
  widthMm: number;
  driftMm: number;
}
type Sampler = (items: SF.PlacedPiece[], defs: SF.Definitions, step?: number) => LaneSample[];
/** One lane of one piece: the area a car takes up on it. */
interface Swept {
  piece: SF.PlacedPiece;
  lane: number;
  group: number;
  cs: CrossSection;
  box: number[];
}
/** Two cars in each other's way: the pieces, the area they share and how far the bodies overlap. */
interface Clash {
  pieceIds: string[];
  point: number[];
  overlapMm: number;
  polygons: number[][][];
}
interface Review {
  key: string;
  /** Per lane, the outline of the area cars take up. */
  lanes: number[][][][];
  clashes: Clash[];
  outside: { pieceId: string; point: number[]; overMm: number }[];
}
/** Steps along the slot, in mm: the drawn edge is within 0.1 mm of the true one. */
const STEP = 5;
/** Bodies may share this much, in mm, before it counts. */
const TOUCH = 0.5;

/** The convex outline round some points. */
function hull(points: number[][]): number[][] {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    half = (list: number[][]) => {
      const out: number[][] = [];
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
function corners(q: { x: number; y: number; heading: number }, body: CarBody) {
  const c = Math.cos(F.rad(q.heading)),
    s = Math.sin(F.rad(q.heading)),
    l = body.lengthMm / 2,
    w = body.widthMm / 2 + body.driftMm;
  return [
    [-l, -w],
    [l, -w],
    [l, w],
    [-l, w],
  ].map(([x, y]) => [q.x + x * c - y * s, q.y + x * s + y * c]);
}
/** The body's area from each step to the next. */
const strides = (lane: LaneSample, body: CarBody) =>
  lane.points.slice(1).map((q, i) => ({
    polygon: hull([...corners(lane.points[i], body), ...corners(q, body)]),
    from: Math.min(lane.points[i].heightMm, q.heightMm),
    to: Math.max(lane.points[i].heightMm, q.heightMm),
  }));

/** Which lanes of the pieces run on into each other: one number per continuous lane. */
function laneGroups(items: SF.PlacedPiece[], defs: SF.Definitions) {
  const parent = new Map<string, string>(),
    find = (k: string): string => {
      let at = k;
      while ((parent.get(at) ?? at) !== at) at = parent.get(at)!;
      return at;
    },
    net = F.connections(items, defs);
  for (const a of net.all) {
    const b = net.links.get(a.pieceId + ':' + a.index);
    if (!b) continue;
    a.lanes.forEach((p, i) => {
      const j = b.lanes.findIndex(q => F.dist(p, q) < 0.2);
      if (j >= 0) parent.set(find(a.pieceId + ':' + i), find(b.pieceId + ':' + j));
    });
  }
  const numbers = new Map<string, number>();
  return (pieceId: string, lane: number) => {
    const root = find(pieceId + ':' + lane);
    if (!numbers.has(root)) numbers.set(root, numbers.size);
    return numbers.get(root)!;
  };
}
/** How far two shapes overlap: the room both would have to give, together, to come apart. */
function depth(a: CrossSection, b: CrossSection, most: number) {
  let lo = 0,
    hi = most;
  while (hi - lo > 0.25) {
    const mid = (lo + hi) / 2,
      x = a.offset(-mid / 2, 'Miter'),
      y = b.offset(-mid / 2, 'Miter'),
      both = x.intersect(y);
    if (both.isEmpty()) hi = mid;
    else lo = mid;
    for (const cs of [x, y, both]) cs.delete();
  }
  return hi;
}

let last: Review | null = null;
/** The swept areas of each kind of piece, kept while you drag; they belong to one loaded library. */
const kept = new Map<string, { lane: number; cs: CrossSection }[]>();
let keptFor: unknown = null;
const MAX_KEPT = 200;
function areas(d: SF.PieceDefinition, defs: SF.Definitions, body: CarBody, sample: Sampler) {
  if (keptFor !== F.Overlaps.engine()) {
    kept.clear();
    keptFor = F.Overlaps.engine();
  }
  const key = JSON.stringify([d.parameters, body]);
  let list = kept.get(key);
  if (!list) {
    list = sample([{ ...F.pose(d), id: 'x', x: 0, y: 0, angle: 0, flip: false }], defs, STEP).map(lane => ({
      lane: lane.lane,
      cs: F.Overlaps.section(strides(lane, body).map(s => s.polygon)),
    }));
    if (kept.size >= MAX_KEPT) {
      for (const old of kept.values()) for (const s of old) s.cs.delete();
      kept.clear();
    }
    kept.set(key, list);
  }
  return list;
}
/** Follows a car round every lane, or null while the library is not loaded. */
function review(
  items: SF.PlacedPiece[],
  defs: SF.Definitions,
  table: SpaceGuide | null,
  body: CarBody,
  sample: Sampler
): Review | null {
  const m = F.Overlaps.engine();
  if (!m) return null;
  const used = [...new Set(items.map(p => p.definitionId))],
    key = JSON.stringify([
      items.map(p => [p.id, p.definitionId, p.x, p.y, p.angle, p.flip, p.elevation]),
      used.map(id => defs[id].parameters),
      table?.kind === 'table' ? table : null,
      body,
    ]);
  if (last?.key === key) return last;
  const all: Swept[] = [],
    group = laneGroups(items, defs),
    out: Review = { key, lanes: [], clashes: [], outside: [] };
  // Each kind of piece is worked out once, then put where its copies are.
  for (const p of items) {
    const [o, x, y] = [
      [0, 0],
      [1, 0],
      [0, 1],
    ].map(v => F.point(v, p));
    for (const { lane, cs: shape } of areas(defs[p.definitionId], defs, body, sample)) {
      const cs = shape.transform([x[0] - o[0], x[1] - o[1], 0, y[0] - o[0], y[1] - o[1], 0, o[0], o[1], 1]),
        b = cs.bounds();
      all.push({ piece: p, lane, group: group(p.id, lane), cs, box: [b.min[0], b.min[1], b.max[0], b.max[1]] });
    }
  }
  // Heights matter only on a track that has them.
  const raised = F.Elevation.active(items, defs),
    settings = (p: SF.PlacedPiece) => {
      const d = defs[p.definitionId].parameters;
      return F.Elevation.settings(d.freeform?.elevation || p.elevation, d.routed?.boardThicknessMm || 10);
    },
    walked = new Map<string, ReturnType<typeof strides>>(),
    walk = (s: Swept) => {
      const k = s.piece.id;
      if (!walked.has(k + ':' + s.lane))
        for (const lane of sample([s.piece], defs, STEP)) walked.set(k + ':' + lane.lane, strides(lane, body));
      return walked.get(k + ':' + s.lane)!;
    };
  /** Whether two cars meet at a height where one does not fit under the other. */
  function meet(a: Swept, b: Swept) {
    const sa = settings(a.piece),
      sb = settings(b.piece),
      need = Math.max(sa.clearanceMm, sb.clearanceMm);
    return walk(a).some(u =>
      walk(b).some(v => {
        const gap =
          u.from >= v.to ? u.from - v.to - sa.thicknessMm : v.from >= u.to ? v.from - u.to - sb.thicknessMm : -1;
        return gap < need && convexOverlap(u.polygon, v.polygon);
      })
    );
  }
  all.sort((a, b) => a.box[0] - b.box[0]);
  const worst = new Map<string, Clash>(),
    width = body.widthMm + 2 * body.driftMm;
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length && all[j].box[0] < all[i].box[2]; j++) {
      const a = all[i],
        b = all[j];
      if (a.group === b.group || a.box[1] >= b.box[3] || b.box[1] >= a.box[3]) continue;
      const both = a.cs.intersect(b.cs);
      if (both.area() > 1 && (!raised || meet(a, b))) {
        const overlapMm = depth(a.cs, b.cs, width),
          ids = [...new Set([a.piece.id, b.piece.id])],
          k = ids.slice().sort().join(':');
        if (overlapMm > TOUCH && !(worst.get(k)?.overlapMm! >= overlapMm)) {
          const r = both.bounds();
          worst.set(k, {
            pieceIds: ids,
            point: [(r.min[0] + r.max[0]) / 2, (r.min[1] + r.max[1]) / 2],
            overlapMm,
            polygons: both.toPolygons(),
          });
        }
      }
      both.delete();
    }
  // A car reaches past the end of its piece: where the piece itself already has the problem, its neighbours
  // are not listed again.
  out.clashes = [...worst.values()].filter(c => c.pieceIds.length < 2 || !c.pieceIds.some(id => worst.has(id)));
  if (table?.kind === 'table') {
    const board = F.Overlaps.section(F.Routed.Table.contours(table), 'EvenOdd'),
      over = new Map<string, Review['outside'][number]>();
    for (const s of all) {
      const rest = s.cs.subtract(board);
      if (rest.area() > 1)
        for (const p of rest.toPolygons().flat()) {
          const overMm = -F.Routed.Table.clearance(table, p);
          if (overMm > TOUCH && !(over.get(s.piece.id)?.overMm! >= overMm))
            over.set(s.piece.id, { pieceId: s.piece.id, point: p, overMm });
        }
      rest.delete();
    }
    board.delete();
    out.outside = [...over.values()];
  }
  const lanes = new Map<number, CrossSection[]>();
  for (const s of all) lanes.set(s.group, [...(lanes.get(s.group) || []), s.cs]);
  for (const parts of lanes.values()) {
    const whole = m.CrossSection.union(parts),
      drawn = whole.simplify(0.05);
    out.lanes.push(drawn.toPolygons());
    for (const cs of [whole, drawn]) cs.delete();
  }
  for (const s of all) s.cs.delete();
  last = out;
  return out;
}
function convexOverlap(a: number[][], b: number[][]) {
  for (const polygon of [a, b])
    for (let i = 0; i < polygon.length; i++) {
      const p = polygon[i],
        q = polygon[(i + 1) % polygon.length],
        n = [p[1] - q[1], q[0] - p[0]],
        pa = a.map(v => v[0] * n[0] + v[1] * n[1]),
        pb = b.map(v => v[0] * n[0] + v[1] * n[1]);
      if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false;
    }
  return true;
}
const mm = (v: number) => Math.max(1, Math.round(v)) + ' mm';

/** Where cars hit each other or stick out over the table, or null while the library is not loaded. */
export function issues(
  items: SF.PlacedPiece[],
  defs: SF.Definitions,
  table: SpaceGuide | null,
  body: CarBody,
  sample: Sampler
): DesignIssue[] | null {
  const r = review(items, defs, table, body, sample);
  if (!r) return null;
  const name = (ids: string[]) =>
      [...new Set(ids.map(id => defs[items.find(p => p.id === id)!.definitionId].name))].join(' and '),
    out: DesignIssue[] = [];
  // The same problem on the same kind of piece is one line, which shows all of them.
  function add(code: string, found: { ids: string[]; point: number[]; text: string }[]) {
    const same = new Map<string, typeof found>();
    for (const f of found) {
      const key = name(f.ids) + ': ' + f.text;
      same.set(key, [...(same.get(key) || []), f]);
    }
    for (const [text, list] of same)
      out.push({
        code,
        pieceIds: list.flatMap(f => f.ids),
        ...(list.length === 1 ? { point: list[0].point } : {}),
        message: (list.length > 1 ? list.length + ' × ' : '') + text,
      });
  }
  add(
    'car-table',
    r.outside.map(o => ({
      ids: [o.pieceId],
      point: o.point,
      text: `a car sticks out ${mm(o.overMm)} over the table's edge.`,
    }))
  );
  add(
    'car-lanes',
    r.clashes.map(c => ({
      ids: c.pieceIds,
      point: c.point,
      text: `cars on different lanes overlap by about ${mm(c.overlapMm)}.`,
    }))
  );
  return out;
}
/** The area per lane, with the places where cars meet in red, as SVG; null while the library is not loaded. */
export function draw(items: SF.PlacedPiece[], defs: SF.Definitions, body: CarBody, sample: Sampler): string | null {
  const r = review(items, defs, null, body, sample);
  if (!r) return null;
  const path = (polygons: number[][][]) =>
    polygons.map(p => 'M' + p.map(v => v.map(n => n.toFixed(1)).join(' ')).join('L') + 'Z').join('');
  return (
    r.lanes
      .map(
        polygons =>
          `<path d="${path(polygons)}" fill="#bd81ed" fill-opacity=".1" stroke="#bd81ed" stroke-opacity=".7" stroke-width="1.5"/>`
      )
      .join('') +
    r.clashes
      .map(
        c =>
          `<path d="${path(c.polygons)}" fill="#e5484d" fill-opacity=".45" stroke="#e5484d" stroke-width="1.5" class="car-clash"/>`
      )
      .join('')
  );
}
