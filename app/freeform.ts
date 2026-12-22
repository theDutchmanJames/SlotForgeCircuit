import * as R from './routed.ts';
import * as H from './elevation.ts';
import type { Envelope, PolylineSegment, Vec } from './routed-spline.ts';
import type { SpaceGuide } from './table-shape.ts';

/** Lane spacing stretch on the span after an anchor (FreeformNode.squeeze). */
export interface FreeformSqueeze {
  version: number;
  mode?: string;
  spacingMm: number;
  /** Where the stretch sits along the span, 0 to 1. */
  domain: number[];
  envelope?: Envelope;
}
/** One anchor of a FreeForm design, with its handles relative to p. */
export interface FreeformNode {
  id: string;
  p: Vec;
  in: Vec;
  out: Vec;
  mode: string;
  locked: boolean;
  heightMm?: number;
  squeeze?: FreeformSqueeze;
}
/** A problem or warning found in a FreeForm design (geometry(), check()). */
export interface FreeformIssue {
  code: string;
  message: string;
  nodeId?: string;
  point?: Vec;
  paths?: number[];
  gapMm?: number;
  requiredMm?: number;
}
/** The drawn reference slot of a FreeForm design, with the anchor span and parameter of each sample. */
export interface FreeformReference {
  points: SF.Point[];
  distancesMm: number[];
  lengthMm: number;
  mapping: { nodeId: string; t: number }[];
  heightsMm: number[];
}
/** What geometry() derives for a FreeForm design. */
export interface FreeformGeometry extends SF.PieceGeometry {
  valid: boolean;
  closed: boolean;
  issues: FreeformIssue[];
  warnings: FreeformIssue[];
  referenceSvgPath: string;
  reference: FreeformReference | null;
  /** The lanes, also while the design is not valid (lanePaths is empty then). */
  previewLanes: SF.LanePath[];
  sampledOutline: number[][];
  conductors: string[][];
  /** Null for a straight lane. */
  minRadiiMm: (number | null)[];
  conductorLengthMm: number;
  surfaceAreaMm2: number;
  samplingToleranceMm: number;
}
/** The piece parameters of a FreeForm design (parameters()). */
export interface FreeformParameters extends SF.PieceParameters {
  routed: SF.RoutedProfile;
  freeform: FreeformModel;
}
export interface FreeformDefinition extends SF.PieceDefinition {
  parameters: FreeformParameters;
  geometry: FreeformGeometry;
}
/** One straight piece of a sampled path, as crossing() compares them. */
interface CrossingSpan {
  a: Vec;
  b: Vec;
  /** Index of the path, and of the end point in it. */
  p: number;
  i: number;
  n: number;
}

const S = R.Spline,
  TYPE = 'freeform',
  MAX = 240,
  clone = <T>(v: T): T => structuredClone(v),
  dist = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1]),
  add = (a: Vec, b: Vec) => a.map((v, i) => v + b[i]) as SF.Point,
  sub = (a: Vec, b: Vec) => a.map((v, i) => v - b[i]) as SF.Point,
  mul = (a: Vec, n: number) => a.map(v => v * n) as SF.Point,
  lerp = (a: Vec, b: Vec, t: number) => a.map((v, i) => v + (b[i] - v) * t) as SF.Point,
  uid = () =>
    globalThis.crypto?.randomUUID?.() || 'ff-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
const point = (p: unknown) =>
    Array.isArray(p) && p.length === 2 && p.every(v => Number.isFinite(v) && Math.abs(v) <= 50000),
  id = (v: unknown) => typeof v === 'string' && /^[-\w]{1,100}$/.test(v);
// any: untrusted lane-spacing settings from a saved or imported circuit, checked field by field here
function squeeze(raw: any, lanes: number): FreeformSqueeze {
  if (
    !raw ||
    typeof raw !== 'object' ||
    Array.isArray(raw) ||
    ![1, 2, 3].includes(raw.version) ||
    (raw.version === 2 && raw.mode !== 'spread') ||
    (raw.version === 3 && !['squeeze', 'spread'].includes(raw.mode)) ||
    Object.keys(raw).some(
      k =>
        ![
          'version',
          'spacingMm',
          'domain',
          ...(raw.version >= 2 ? ['mode'] : []),
          ...(raw.version === 3 ? ['envelope'] : []),
        ].includes(k)
    ) ||
    lanes < 2 ||
    !Number.isFinite(raw.spacingMm) ||
    raw.spacingMm <= 0 ||
    raw.spacingMm > 300 ||
    !Array.isArray(raw.domain) ||
    raw.domain.length !== 2 ||
    raw.domain.some((v: any) => !Number.isFinite(v) || v < 0 || v > 1) || // any: untrusted saved value, checked here
    raw.domain[1] - raw.domain[0] < 1e-8
  )
    throw Error('Invalid FreeForm lane spacing.');
  return {
    version: raw.version,
    ...(raw.version >= 2 ? { mode: raw.mode } : {}),
    spacingMm: raw.spacingMm,
    domain: raw.domain.slice(),
    ...(raw.version === 3 ? { envelope: S.envelope(raw.envelope) } : {}),
  };
}
function spacingProfile(z: FreeformSqueeze, anchorLane: number) {
  return {
    ...(z.mode === 'spread' ? { version: 3, mode: 'spread' } : { version: 2 }),
    shape: 'apex',
    spacingMm: z.spacingMm,
    anchorLane,
  };
}
// any: untrusted FreeForm circuit from a saved or imported layout, checked field by field here
function validate(raw: any): FreeformModel {
  if (
    !raw ||
    Object.keys(raw).some(
      k =>
        !['version', 'id', 'closed', 'nodes', 'laneCount', 'referenceLane', 'side', 'laneIds', 'elevation'].includes(k)
    ) ||
    raw.version !== 1 ||
    !id(raw.id) ||
    typeof raw.closed !== 'boolean' ||
    !Array.isArray(raw.nodes) ||
    raw.nodes.length > MAX ||
    !Number.isInteger(raw.laneCount) ||
    raw.laneCount < 1 ||
    raw.laneCount > 8 ||
    !Number.isInteger(raw.referenceLane) ||
    raw.referenceLane < 1 ||
    raw.referenceLane > raw.laneCount ||
    ![1, -1].includes(raw.side) ||
    !Array.isArray(raw.laneIds) ||
    raw.laneIds.length !== raw.laneCount ||
    raw.laneIds.some((v: unknown) => !id(v)) ||
    new Set(raw.laneIds).size !== raw.laneIds.length
  )
    throw Error('Invalid FreeForm v1 circuit or lane settings.');
  if (raw.elevation !== undefined) {
    const e = H.settings(raw.elevation);
    if (e.startMm !== 0 || e.endMm !== 0) throw Error('Set FreeForm heights on anchors, not on the whole circuit.');
  }
  const ids = new Set<string>(),
    // any: untrusted saved anchor, checked field by field here
    nodes = raw.nodes.map((n: any) => {
      if (
        !n ||
        Object.keys(n).some(k => !['id', 'p', 'in', 'out', 'mode', 'locked', 'heightMm', 'squeeze'].includes(k)) ||
        !id(n.id) ||
        ids.has(n.id) ||
        !point(n.p) ||
        !point(n.in) ||
        !point(n.out) ||
        !['auto', 'smooth', 'manual'].includes(n.mode) ||
        typeof n.locked !== 'boolean'
      )
        throw Error('Invalid FreeForm anchor or handles.');
      ids.add(n.id);
      return {
        id: n.id,
        p: n.p.slice(),
        in: n.in.slice(),
        out: n.out.slice(),
        mode: n.mode,
        locked: n.locked,
        ...('heightMm' in n ? { heightMm: H.height(n.heightMm) } : {}),
        ...('squeeze' in n ? { squeeze: squeeze(n.squeeze, raw.laneCount) } : {}),
      };
    });
  return {
    version: 1,
    id: raw.id,
    closed: raw.closed,
    laneCount: raw.laneCount,
    referenceLane: raw.referenceLane,
    side: raw.side,
    laneIds: raw.laneIds.slice(),
    nodes,
    ...('elevation' in raw ? { elevation: H.settings(raw.elevation) } : {}),
  };
}
function laneSettings(count: number, reference = 1, side = 1) {
  if (!Number.isInteger(count) || count < 1 || count > 8) throw Error('Choose between 1 and 8 lanes.');
  if (!Number.isInteger(reference) || reference < 1 || reference > count)
    throw Error('Choose a drawn lane within the total lane count.');
  if (![1, -1].includes(side)) throw Error('Choose left or right for lane generation.');
}
/** A FreeForm design: anchors drawn freely on the table (parameters.freeform). */
export interface FreeformModel {
  version: number;
  id: string;
  closed: boolean;
  laneCount: number;
  referenceLane: number;
  side: number;
  laneIds: string[];
  nodes: FreeformNode[];
  elevation?: SF.Elevation;
}
function empty(lanes = 1): FreeformModel {
  laneSettings(lanes);
  return {
    version: 1,
    id: uid(),
    closed: false,
    laneCount: lanes,
    referenceLane: 1,
    side: 1,
    laneIds: Array.from({ length: lanes }, uid),
    nodes: [],
  };
}
function configure(model: FreeformModel, count: number, reference: number, side: number): FreeformModel {
  laneSettings(count, reference, side);
  if (count === 1 && model.nodes.some(n => n.squeeze))
    throw Error('Reset all squeezes and spreads before reducing the circuit to one lane.');
  const m = clone(model),
    old = new Map(m.laneIds.map((id, i): [number, string] => [(i + 1 - m.referenceLane) * m.side, id]));
  m.laneCount = count;
  m.referenceLane = reference;
  m.side = side;
  m.laneIds = Array.from({ length: count }, (_, i) => old.get((i + 1 - reference) * side) || uid());
  return validate(m);
}
function reverseNumbers(model: FreeformModel): FreeformModel {
  const m = clone(model);
  m.referenceLane = m.laneCount + 1 - m.referenceLane;
  m.side = -m.side;
  m.laneIds.reverse();
  return m;
}
function automatic(model: FreeformModel): FreeformModel {
  const m = clone(model),
    n = m.nodes.length;
  for (let i = 0; i < n; i++) {
    const a = m.nodes[i];
    if (a.mode !== 'auto' || a.locked) continue;
    const prev = m.nodes[(i + n - 1) % n],
      next = m.nodes[(i + 1) % n];
    if (n < 2) {
      a.in = [0, 0];
      a.out = [0, 0];
      continue;
    }
    const before = i > 0 || m.closed,
      after = i < n - 1 || m.closed,
      v = before && after ? sub(next.p, prev.p) : after ? sub(next.p, a.p) : sub(a.p, prev.p),
      len = Math.hypot(...v) || 1;
    const tangent = mul(v, 1 / len);
    a.in = before ? mul(tangent, -dist(a.p, prev.p) / 3) : [0, 0];
    a.out = after ? mul(tangent, dist(a.p, next.p) / 3) : [0, 0];
  }
  return m;
}
function append(model: FreeformModel, p: Vec): FreeformModel {
  if (!point(p)) throw Error('Place anchors within 50,000 mm of the editing origin.');
  if (model.closed) throw Error('Reopen the loop before adding an endpoint.');
  if (model.nodes.length >= MAX) throw Error('FreeForm supports up to ' + MAX + ' anchors.');
  const m = clone(model);
  if (m.nodes.length && dist(m.nodes.at(-1)!.p, p) < 1) throw Error('Place the next anchor at least 1 mm away.');
  m.nodes.push({
    id: uid(),
    p: p.slice(),
    in: [0, 0],
    out: [0, 0],
    mode: 'auto',
    locked: false,
    ...(m.nodes.at(-1)?.heightMm !== undefined ? { heightMm: m.nodes.at(-1)!.heightMm } : {}),
  });
  return automatic(m);
}
function controls(m: FreeformModel, i: number): Vec[] {
  const a = m.nodes[i],
    b = m.nodes[(i + 1) % m.nodes.length];
  return [a.p, add(a.p, a.out), add(b.p, b.in), b.p].map(p => p.slice());
}
function split(model: FreeformModel, index: number, t: number) {
  const m = clone(model),
    n = m.nodes.length;
  if (n >= MAX || index < 0 || index >= n - (m.closed ? 0 : 1) || !Number.isFinite(t) || t <= 0.001 || t >= 0.999)
    throw Error('Choose a position inside a curve to insert a point.');
  const a = m.nodes[index],
    b = m.nodes[(index + 1) % n];
  if (a.locked || b.locked) throw Error('Unlock the adjacent anchors before splitting this curve.');
  const c = controls(m, index),
    q = [lerp(c[0], c[1], t), lerp(c[1], c[2], t), lerp(c[2], c[3], t)],
    r = [lerp(q[0], q[1], t), lerp(q[1], q[2], t)],
    p = lerp(r[0], r[1], t);
  a.out = sub(q[0], a.p);
  b.in = sub(q[2], b.p);
  a.mode = b.mode = 'manual';

  const node: FreeformNode = {
    id: uid(),
    p,
    in: sub(r[0], p),
    out: sub(r[1], p),
    mode: 'smooth',
    locked: false,
    ...(a.heightMm !== undefined || b.heightMm !== undefined
      ? { heightMm: (a.heightMm || 0) + ((b.heightMm || 0) - (a.heightMm || 0)) * t }
      : {}),
  };
  if (a.squeeze) {
    const arc = S.arcMeasure(c),
      fraction = arc.at(t) / arc.length,
      [lo, hi] = a.squeeze.domain,
      mid = lo + (hi - lo) * fraction;
    node.squeeze = { ...a.squeeze, domain: [mid, hi] };
    a.squeeze = { ...a.squeeze, domain: [lo, mid] };
  }
  m.nodes.splice(index + 1, 0, node);
  return { model: m, nodeId: node.id };
}
function remove(model: FreeformModel, index: number): FreeformModel {
  const m = clone(model);
  if (!m.nodes[index] || m.nodes[index].locked) throw Error('Select an unlocked anchor.');
  m.nodes.splice(index, 1);
  if (m.nodes.length < 3) m.closed = false;
  return automatic(m);
}
function close(model: FreeformModel): FreeformModel {
  if (model.nodes.length < 3) throw Error('Draw at least three anchors before closing the loop.');
  const m = clone(model),
    first = m.nodes[0],
    last = m.nodes.at(-1)!;
  // Pieces drawn by size that end where they started: join them at the first point.
  if (m.nodes.length > 3 && dist(first.p, last.p) < 1 && !last.locked && !first.locked) {
    first.in = last.in.slice();
    if (first.mode === 'auto' && last.mode !== 'auto') first.mode = 'manual';
    if (first.mode !== 'auto') {
      const a = Math.hypot(...first.in),
        b = Math.hypot(...first.out);
      first.mode =
        a > 1e-9 && b > 1e-9 && Math.abs(first.in[0] * first.out[1] - first.in[1] * first.out[0]) < 1e-6 * a * b
          ? 'smooth'
          : 'manual';
    }
    m.nodes.pop();
  }
  m.closed = true;
  return automatic(m);
}
function oval(profile: SF.RoutedProfile): FreeformModel {
  let m = empty(profile.laneCount);
  const r = Math.max(550, (profile.laneCount - 1) * profile.laneSpacingMm + 180),
    k = 0.5522847498307936,
    c = [r + 250, r + 250];
  m.nodes = [
    [0, -r],
    [r, 0],
    [0, r],
    [-r, 0],
  ].map(([x, y]) => {
    const p = add(c, [x, y]),
      v = [-y * k, x * k];
    return { id: uid(), p, in: mul(v, -1), out: v, mode: 'smooth', locked: false };
  });
  m.closed = true;
  return m;
}
// Figure eight (lemniscate of Gerono) with a bridge: one crossing passes over the other.
// Heights rise to 130 mm over the crossing so the default 50 mm clearance plus deck fits.
// With a table it is sized and centred to fit inside it.
function figureEight(profile: SF.RoutedProfile, table: SpaceGuide | null = null): FreeformModel {
  const spread = (profile.laneCount - 1) * profile.laneSpacingMm,
    margin = spread / 2 + 160,
    full = 1500 + spread * 4;
  // Lemniscate of Gerono: half-width a, height b, centred on c.
  const make = (a: number, b: number, c: Vec) => {
    const m = empty(profile.laneCount),
      n = 8,
      dt = (Math.PI * 2) / n,
      // Height along the loop: up over the first crossing, down at the second.
      height = (t: number) => Math.round(65 + 65 * Math.sin(t)),
      at = (t: number) => [a * Math.cos(t), b * Math.sin(t) * Math.cos(t)],
      tangent = (t: number) => [-a * Math.sin(t), b * Math.cos(2 * t)];
    m.nodes = Array.from({ length: n }, (_, i) => {
      const t = i * dt,
        v = mul(tangent(t), dt / 3);
      return {
        id: uid(),
        p: add(c, at(t)),
        in: mul(v, -1),
        out: v,
        mode: 'smooth',
        locked: false,
        heightMm: height(t),
      };
    });
    m.closed = true;
    return m;
  };
  const unconstrained = () => make(full, full * 0.7, [full + 300, (full * 0.7) / 2 + 300]);
  if (!(table && table.lengthMm > 4 * margin && table.widthMm > 4 * margin)) return unconstrained();
  const a = Math.min(full, table.lengthMm / 2 - margin),
    fitted = make(a, Math.min(a * 0.7, table.widthMm - 2 * margin), [
      table.x + table.lengthMm / 2,
      table.y + table.widthMm / 2,
    ]);
  // A table too small for this many lanes would fold the slots; keep the full size and let the table check say so.
  const folds = check(definition(fitted, profile), null).some(issue => issue.code === 'geometry');
  return folds ? unconstrained() : fitted;
}
function polyline(points: SF.Point[], headings: number[], curvatures: number[], fractions: number[]): PolylineSegment {
  const distancesMm = [0];
  for (let i = 1; i < points.length; i++) distancesMm.push(distancesMm.at(-1)! + dist(points[i - 1], points[i]));
  return {
    type: 'polyline',
    samplingTargetMm: S.EPS,
    points,
    headingsDeg: headings,
    curvaturesPerMm: curvatures,
    distancesMm,
    lengthMm: distancesMm.at(-1)!,
    referenceFractions: fractions,
  };
}
function bounds(points: Vec[]) {
  if (!points.length) return [0, 0, 100, 100];
  let x = Infinity,
    y = Infinity,
    xx = -Infinity,
    yy = -Infinity;
  for (const p of points) {
    x = Math.min(x, p[0]);
    y = Math.min(y, p[1]);
    xx = Math.max(xx, p[0]);
    yy = Math.max(yy, p[1]);
  }
  return [x, y, Math.max(1, xx - x), Math.max(1, yy - y)];
}
/** Where two slot paths cross (crossing()); the gap fields are filled in when heights are checked. */
interface Crossing {
  point: number[];
  /** Indexes of the two paths. */
  paths: number[];
  gapMm?: number;
  requiredMm?: number;
}
function crossing(
  paths: Vec[][],
  closed: boolean,
  allow?: (a: CrossingSpan, b: CrossingSpan, hit: Crossing) => boolean
): Crossing | null {
  const cell = 100,
    grid = new Map<string, CrossingSpan[]>();
  let checked = 0;
  for (let p = 0; p < paths.length; p++) {
    const pts = paths[p];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1],
        b = pts[i],
        x0 = Math.floor(Math.min(a[0], b[0]) / cell),
        x1 = Math.floor(Math.max(a[0], b[0]) / cell),
        y0 = Math.floor(Math.min(a[1], b[1]) / cell),
        y1 = Math.floor(Math.max(a[1], b[1]) / cell),
        seen = new Set<CrossingSpan>(),
        record: CrossingSpan = { a, b, p, i, n: pts.length - 1 };
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++) {
          const key = x + ',' + y;
          for (const q of grid.get(key) || []) {
            if (seen.has(q)) continue;
            seen.add(q);
            if (q.p === p && (Math.abs(i - q.i) <= 1 || (closed && i === pts.length - 1 && q.i === 1))) continue;
            if (++checked > 3000000)
              throw Error('This draft has too many overlapping spans. Separate them or use fewer anchors.');
            if (
              Math.max(a[0], b[0]) < Math.min(q.a[0], q.b[0]) - 1e-7 ||
              Math.max(q.a[0], q.b[0]) < Math.min(a[0], b[0]) - 1e-7 ||
              Math.max(a[1], b[1]) < Math.min(q.a[1], q.b[1]) - 1e-7 ||
              Math.max(q.a[1], q.b[1]) < Math.min(a[1], b[1]) - 1e-7
            )
              continue;
            const cross = (a: Vec, b: Vec, c: Vec) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
            if (cross(a, b, q.a) * cross(a, b, q.b) <= 0 && cross(q.a, q.b, a) * cross(q.a, q.b, b) <= 0) {
              const hit: Crossing = { point: mul(add(a, b), 0.5), paths: [p, q.p] };
              if (!allow?.(record, q, hit)) return hit;
            }
          }
          if (!grid.has(key)) grid.set(key, []);
          grid.get(key)!.push(record);
        }
    }
  }
  return null;
}
const cache = new Map<string, FreeformGeometry>();
/** One span between two FreeForm anchors (geometry()). */
interface FreeformSpan {
  id: string;
  index: number;
  origin: Vec;
  c: Vec[];
  geometry: SF.PieceGeometry | null;
  startMm: number;
  lengthMm?: number;
}
function geometry(parameters: SF.PieceParameters): FreeformGeometry {
  const m: FreeformModel = parameters.freeform!,
    s = parameters.routed!,
    key = JSON.stringify([m, s]);
  if (cache.has(key)) return clone(cache.get(key)!);
  const count = m.nodes.length - (m.closed ? 0 : 1),
    issues: FreeformIssue[] = [],
    warnings: FreeformIssue[] = [],
    spans: FreeformSpan[] = [],
    referencePoints: SF.Point[] = [];
  let refTotal = 0;
  const fail = (code: string, message: string, extra: Partial<FreeformIssue> = {}) =>
    issues.push({ code, message, ...extra });
  if (m.nodes.length < 2) fail('draft', 'Place at least two anchors to draw a reference slot.');
  let sampleCount = 0;
  for (let i = 0; i < count; i++) {
    const c = controls(m, i),
      origin = c[0],
      local = c.map(p => sub(p, origin)),
      span: FreeformSpan = { id: m.nodes[i].id, index: i, origin, c, geometry: null, startMm: refTotal };
    try {
      const shift =
        ((m.laneCount - 1) / 2) * s.laneSpacingMm -
        (m.side === 1 ? m.referenceLane - 1 : m.laneCount - m.referenceLane) * s.laneSpacingMm;
      span.geometry = S.geometry({
        controlPointsMm: local,
        routed: s,
        referenceOffsetMm: shift,
        deferIntersections: true,
        ...(m.nodes[i].squeeze
          ? {
              squeeze: spacingProfile(
                m.nodes[i].squeeze!,
                m.side === 1 ? m.referenceLane : m.laneCount + 1 - m.referenceLane
              ),
              squeezeDomain: m.nodes[i].squeeze!.domain,
              ...(m.nodes[i].squeeze!.envelope ? { squeezeEnvelope: m.nodes[i].squeeze!.envelope } : {}),
            }
          : {}),
      });
      sampleCount += span.geometry.reference.points.length;
      if (sampleCount * m.laneCount > 100000)
        throw Error('This draft exceeds the FreeForm sampling budget. Use fewer or gentler curves.');
      span.lengthMm = span.geometry.reference.lengthMm;
      refTotal += span.lengthMm!;
      referencePoints.push(...span.geometry.reference.points.slice(i ? 1 : 0).map((p: SF.Point) => add(p, origin)));
    } catch (e) {
      span.geometry = null;
      fail('geometry', 'Curve ' + (i + 1) + ': ' + (e as Error).message, { nodeId: span.id });
      for (let j = i ? 1 : 0; j <= 32; j++) {
        try {
          referencePoints.push(add(S.evaluate(local, j / 32).p, origin));
        } catch {
          referencePoints.push(lerp(c[0], c[3], j / 32));
        }
      }
    }
    spans.push(span);
  }
  for (let i = 0; i < spans.length; i++) {
    if (!m.closed && i === 0) continue;
    const before = spans[(i + spans.length - 1) % spans.length],
      after = spans[i];
    if (!before.geometry || !after.geometry) continue;
    for (let lane = 0; lane < m.laneCount; lane++) {
      const a = before.geometry.lanePaths[lane].segments[0] as PolylineSegment,
        b = after.geometry.lanePaths[lane].segments[0] as PolylineSegment,
        turn = ((a.headingsDeg.at(-1)! - b.headingsDeg[0] + 540) % 360) - 180;
      if (dist(add(a.points.at(-1)!, before.origin), add(b.points[0], after.origin)) > 0.1 || Math.abs(turn) > 0.01) {
        fail(
          'squeeze-join',
          'Generated slots do not meet smoothly at anchor ' +
            (i + 1) +
            '. Reset adjacent lane spacing stretches or restore their matching shape.',
          { nodeId: after.id }
        );
        break;
      }
    }
  }
  for (let i = 0; i < m.nodes.length; i++) {
    if (!m.closed && (i === 0 || i === m.nodes.length - 1)) continue;
    const a = m.nodes[i],
      u = mul(a.in, -1),
      v = a.out,
      den = Math.hypot(...u) * Math.hypot(...v);
    if (den < 1 || Math.abs(u[0] * v[1] - u[1] * v[0]) / den > 1e-5 || (u[0] * v[0] + u[1] * v[1]) / den < 0.99999)
      fail('join', 'Anchor ' + (i + 1) + ' has an abrupt direction change. Choose Smooth point or align its handles.', {
        nodeId: a.id,
        point: a.p,
      });
  }
  for (let i = 0; i < spans.length; i++) {
    if (!m.closed && i === 0) continue;
    const before = spans[(i + spans.length - 1) % spans.length]?.geometry,
      after = spans[i].geometry;
    if (before && after) {
      const a = (before.lanePaths[0].segments[0] as PolylineSegment).curvaturesPerMm.at(-1)!,
        b = (after.lanePaths[0].segments[0] as PolylineSegment).curvaturesPerMm[0];
      // A straight meeting a circular corner (pieces drawn by size, or from CAD) changes curvature
      // at once by design, as sectional track does: only warn where a free curve is involved.
      const steady = (g: SF.PieceGeometry) => {
          const k = (g.lanePaths[0].segments[0] as PolylineSegment).curvaturesPerMm,
            lo = Math.min(...k),
            hi = Math.max(...k);
          return hi - lo <= Math.max(2e-6, Math.abs(hi + lo) * 0.01);
        },
        deliberate = steady(before) && steady(after);
      if (!deliberate && Math.abs(a - b) > 0.0005 && Math.abs(a - b) > Math.max(Math.abs(a), Math.abs(b)) * 0.5)
        warnings.push({
          code: 'curvature-join',
          message:
            'Curvature changes sharply at anchor ' +
            (i + 1) +
            '. Aligning handles gives a smooth direction, but their lengths may need adjusting.',
          nodeId: spans[i].id,
        });
    }
  }
  let lanes: SF.LanePath[] = [],
    conductors: string[][] = [],
    radii: (number | null)[] = [],
    sampledOutline = referencePoints.slice(),
    reference: FreeformReference | null = null,
    conductorLengthMm = 0;
  if (spans.length && spans.every(q => q.geometry) && !issues.length) {
    const refPoints: SF.Point[] = [],
      refD: number[] = [],
      mapping: FreeformReference['mapping'] = [],
      heightsMm: number[] = [];
    let offset = 0;
    for (const span of spans) {
      // Every span has geometry here (checked above).
      const g = span.geometry!;
      for (let j = 0; j < g.reference.points.length; j++) {
        if (refPoints.length && j === 0) continue;
        refPoints.push(add(g.reference.points[j], span.origin));
        refD.push(offset + g.reference.distancesMm[j]);
        mapping.push({ nodeId: span.id, t: g.parametersT[j] });
        const a = m.nodes[span.index],
          b = m.nodes[(span.index + 1) % m.nodes.length];
        heightsMm.push((a.heightMm || 0) + ((b.heightMm || 0) - (a.heightMm || 0)) * g.parametersT[j]);
      }
      offset += g.reference.lengthMm;
    }
    reference = { points: refPoints, distancesMm: refD, lengthMm: refTotal, mapping, heightsMm };
    for (let lane = 0; lane < m.laneCount; lane++) {
      const points: SF.Point[] = [],
        headings: number[] = [],
        ks: number[] = [],
        fractions: number[] = [];
      for (const span of spans) {
        const index = m.side === 1 ? lane : m.laneCount - 1 - lane,
          seg = span.geometry!.lanePaths[index].segments[0] as PolylineSegment;
        for (let j = 0; j < seg.points.length; j++) {
          if (points.length && j === 0) continue;
          points.push(add(seg.points[j], span.origin));
          headings.push(seg.headingsDeg[j]);
          ks.push(seg.curvaturesPerMm[j]);
          fractions.push((span.startMm + span.geometry!.reference.distancesMm[j]) / refTotal);
        }
      }
      const segment = polyline(points, headings, ks, fractions),
        path = {
          id: m.laneIds[lane],
          start: points[0],
          end: points.at(-1)!,
          segments: [segment],
          lengthMm: segment.lengthMm,
          d: S.path(points),
        };
      lanes.push(path);
      const max = ks.reduce((v, k) => Math.max(v, Math.abs(k)), 0);
      radii.push(max ? 1 / max : null);
    }
    const metal = s.slotWidthMm / 2 + s.conductorGapMm + s.conductorWidthMm,
      delta = s.slotWidthMm / 2 + s.conductorGapMm + s.conductorWidthMm / 2;
    const offsetLane = (index: number, d: number) => {
      const seg = lanes[index].segments[0] as PolylineSegment;
      return seg.points.map(
        (p, j): SF.Point => [
          p[0] - Math.sin((seg.headingsDeg[j] * Math.PI) / 180) * d,
          p[1] + Math.cos((seg.headingsDeg[j] * Math.PI) / 180) * d,
        ]
      );
    };
    // Resolve each projected crossing against the same interpolated heights
    // used by the editor. A bridge never disables local offset-fold checks.
    const elevation = H.settings(m.elevation, s.boardThicknessMm),
      bridges: { point: SF.Point; gapMm: number }[] = [],
      passages: { a: number; b: number; order: number }[] = [];
    const allow = (a: CrossingSpan, b: CrossingSpan, hit: Crossing) => {
      const u = sub(a.b, a.a),
        v = sub(b.b, b.a),
        den = u[0] * v[1] - u[1] * v[0];
      if (Math.abs(den) < 1e-9) return false;
      const delta = sub(b.a, a.a),
        ta = (delta[0] * v[1] - delta[1] * v[0]) / den,
        tb = (delta[0] * u[1] - delta[1] * u[0]) / den,
        za = heightsMm[a.i - 1] + (heightsMm[a.i] - heightsMm[a.i - 1]) * ta,
        zb = heightsMm[b.i - 1] + (heightsMm[b.i] - heightsMm[b.i - 1]) * tb,
        gap = Math.abs(za - zb) - elevation.thicknessMm;
      if (gap < elevation.clearanceMm - 0.05) {
        hit.gapMm = gap;
        hit.requiredMm = elevation.clearanceMm;
        return false;
      }
      const da = refD[a.i - 1] + (refD[a.i] - refD[a.i - 1]) * ta,
        db = refD[b.i - 1] + (refD[b.i] - refD[b.i - 1]) * tb,
        near = (x: number, y: number) => {
          const delta = Math.abs(x - y);
          return (
            (m.closed ? Math.min(delta, refTotal - delta) : delta) <
            2 * ((m.laneCount - 1) * s.laneSpacingMm + 2 * metal)
          );
        },
        order = Math.sign(za - zb);
      let associated = false;
      for (const pass of passages) {
        const same = near(da, pass.a) && near(db, pass.b),
          reverse = near(da, pass.b) && near(db, pass.a);
        if ((same && order !== pass.order) || (reverse && order === pass.order)) {
          hit.gapMm = -elevation.thicknessMm;
          hit.requiredMm = elevation.clearanceMm;
          return false;
        }
        if (same || reverse) associated = true;
      }
      if (!associated) {
        if (passages.length >= 1000) throw Error('Too many bridge crossings to verify. Simplify this draft.');
        passages.push({ a: da, b: db, order });
      }
      const point = add(a.a, mul(u, ta));
      const bridge = bridges.find(b => dist(b.point, point) < 2 * ((m.laneCount - 1) * s.laneSpacingMm + 2 * metal));
      if (bridge) bridge.gapMm = Math.min(bridge.gapMm, gap);
      else bridges.push({ point, gapMm: gap });
      return true;
    };
    const footprints = lanes.flatMap((_, i) => [-metal, metal].map(d => offsetLane(i, d)));
    try {
      const hit = crossing(footprints, m.closed, allow);
      if (hit)
        fail(
          'crossing',
          'Slot/conductor paths cross with insufficient height clearance. For a figure eight, raise the anchors on the bridge stretch.' +
            (hit.gapMm !== undefined
              ? ' Gap ' + hit.gapMm.toFixed(1) + ' mm; ' + hit.requiredMm + ' mm required.'
              : ''),
          hit
        );
    } catch (e) {
      fail('complexity', (e as Error).message);
    }
    for (const bridge of bridges)
      warnings.push({
        code: 'overpass',
        message:
          'Bridge crossing: ' +
          bridge.gapMm.toFixed(1) +
          ' mm below the upper deck; ' +
          elevation.clearanceMm +
          ' mm required. Plan-view lengths exclude ramp length.',
        ...bridge,
      });
    const sorted = [...lanes.keys()].sort((a, b) => m.side * (a - b)),
      first = offsetLane(sorted[0], -metal),
      last = offsetLane(sorted.at(-1)!, metal);
    sampledOutline = first.concat(last.slice().reverse());
    conductors = lanes.map((_, i) =>
      [-delta, delta].map(d => {
        const pts = offsetLane(i, d);
        for (let j = 1; j < pts.length; j++) conductorLengthMm += dist(pts[j - 1], pts[j]);
        return S.path(pts);
      })
    );
  }
  const valid = issues.length === 0 && lanes.length > 0,
    points = sampledOutline.length ? sampledOutline : m.nodes.map(n => n.p),
    b = bounds(points),
    box: SF.Point[] = [
      [b[0], b[1]],
      [b[0] + b[2], b[1]],
      [b[0] + b[2], b[1] + b[3]],
      [b[0], b[1] + b[3]],
    ];
  const g: FreeformGeometry = {
    valid,
    closed: valid && m.closed,
    issues,
    warnings,
    boundsMm: b,
    sampledOutline: points.length >= 3 ? points : box,
    outlineSvgPath: S.path(points.length >= 3 ? points : box) + ' Z',
    referenceSvgPath: referencePoints.length ? S.path(referencePoints) : '',
    reference,
    previewLanes: lanes,
    lanePaths: valid ? lanes : [],
    conductors,
    minRadiiMm: radii,
    centrelineLengthMm: valid ? refTotal : 0,
    conductorLengthMm: valid ? conductorLengthMm : 0,
    surfaceAreaMm2: 0,
    connectors: [],
    samplingToleranceMm: S.EPS,
  };
  if (cache.size >= 24) cache.delete(cache.keys().next().value!);
  cache.set(key, g);
  return clone(g);
}
function parameters(raw: unknown, profile: SF.RoutedProfile): FreeformParameters {
  const freeform = validate(raw);
  if (!profile || profile.laneCount !== freeform.laneCount)
    throw Error('FreeForm lane count disagrees with its construction profile.');
  const routed = R.settings({ ...profile, constructionMode: 'table' });
  for (const n of freeform.nodes)
    if (n.squeeze) S.squeezeSettings(spacingProfile(n.squeeze, freeform.referenceLane), routed);
  return {
    type: TYPE,
    widthMm: R.width(routed),
    laneOffsetsMm: Array.from(
      { length: freeform.laneCount },
      (_, i) => S.clearances(routed).first + i * routed.laneSpacingMm
    ),
    routed,
    freeform,
  };
}
function definition(
  model: FreeformModel,
  profile: SF.RoutedProfile,
  id = 'freeform:' + model.id,
  name = 'FreeForm circuit'
): FreeformDefinition {
  const p = parameters(model, profile);
  return {
    id,
    name,
    pack: 'Routed FreeForm',
    sku: '',
    family: 'slotforge.freeform.v1',
    parameters: p,
    geometry: geometry(p),
    color: '#b59870',
    status: 'user-defined',
    mirror: true,
  };
}
function check(d: SF.PieceDefinition, table: SpaceGuide | null | undefined, pose?: SF.Pose): FreeformIssue[] {
  const g = d.geometry as FreeformGeometry,
    m: FreeformModel = d.parameters.freeform!,
    s = d.parameters.routed!,
    issues = clone(g.issues).concat(clone(g.warnings || [])),
    world = (p: Vec): Vec => {
      if (!pose) return p;
      const a = (pose.angle * Math.PI) / 180,
        y = p[1] * (pose.flip ? -1 : 1);
      return [p[0] * Math.cos(a) - y * Math.sin(a) + pose.x, p[0] * Math.sin(a) + y * Math.cos(a) + pose.y];
    };
  for (const issue of issues) if (issue.point) issue.point = world(issue.point);
  if (!m.closed)
    issues.push({ code: 'open', message: 'Open FreeForm draft. Close the loop for racing routes and Live Preview.' });
  if (g.minRadiiMm.some(r => r !== null && r < s.minRadiusMm))
    issues.push({ code: 'radius', message: 'One or more slots are tighter than the preferred minimum radius.' });
  if (table?.kind === 'table') {
    const tooClose = g.previewLanes.some(
      (l, i) =>
        !R.Table.fits(
          table,
          (l.segments[0] as PolylineSegment).points.map(world),
          m.closed,
          Math.max(i === 0 ? s.innerClearanceMm : 0, i === m.laneCount - 1 ? s.outerClearanceMm : 0)
        )
    );
    if (tooClose)
      issues.push({
        code: 'table-clearance',
        message: 'Slots are closer to the table boundary than the requested lane-edge clearances.',
      });
    if (!R.Table.fits(table, g.sampledOutline.map(world), true))
      issues.push({ code: 'table', message: 'The routing footprint extends outside the table.' });
  } else
    issues.push({ code: 'table-missing', message: 'Add a table to check the routing footprint against the board.' });
  return issues;
}
function draw(d: SF.PieceDefinition, print = false, mode = 'surface'): string {
  const g = d.geometry as FreeformGeometry;
  if (!g.previewLanes.length)
    return (
      (g.referenceSvgPath
        ? '<path d="' +
          g.referenceSvgPath +
          '" fill="none" stroke="' +
          (print ? '#555' : '#d24e4e') +
          '" stroke-width="3"/>'
        : '') +
      g.issues
        .filter(i => i.point)
        .map(
          i =>
            '<circle cx="' +
            i.point![0] +
            '" cy="' +
            i.point![1] +
            '" r="12" fill="none" stroke="#d24e4e" stroke-width="3"/>'
        )
        .join('')
    );
  let body = '';
  for (let i = 0; i < g.previewLanes.length; i++) {
    if (mode !== 'slots' || print)
      for (const p of g.conductors[i])
        body +=
          '<path d="' +
          p +
          '" fill="none" stroke="' +
          (print ? '#aaa' : d.parameters.routed!.conductor === 'braid' ? '#b8b9ad' : '#b77844') +
          '" stroke-width="' +
          d.parameters.routed!.conductorWidthMm +
          '"/>';
    body +=
      '<path d="' +
      g.previewLanes[i].d +
      '" fill="none" stroke="' +
      (!g.valid ? '#d24e4e' : print ? '#222' : '#272522') +
      '" stroke-width="' +
      d.parameters.routed!.slotWidthMm +
      '"/>';
  }
  return body;
}
function edge(d: SF.PieceDefinition, lane: number, delta = 0) {
  const s = d.geometry.lanePaths[lane].segments[0] as PolylineSegment;
  return s.points.map(
    (p, i): SF.Point => [
      p[0] - Math.sin((s.headingsDeg[i] * Math.PI) / 180) * delta,
      p[1] + Math.cos((s.headingsDeg[i] * Math.PI) / 180) * delta,
    ]
  );
}
function crossSection(d: SF.PieceDefinition, fraction: number): SF.Point[] | null {
  const g = d.geometry;
  if (!g.valid) return null;
  const seg = g.lanePaths[0].segments[0] as PolylineSegment,
    values = seg.referenceFractions;
  let i = 0;
  while (i < values.length - 2 && values[i + 1] < fraction) i++;
  const f = (fraction - values[i]) / (values[i + 1] - values[i] || 1),
    metal =
      d.parameters.routed!.slotWidthMm / 2 +
      d.parameters.routed!.conductorGapMm +
      d.parameters.routed!.conductorWidthMm,
    side = d.parameters.freeform!.side;
  return [edge(d, 0, -side * metal), edge(d, g.lanePaths.length - 1, side * metal)].map(ps =>
    lerp(ps[i], ps[i + 1], f)
  );
}
function locate(d: SF.PieceDefinition, fraction: number) {
  const r = (d.geometry as FreeformGeometry).reference;
  if (!r) return null;
  const value = fraction * r.lengthMm;
  let i = 1;
  while (i < r.distancesMm.length - 1 && r.distancesMm[i] < value) i++;
  const a = r.mapping[i - 1],
    b = r.mapping[i],
    f = (value - r.distancesMm[i - 1]) / (r.distancesMm[i] - r.distancesMm[i - 1] || 1);
  return { nodeId: b.nodeId, t: a.nodeId === b.nodeId ? a.t + (b.t - a.t) * f : b.t * f };
}
function fraction(d: SF.PieceDefinition, mark: { nodeId: string; t: number }): number | null {
  const r = (d.geometry as FreeformGeometry).reference;
  if (!r || !mark) return null;
  const indexes = r.mapping.map((q, i) => (q.nodeId === mark.nodeId ? i : -1)).filter(i => i >= 0);
  if (!indexes.length) return null;
  const first = indexes[0],
    before = first ? r.distancesMm[first - 1] : 0;
  let last = first;
  for (const i of indexes) {
    last = i;
    if (r.mapping[i].t >= mark.t) {
      const j = i - 1,
        at = j >= 0 && r.mapping[j].nodeId === mark.nodeId ? r.mapping[j].t : 0,
        dist0 = j >= 0 ? r.distancesMm[j] : before;
      return (dist0 + ((r.distancesMm[i] - dist0) * (mark.t - at)) / (r.mapping[i].t - at || 1)) / r.lengthMm;
    }
  }
  return r.distancesMm[last] / r.lengthMm;
}
function editingFrame(model: FreeformModel, pose: SF.Pose) {
  const m = transformed(model, pose);
  let offset = [0, 0];
  if (m.nodes.some(n => !point(n.p))) {
    const b = bounds(m.nodes.map(n => n.p));
    offset = [b[0] + b[2] / 2, b[1] + b[3] / 2];
    for (const n of m.nodes) n.p = sub(n.p, offset);
  }
  try {
    return { model: validate(m), offset };
  } catch {
    throw Error('This placed circuit is too large for the FreeForm editing area. Reduce its extent before editing.');
  }
}
function transformed(model: FreeformModel, pose: SF.Pose): FreeformModel {
  const m = clone(model),
    a = (pose.angle * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a),
    v = (p: Vec): SF.Point => {
      const y = p[1] * (pose.flip ? -1 : 1);
      return [p[0] * c - y * s, p[0] * s + y * c];
    };
  m.nodes = m.nodes.map(n => ({ ...n, p: add(v(n.p), [pose.x, pose.y]), in: v(n.in), out: v(n.out) }));
  if (pose.flip) m.side = -m.side;
  return m;
}
export {
  editingFrame,
  squeeze,
  TYPE,
  MAX,
  uid,
  validate,
  empty,
  configure,
  reverseNumbers,
  automatic,
  append,
  controls,
  split,
  remove,
  close,
  oval,
  figureEight,
  geometry,
  parameters,
  definition,
  check,
  draw,
  edge,
  crossSection,
  locate,
  fraction,
  transformed,
  crossing,
};
