// Shaped track: roads that bend more than once, slots that cross or narrow along a piece, pit lane
// branches, crossings, and trackside items without slots. Millimetres; +x right, +y down, positive
// angles turn right (clockwise on screen), as in geometry.ts.
//
// A road is a centre line made of parts, [lengthMm] for a straight or [radiusMm, angleDeg] for a bend
// (radius of the centre line; a negative angle turns left). Slots sit at offsets from the road's left
// edge. laneRoutes moves them along the road: per lane, [fraction along, offset] knots, eased between.

/** A road of a shaped piece: where it starts, its centre line, and its slots. */
export interface ShapedRoad {
  x: number;
  y: number;
  /** Degrees; the direction the road runs from its start. */
  angleDeg: number;
  widthMm: number;
  parts: number[][];
  laneOffsetsMm: number[];
  laneRoutes?: number[][][];
  /**
   * Lane changers on this road: [from lane, to lane, start fraction, end fraction]. An optional fifth number, 0.05
   * to 0.5, makes the slot cross at a steady angle, easing in and out over that share of the change at each end.
   */
  changes?: number[][];
}
/** A road as saved: its slots as offsets, or as a count and spacing (geometry.ts resolve() turns these into offsets). */
export type ShapedRoadInput = Omit<ShapedRoad, 'laneOffsetsMm'> & {
  laneOffsetsMm?: number[];
  laneCount?: number;
  laneSpacingMm?: number;
  slotless?: true;
};
/** A single-lane branch off a road lane to an end of its own (a pit lane). */
export interface ShapedSpur {
  road: number;
  lane: number;
  /** Where along the road the branch leaves (or joins) the lane, 0 to 1. */
  at: number;
  /** The branch's own end: [x, y, outward angle in degrees]. */
  end: number[];
  widthMm: number;
}
const n = (v: number) => Number(v.toFixed(6));
const rad = (d: number) => (d * Math.PI) / 180,
  deg = (r: number) => (r * 180) / Math.PI;
/** Eases from 0 to 1 with no jump in slope or curvature at either end. */
function ease(u: number): number[] {
  const v = Math.max(0, Math.min(1, u));
  return [v ** 3 * (10 - 15 * v + 6 * v * v), 30 * v * v * (1 - v) ** 2, 60 * v * (1 - v) * (1 - 2 * v)];
}
/** Like ease, but steady in the middle: it speeds up and slows down over the share r at each end. */
function steadyEase(u: number, r: number): number[] {
  const v = Math.max(0, Math.min(1, u)),
    top = 1 / (1 - r);
  if (v > 0.5) {
    const [e, e1, e2] = steadyEase(1 - v, r);
    return [1 - e, e1, -e2];
  }
  if (v >= r) return [top * (v - r / 2), top, 0];
  const w = v / r;
  return [top * r * (w ** 3 - w ** 4 / 2), top * w * w * (3 - 2 * w), (top * 6 * w * (1 - w)) / r];
}
/** The total length of a centre line. */
function lengthOf(parts: number[][]): number {
  return parts.reduce((s, q) => s + (q.length === 1 ? q[0] : Math.abs(q[0] * rad(q[1]))), 0);
}
/** The centre line at distance s: position, heading (radians) and curvature (1/mm, right turns positive). */
function centre(road: ShapedRoad, s: number): { x: number; y: number; h: number; k: number } {
  let x = road.x,
    y = road.y,
    h = rad(road.angleDeg),
    left = s;
  for (let i = 0; i < road.parts.length; i++) {
    const q = road.parts[i],
      straight = q.length === 1,
      len = straight ? q[0] : Math.abs(q[0] * rad(q[1])),
      take = i === road.parts.length - 1 ? left : Math.min(left, len),
      k = straight ? 0 : Math.sign(q[1]) / q[0];
    if (straight || !k) {
      x += Math.cos(h) * take;
      y += Math.sin(h) * take;
    } else {
      // Round the centre of the bend, which lies on the inside of the turn.
      const r = 1 / k,
        cx = x - Math.sin(h) * r,
        cy = y + Math.cos(h) * r,
        h2 = h + take * k;
      x = cx + Math.sin(h2) * r;
      y = cy - Math.cos(h2) * r;
      h = h2;
    }
    left -= take;
    if (left <= 1e-12) return { x, y, h, k };
  }
  return { x, y, h, k: 0 };
}
/** A lane's offset from the left edge at fraction t, with its first and second derivative per fraction. */
function offsetAt(knots: number[][], t: number): number[] {
  for (let i = 1; i < knots.length; i++)
    if (t <= knots[i][0] || i === knots.length - 1) {
      const [t0, o0] = knots[i - 1],
        [t1, o1, steady] = knots[i],
        span = t1 - t0,
        [e, e1, e2] = steady ? steadyEase((t - t0) / span, steady) : ease((t - t0) / span);
      return [o0 + (o1 - o0) * e, ((o1 - o0) * e1) / span, ((o1 - o0) * e2) / (span * span)];
    }
  return [knots[0][1], 0, 0];
}
/** A slot along a road: point, heading (degrees) and curvature (1/mm). */
function laneSample(road: ShapedRoad, knots: number[][], total: number, t: number) {
  const c = centre(road, t * total),
    [o, o1, o2] = offsetAt(knots, t),
    d = o - road.widthMm / 2,
    d1 = o1 / total,
    d2 = o2 / (total * total),
    a = 1 - c.k * d,
    b = d1,
    tn = -2 * c.k * d1,
    nn = a * c.k + d2,
    k = (a * nn - b * tn) / Math.pow(a * a + b * b, 1.5),
    nx = -Math.sin(c.h),
    ny = Math.cos(c.h);
  return { point: [c.x + nx * d, c.y + ny * d], heading: deg(c.h + Math.atan2(b, a)), curvature: k };
}
function chord(p: number[], a: number[], b: number[]) {
  const x = b[0] - a[0],
    y = b[1] - a[1],
    u = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1)));
  return Math.hypot(p[0] - a[0] - u * x, p[1] - a[1] - u * y);
}
/** A lane sampled to within 0.02 mm, as a polyline segment like the other sampled lanes. */
function sampleLane(road: ShapedRoad, knots: number[][]): SF.PolylineSegment {
  const total = lengthOf(road.parts),
    memo = new Map<number, ReturnType<typeof laneSample>>(),
    at = (t: number) => {
      let q = memo.get(t);
      if (!q) memo.set(t, (q = laneSample(road, knots, total, t)));
      return q;
    },
    ts = [0];
  // Knots and the joins between parts are always sampled, so no change is stepped over.
  const breaks = new Set<number>([0, 1, ...knots.map(k => k[0])]);
  let s = 0;
  for (const q of road.parts) {
    s += q.length === 1 ? q[0] : Math.abs(q[0] * rad(q[1]));
    breaks.add(Math.min(1, s / total));
  }
  const stops = [...breaks].sort((a, b) => a - b);
  function split(a: number, b: number, depth: number) {
    const pa = at(a).point,
      pb = at(b).point,
      ha = at(a).heading,
      hb = at(b).heading;
    let refine = Math.abs(((hb - ha + 540) % 360) - 180) > 2;
    for (const t of [(3 * a + b) / 4, (a + b) / 2, (a + 3 * b) / 4])
      if (chord(at(t).point, pa, pb) > 0.02) refine = true;
    if (refine && depth < 16 && ts.length < 4096) {
      split(a, (a + b) / 2, depth + 1);
      split((a + b) / 2, b, depth + 1);
    } else ts.push(b);
  }
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1],
      b = stops[i];
    if (b - a < 1e-9) continue;
    const pieces = Math.max(1, Math.ceil((b - a) * 16));
    for (let j = 0; j < pieces; j++) split(a + ((b - a) * j) / pieces, a + ((b - a) * (j + 1)) / pieces, 0);
  }
  const samples = ts.map(at),
    points = samples.map(q => q.point.map(n)),
    distancesMm = [0];
  for (let i = 1; i < points.length; i++)
    distancesMm.push(distancesMm[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  return {
    type: 'polyline',
    samplingTargetMm: 0.02,
    points,
    distancesMm,
    headingsDeg: samples.map(q => q.heading),
    curvaturesPerMm: samples.map(q => q.curvature),
    referenceFractions: ts.slice(),
    lengthMm: distancesMm.at(-1)!,
  };
}
/** The two edges of a road, sampled every few millimetres (left edge first, in driving order). */
function edges(road: ShapedRoad): { left: number[][]; right: number[][] } {
  const total = lengthOf(road.parts),
    steps = Math.max(2, Math.ceil(total / 8)),
    left: number[][] = [],
    right: number[][] = [];
  for (let i = 0; i <= steps; i++) {
    const c = centre(road, Math.min(total, (total * i) / steps)),
      nx = -Math.sin(c.h),
      ny = Math.cos(c.h),
      w = road.widthMm / 2;
    left.push([n(c.x - nx * w), n(c.y - ny * w)]);
    right.push([n(c.x + nx * w), n(c.y + ny * w)]);
  }
  return { left, right };
}
const polyline = (points: number[][]) =>
  points.map((q, i) => (i ? 'L ' : 'M ') + q.map(v => Number(v.toFixed(4))).join(' ')).join(' ');
/** A road's slots as lane paths, with the ends they run between. */
function roadLanes(road: ShapedRoad, r: number, first: number) {
  return road.laneOffsetsMm.map((o, i) => {
    const knots = road.laneRoutes?.[i] || [
        [0, o],
        [1, o],
      ],
      segment = sampleLane(road, knots);
    return {
      id: `lane-${first + i + 1}`,
      start: segment.points[0].slice(),
      end: segment.points.at(-1)!.slice(),
      segments: [segment],
      lengthMm: segment.lengthMm,
      d: polyline(segment.points),
      road: r,
    };
  });
}
/** A curve from a lane to the branch's own end, as a sampled path. */
function spurPath(road: ShapedRoad, spur: ShapedSpur): { points: number[][]; lengthMm: number } {
  const total = lengthOf(road.parts),
    knots = road.laneRoutes?.[spur.lane] || [
      [0, road.laneOffsetsMm[spur.lane]],
      [1, road.laneOffsetsMm[spur.lane]],
    ],
    from = laneSample(road, knots, total, spur.at),
    [ex, ey, out] = spur.end,
    // A branch that joins (its end behind the lane point) runs the other way round.
    joins = Math.cos(rad(from.heading)) * (ex - from.point[0]) + Math.sin(rad(from.heading)) * (ey - from.point[1]) < 0,
    reach = Math.hypot(ex - from.point[0], ey - from.point[1]) / 2.5,
    h = rad(from.heading) + (joins ? Math.PI : 0),
    c1 = [from.point[0] + Math.cos(h) * reach, from.point[1] + Math.sin(h) * reach],
    c2 = [ex - Math.cos(rad(out)) * reach, ey - Math.sin(rad(out)) * reach],
    points: number[][] = [];
  for (let i = 0; i <= 64; i++) {
    const t = i / 64,
      a = (1 - t) ** 3,
      b = 3 * (1 - t) ** 2 * t,
      c = 3 * (1 - t) * t * t,
      d = t ** 3;
    points.push([
      n(a * from.point[0] + b * c1[0] + c * c2[0] + d * ex),
      n(a * from.point[1] + b * c1[1] + c * c2[1] + d * ey),
    ]);
  }
  let lengthMm = 0;
  for (let i = 1; i < points.length; i++)
    lengthMm += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  return { points, lengthMm };
}
/** Roads of a straight or curve piece with moving slots, as shaped roads. */
function asRoad(p: SF.PieceParameters): ShapedRoad {
  if (p.type === 'straight')
    return {
      x: 0,
      y: p.widthMm / 2,
      angleDeg: 0,
      widthMm: p.widthMm,
      parts: [[p.lengthMm!]],
      laneOffsetsMm: p.laneOffsetsMm!,
      laneRoutes: p.laneRoutes,
    };
  // A curve's offsets count from its inner edge, which is the right-hand edge as it turns right.
  const flipKnots = (k: number[][]) => k.map(([t, o]) => [t, p.widthMm - o]);
  return {
    x: 0,
    y: -(p.innerRadiusMm! + p.widthMm / 2),
    angleDeg: 0,
    widthMm: p.widthMm,
    parts: [[p.innerRadiusMm! + p.widthMm / 2, p.angleDeg!]],
    laneOffsetsMm: p.laneOffsetsMm!.map(o => p.widthMm - o),
    laneRoutes: p.laneRoutes?.map(flipKnots),
  };
}
/** Straights and curves whose slots move along the piece: their usual outline, with sampled lanes. */
function movingLanes(p: SF.PieceParameters, base: SF.PieceGeometry): SF.PieceGeometry {
  const lanes = roadLanes(asRoad(p), 0, 0).map(({ road: _road, ...l }) => l);
  // Keep the connector positions of the start exactly where the template puts them.
  const connectors = base.connectors.map(c => ({
    ...c,
    lanes: lanes.map(l => ({ pathId: l.id, position: (c.id === 'a' ? l.start : l.end).slice() })),
  }));
  return { ...base, lanePaths: lanes, connectors };
}
function hullBounds(points: number[][]): number[] {
  const xs = points.map(q => q[0]),
    ys = points.map(q => q[1]),
    x = Math.min(...xs),
    y = Math.min(...ys);
  return [n(x), n(y), n(Math.max(...xs) - x), n(Math.max(...ys) - y)];
}
/** The dashed line between the two slots of a road with lane changers, left out where a changing slot runs over it. */
function centreDashes(road: ShapedRoad): string {
  const total = lengthOf(road.parts),
    middle = (road.laneOffsetsMm[0] + road.laneOffsetsMm[1]) / 2,
    dash = 26,
    pitch = 46,
    count = Math.floor(total / pitch),
    first = (total - count * pitch + pitch - dash) / 2;
  let d = '';
  for (let i = 0; i < count; i++) {
    const points: number[][] = [];
    let clear = true;
    for (let j = 0; j <= 6; j++) {
      const t = (first + i * pitch + (dash * j) / 6) / total;
      points.push(
        laneSample(
          road,
          [
            [0, middle],
            [1, middle],
          ],
          total,
          t
        ).point
      );
      for (const [from, to, t0, t1, steady] of road.changes!) {
        const o0 = road.laneOffsetsMm[from],
          o1 = road.laneOffsetsMm[to],
          u = (t - t0) / (t1 - t0);
        if (Math.abs(o0 + (o1 - o0) * (steady ? steadyEase(u, steady) : ease(u))[0] - middle) < 10) clear = false;
      }
    }
    if (clear) d += (d ? ' ' : '') + polyline(points);
  }
  return d;
}
/** A road piece made of shaped roads, branches and an outline (type 'track'). */
function track(p: SF.PieceParameters): SF.PieceGeometry {
  const roads = p.roads as ShapedRoad[],
    lanePaths: SF.LanePath[] = [],
    connectors: SF.Connector[] = [],
    through: number[][] = [];
  let outline = p.outline?.map((q: number[]) => q.slice()) as number[][];
  roads.forEach((road, r) => {
    const lanes = roadLanes(road, r, lanePaths.length),
      total = lengthOf(road.parts),
      a = centre(road, 0),
      b = centre(road, total);
    lanePaths.push(...lanes);
    through.push([connectors.length, connectors.length + 1]);
    connectors.push(
      {
        id: String.fromCharCode(97 + connectors.length),
        position: [n(a.x), n(a.y)],
        outwardAngleDeg: n(deg(a.h) + 180),
        lanes: lanes.map(l => ({ pathId: l.id, position: l.start.slice() })),
        widthMm: road.widthMm,
      },
      {
        id: String.fromCharCode(98 + connectors.length),
        position: [n(b.x), n(b.y)],
        outwardAngleDeg: n(deg(b.h)),
        lanes: lanes.map(l => ({ pathId: l.id, position: l.end.slice() })),
        widthMm: road.widthMm,
        along: 1,
      }
    );
    if (!outline && roads.length === 1) {
      const e = edges(road);
      outline = [...e.left, ...e.right.reverse()];
    }
  });
  const branches = (p.spurs as ShapedSpur[] | undefined)?.map((spur, i) => {
    const path = spurPath(roads[spur.road], spur),
      end = spur.end;
    connectors.push({
      id: String.fromCharCode(97 + connectors.length),
      position: [n(end[0]), n(end[1])],
      outwardAngleDeg: n(end[2]),
      lanes: [{ pathId: 'branch-' + (i + 1), position: [n(end[0]), n(end[1])] }],
      widthMm: spur.widthMm,
      along: spur.at,
      branch: true,
    });
    return { id: 'branch-' + (i + 1), d: polyline(path.points), lengthMm: path.lengthMm, laneIndex: spur.lane };
  });
  // Branches that end side by side, closer together than their road is wide, are the slots of one road end.
  for (let i = connectors.length - 1; i > 0; i--) {
    const c = connectors[i];
    if (!c.branch) continue;
    const j = connectors.findIndex((o, k) => {
      const dx = c.position[0] - o.position[0],
        dy = c.position[1] - o.position[1],
        h = rad(c.outwardAngleDeg);
      return (
        k < i &&
        !!o.branch &&
        Math.abs(o.outwardAngleDeg - c.outwardAngleDeg) < 0.01 &&
        Math.abs(dx * Math.cos(h) + dy * Math.sin(h)) < 0.05 &&
        Math.hypot(dx, dy) < c.widthMm!
      );
    });
    if (j < 0) continue;
    const o = connectors[j];
    o.position = [n((o.position[0] + c.position[0]) / 2), n((o.position[1] + c.position[1]) / 2)];
    o.lanes = [...o.lanes, ...c.lanes];
    connectors.splice(i, 1);
  }
  const alternates = roads.flatMap((road, r) =>
    (road.changes || []).map(([from, to, t0, t1, steady]) => {
      const o0 = road.laneOffsetsMm[from],
        o1 = road.laneOffsetsMm[to],
        segment = sampleLane(road, [[0, o0], [t0, o0], steady ? [t1, o1, steady] : [t1, o1], [1, o1]]),
        first = roads.slice(0, r).reduce((s, q) => s + q.laneOffsetsMm.length, 0),
        switching = segment.points.filter(
          (_, i) => segment.referenceFractions[i] >= t0 && segment.referenceFractions[i] <= t1
        );
      return {
        id: `change-${first + from + 1}-to-${first + to + 1}`,
        fromLaneIndex: first + from,
        toLaneIndex: first + to,
        start: segment.points[0].slice(),
        end: segment.points.at(-1)!.slice(),
        switchSvgPath: polyline(switching),
        d: polyline(segment.points),
        lengthMm: segment.lengthMm,
        segments: [segment],
      } as unknown as SF.AlternateLanePath;
    })
  );
  // A branch that ends on another road's end inside the piece is a joint within it, not an end.
  for (let i = connectors.length - 1; i >= 0; i--) {
    const c = connectors[i],
      j = connectors.findIndex(
        (o, k) =>
          k !== i &&
          Math.hypot(o.position[0] - c.position[0], o.position[1] - c.position[1]) < 0.15 &&
          Math.abs(((o.outwardAngleDeg - c.outwardAngleDeg + 540) % 360) - 180) > 179.9
      );
    if (j >= 0) (c as SF.Connector & { inside?: boolean }).inside = true;
  }
  const inside = new Set(connectors.flatMap((c, i) => ((c as { inside?: boolean }).inside ? [i] : [])));
  const ends = connectors.filter((_, i) => !inside.has(i)),
    renumber = (i: number) => ends.indexOf(connectors[i]),
    pairs = through.filter(t => t.every(i => !inside.has(i))).map(t => t.map(renumber));
  ends.forEach((c, i) => {
    c.id = String.fromCharCode(97 + i);
    delete (c as { inside?: boolean }).inside;
  });
  connectors.splice(0, connectors.length, ...ends);
  through.splice(0, through.length, ...pairs);
  const centreline = roads.reduce((s, road) => s + lengthOf(road.parts), 0);
  return {
    outlineSvgPath: 'M ' + outline.map(q => q.join(' ')).join(' L ') + ' Z',
    boundsMm: hullBounds(outline),
    sampledOutline: outline,
    lanePaths,
    connectors,
    centrelineLengthMm: n(centreline),
    ...(through.length > 1 ? { through } : {}),
    ...(branches?.length ? { branches } : {}),
    ...(alternates.length ? { alternateLanePaths: alternates, previewRouting: 'straight-through-only' } : {}),
    ...(roads.length === 1 && roads[0].changes?.length && roads[0].laneOffsetsMm.length === 2
      ? { centreDashSvgPath: centreDashes(roads[0]) }
      : {}),
  };
}
/** A trackside item without slots or ends (type 'scenery'): its footprint only. */
function scenery(p: SF.PieceParameters): SF.PieceGeometry {
  const L = p.lengthMm!,
    w = p.widthMm;
  return {
    outlineSvgPath: `M 0 0 H ${L} V ${w} H 0 Z`,
    boundsMm: [0, 0, L, w],
    lanePaths: [],
    connectors: [],
    centrelineLengthMm: 0,
  };
}
/** A border whose width runs out to nothing at one end (taper 'in' grows from start, 'out' shrinks). */
function taperOutline(p: SF.PieceParameters): number[][] {
  const L = p.lengthMm!,
    w = p.widthMm,
    inner = p.side === 'inner',
    // The kerb side stays straight (outer borders: y = 0, inner: y = width); the other side curves to it.
    curve = Array.from({ length: 25 }, (_, i) => {
      const t = i / 24,
        narrow = Math.min(w, p.narrowMm || 0),
        depth = narrow + (w - narrow) * Math.sin((Math.PI / 2) * (p.taper === 'in' ? t : 1 - t));
      return [n(L * t), n(inner ? w - depth : depth)];
    }).reverse();
  return inner ? [[0, w], [L, w], ...curve] : [[0, 0], [L, 0], ...curve];
}
export {
  ease,
  lengthOf,
  centre,
  offsetAt,
  sampleLane,
  edges,
  roadLanes,
  spurPath,
  movingLanes,
  track,
  scenery,
  taperOutline,
  hullBounds,
};
