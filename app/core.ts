import * as G from '../track-packs/tools/geometry.ts';
import * as D from '../track-packs/tools/details.ts';
import * as R from './routed.ts';
import * as FF from './freeform.ts';
import * as H from './elevation.ts';
import * as OV from './overlaps.ts';
import * as PC from './preview-car.ts';
import * as PL from './plastic-lanes.ts';
import * as PD from './planning-data.ts';
import * as PW from './power.ts';

const rad = (d: number) => (d * Math.PI) / 180,
  deg = (r: number) => (r * 180) / Math.PI,
  dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]),
  /** An angle in degrees, brought into -180 … 180. */
  wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
const uid = () =>
  globalThis.crypto?.randomUUID?.() || 'p-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
/** A point in a piece's own coordinates, placed in the world by pose t. */
function point(p: readonly number[], t: SF.Pose): SF.Point {
  const a = rad(t.angle),
    y = p[1] * (t.flip ? -1 : 1);
  return [t.x + p[0] * Math.cos(a) - y * Math.sin(a), t.y + p[0] * Math.sin(a) + y * Math.cos(a)];
}
/** A direction in a piece's own coordinates (degrees), turned by pose t. */
function direction(a: number, t: Pick<SF.Pose, 'angle' | 'flip'>): number {
  return wrap(t.angle + (t.flip ? -a : a));
}
/**
 * A new placed piece for a definition, at (x, y) with no rotation.


 */
/** The parts of a port that decide whether two ends fit. */
type PortShape = Pick<Port, 'family' | 'routed' | 'width' | 'lanes' | 'position'>;
/** The most pieces, and piece types, one layout can hold. */
const MAX_PIECES = 2000;
function pose(def: { id: string }, x = 0, y = 0): SF.PlacedPiece {
  return { id: uid(), definitionId: def.id, x, y, angle: 0, flip: false };
}
const magnets = (d: Pick<SF.PieceDefinition, 'geometry'>): SF.Connector[] => d.geometry.connectors;
/** A connector of a placed piece, in world coordinates (ports()). */
export interface Port {
  pieceId: string;
  /** Which connector of the piece. */
  index: number;
  position: SF.Point;
  /** Degrees, pointing away from the piece. */
  angle: number;
  /** Where the slots meet this end. */
  lanes: SF.Point[];
  family: string;
  width: number;
  /** A pit lane branch's own end, off the main road. */
  branch: boolean;
  routed: boolean;
  heightMm: number;
}
/** How the pieces of a layout join (connections()); links and ambiguous are keyed 'pieceId:index'. */
export interface Connections {
  all: Port[];
  links: Map<string, Port>;
  ambiguous: Set<string>;
  open: Port[];
}
/** Where a moving piece would snap: onto another piece's end, or alongside its edge (side). */
export interface Snap {
  kind: 'end' | 'side';
  pose: SF.PlacedPiece;
  score: number;
  /** The end snapped to, or for a side snap the middle of the edge. */
  target: Pick<Port, 'pieceId' | 'position'> & Partial<Port>;
  /** Side snaps: the edge, drawn at the target piece's pose. */
  guide?: { d: string; pose: SF.PlacedPiece };
  anchored?: boolean;
}
function ports(p: SF.PlacedPiece, defs: SF.Definitions): Port[] {
  const d = defs[p.definitionId];
  return magnets(d).map((c, i) => ({
    pieceId: p.id,
    index: i,
    position: point(c.position, p),
    angle: direction(c.outwardAngleDeg, p),
    lanes: c.lanes.map(l => point(l.position, p)),
    family: c.family ?? d.family,
    width: c.widthMm ?? d.parameters.widthMm,
    branch: !!c.branch,
    routed: !!d.parameters.routed,
    heightMm: H.at(H.settings(p.elevation, d.parameters.routed?.boardThicknessMm || 10), c.along ?? i % 2),
  }));
}
/** Track systems that plug straight into another one: Auto World track uses modern AFX / Tomy connectors. */
const SAME_CONNECTOR: Record<string, string> = { 'slotforge.auto-world': 'slotforge.afx-racing' };
const connectorOf = (family: string | undefined) => SAME_CONNECTOR[family || ''] || family;
/** Whether two ends can join: the same connector, width and slot spacing. */
function compatible(a: PortShape, b: PortShape): boolean {
  if (
    connectorOf(a.family) !== connectorOf(b.family) ||
    (!(a.routed && b.routed) && Math.abs(a.width - b.width) >= 0.1)
  )
    return false;
  if (a.lanes.length !== b.lanes.length) return false;
  const offsets = (p: PortShape) => p.lanes.map(l => dist(l, p.position)).sort((x, y) => x - y),
    aa = offsets(a),
    bb = offsets(b);
  return aa.every((d, i) => Math.abs(d - bb[i]) < 0.1);
}
/** Piece p moved so its connector portIndex meets target. */
function join(
  p: SF.PlacedPiece,
  def: SF.PieceDefinition,
  portIndex: number,
  target: Pick<Port, 'angle' | 'position'>
): SF.PlacedPiece {
  const c = magnets(def)[portIndex];
  const angle = wrap(target.angle + 180 - (p.flip ? -c.outwardAngleDeg : c.outwardAngleDeg));
  const n = { ...p, x: 0, y: 0, angle },
    q = point(c.position, n);
  n.x = target.position[0] - q[0];
  n.y = target.position[1] - q[1];
  return n;
}
function slotsMatch(a: Pick<Port, 'lanes'>, b: Pick<Port, 'lanes'>, tolerance = 0.15): boolean {
  if (a.lanes.length !== b.lanes.length) return false;
  const remaining = b.lanes.slice();
  return a.lanes.every(l => {
    const i = remaining.findIndex(t => dist(l, t) < tolerance);
    if (i < 0) return false;
    remaining.splice(i, 1);
    return true;
  });
}
// The same layout is checked several times per edit (drawing, routes, Timing export,
// snapping), so the last few answers are remembered. The key covers everything ports()
// reads from a piece; definitions are compared by identity (they are replaced, not edited).
// Callers treat the result as read-only.
const connectionMemo: { key: string; refs: unknown[]; result: Connections }[] = [];
function connections(items: SF.PlacedPiece[], defs: SF.Definitions, tolerance = 0.15): Connections {
  const refs: unknown[] = [];
  let key = String(tolerance);
  for (const p of items) {
    const d = defs[p.definitionId];
    refs.push(d, d?.geometry, d?.parameters);
    key +=
      ';' +
      p.id +
      ',' +
      p.definitionId +
      ',' +
      p.x +
      ',' +
      p.y +
      ',' +
      p.angle +
      ',' +
      (p.flip ? 1 : 0) +
      (p.elevation ? ',' + JSON.stringify(p.elevation) : '') +
      (p.joins ? ',' + JSON.stringify(p.joins) : '');
  }
  const hit = connectionMemo.find(
    m => m.key === key && m.refs.length === refs.length && m.refs.every((r, i) => r === refs[i])
  );
  if (hit) return hit.result;
  const result = computeConnections(items, defs, tolerance);
  connectionMemo.unshift({ key, refs, result });
  connectionMemo.length = Math.min(connectionMemo.length, 6);
  return result;
}
function computeConnections(items: SF.PlacedPiece[], defs: SF.Definitions, tolerance: number): Connections {
  const all = items.flatMap(p => ports(p, defs)),
    links = new Map<string, Port>(),
    ambiguous = new Set<string>(),
    buckets = new Map<string, Port[]>();
  const key = (p: Port) => p.pieceId + ':' + p.index,
    cell = (p: Port) => p.position.map(v => Math.floor(v / tolerance));
  for (const p of all) {
    const k = cell(p).join(',');
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k)!.push(p);
  }
  for (const a of all) {
    const [x, y] = cell(a),
      matches: Port[] = [];
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (const b of buckets.get(x + dx + ',' + (y + dy)) || [])
          if (
            a.pieceId !== b.pieceId &&
            dist(a.position, b.position) < tolerance &&
            Math.abs(Math.abs(wrap(a.angle - b.angle)) - 180) < 0.1 &&
            compatible(a, b) &&
            slotsMatch(a, b, tolerance) &&
            Math.abs(a.heightMm - b.heightMm) < tolerance
          )
            matches.push(b);
    if (matches.length === 1) links.set(key(a), matches[0]);
    else if (matches.length > 1) ambiguous.add(key(a));
  }
  for (const [k, b] of [...links]) if (!links.has(key(b)) || key(links.get(key(b))!) !== k) links.delete(k);
  // Joints accepted by hand close what is still open, as long as the ends lie near each other.
  if (items.some(p => p.joins?.length)) {
    const at = new Map(all.map(p => [key(p), p]));
    for (const p of items)
      for (const j of p.joins || []) {
        const a = at.get(p.id + ':' + j.index),
          b = at.get(j.to + ':' + j.toIndex);
        if (a && b && !links.has(key(a)) && !links.has(key(b)) && nearlyMeet(a, b)) {
          links.set(key(a), b);
          links.set(key(b), a);
          ambiguous.delete(key(a));
          ambiguous.delete(key(b));
        }
      }
  }
  return { all, links, ambiguous, open: all.filter(p => !links.has(key(p))) };
}
/** How far apart ends may be, in mm and degrees, to be accepted as a joint by hand. */
const SLACK_MM = 60,
  SLACK_DEG = 12;
function nearlyMeet(a: Port, b: Port): boolean {
  return (
    a.pieceId !== b.pieceId &&
    dist(a.position, b.position) <= SLACK_MM &&
    Math.abs(Math.abs(wrap(a.angle - b.angle)) - 180) <= SLACK_DEG &&
    compatible(a, b) &&
    Math.abs(a.heightMm - b.heightMm) < 0.15
  );
}
/** A joint that does not quite meet: how far its ends are apart, and by how many degrees. */
export interface SlackJoint {
  a: Port;
  b: Port;
  gapMm: number;
  turnDeg: number;
}
const slack = (a: Port, b: Port): SlackJoint => ({
  a,
  b,
  gapMm: dist(a.position, b.position),
  turnDeg: Math.abs(Math.abs(wrap(a.angle - b.angle)) - 180),
});
/** Open ends that nearly meet, each with the nearest other one: joints to offer for closing by hand. */
function nearJoints(items: SF.PlacedPiece[], defs: SF.Definitions): SlackJoint[] {
  const { open } = connections(items, defs),
    pairs: SlackJoint[] = [],
    used = new Set<Port>();
  for (let i = 0; i < open.length; i++)
    for (let j = i + 1; j < open.length; j++) if (nearlyMeet(open[i], open[j])) pairs.push(slack(open[i], open[j]));
  return pairs
    .sort((x, y) => x.gapMm - y.gapMm)
    .filter(p => !used.has(p.a) && !used.has(p.b) && used.add(p.a) && used.add(p.b));
}
/** The joints closed by hand that are in use now. */
function slackJoints(items: SF.PlacedPiece[], defs: SF.Definitions): SlackJoint[] {
  if (!items.some(p => p.joins?.length)) return [];
  const { all, links } = connections(items, defs);
  return items.flatMap(p =>
    (p.joins || []).flatMap(j => {
      const b = links.get(p.id + ':' + j.index),
        a = all.find(q => q.pieceId === p.id && q.index === j.index);
      return a && b && b.pieceId === j.to && b.index === j.toIndex ? [slack(a, b)] : [];
    })
  );
}
/** The pieces with these joints closed by hand; with none, without any. */
function withJoints(items: SF.PlacedPiece[], joints: SlackJoint[]): SF.PlacedPiece[] {
  return items.map(p => {
    const { joins: _old, ...rest } = p,
      mine = joints
        .filter(j => j.a.pieceId === p.id)
        .map(j => ({ index: j.a.index, to: j.b.pieceId, toIndex: j.b.index }));
    return mine.length ? { ...rest, joins: mine } : _old ? rest : p;
  });
}
/** The lane of b that lane `lane` of a runs on into: the one in the same place across the track. */
function laneAcross(a: Port, b: Port, lane: number): number {
  const straight = b.lanes.findIndex(l => dist(l, a.lanes[lane]) < 0.2);
  if (straight >= 0) return straight;
  // At a joint closed by hand the slots do not touch: count them off from one side.
  const side = (p: Port, i: number) =>
      -(p.lanes[i][0] - p.position[0]) * Math.sin(rad(a.angle)) +
      (p.lanes[i][1] - p.position[1]) * Math.cos(rad(a.angle)),
    order = (p: Port) => p.lanes.map((_, i) => i).sort((i, j) => side(p, i) - side(p, j));
  return order(b)[order(a).indexOf(lane)] ?? -1;
}
// Road-side magnets align surfaces only. They never create electrical ports,
// stretch a radius, or join different connector families.
function sideSnap(moving: SF.PlacedPiece, items: SF.PlacedPiece[], defs: SF.Definitions, threshold = 60): Snap | null {
  const def = defs[moving.definitionId],
    p = def.parameters;
  if (p.routed) return null;
  if (!['straight', 'curve'].includes(p.type) || def.geometry.connectors.length !== 2) return null;
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1],
    sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1]];
  const probes: number[][] =
    p.type === 'straight'
      ? [
          [0, 0],
          [p.lengthMm!, 0],
          [p.lengthMm!, p.widthMm],
          [0, p.widthMm],
        ]
      : [0, 0.5, 1].flatMap(t =>
          [p.innerRadiusMm!, p.innerRadiusMm! + p.widthMm].map(r => G.pt(r, rad(p.angleDeg! * t)))
        );
  const original = probes.map(q => point(q, moving)),
    motion = (pose: SF.Pose) => Math.max(...probes.map((q, i) => dist(original[i], point(q, pose))));
  const edge = (params: SF.PieceParameters, side: number) =>
    params.type === 'straight'
      ? `M 0 ${side * params.widthMm} H ${params.lengthMm!}`
      : `M 0 ${-(params.innerRadiusMm! + side * params.widthMm)} A ${params.innerRadiusMm! + side * params.widthMm} ${params.innerRadiusMm! + side * params.widthMm} 0 0 1 ${G.pt(params.innerRadiusMm! + side * params.widthMm, rad(params.angleDeg!))}`;
  let best: Snap | null = null;
  function accept(
    pose: SF.PlacedPiece,
    target: SF.PlacedPiece,
    targetDef: SF.PieceDefinition,
    side: number,
    anchored: boolean
  ): Snap | null {
    const distance = motion(pose);
    if (distance > threshold + 1e-6) return null;
    return {
      kind: 'side',
      pose,
      score: distance + Math.abs(wrap(pose.angle - moving.angle)) * 0.3 + 2,
      target: {
        pieceId: target.id,
        position: point(
          targetDef.parameters.type === 'straight'
            ? [targetDef.parameters.lengthMm! / 2, side * targetDef.parameters.widthMm]
            : G.pt(
                targetDef.parameters.innerRadiusMm! + side * targetDef.parameters.widthMm,
                rad(targetDef.parameters.angleDeg! / 2)
              ),
          target
        ),
      },
      guide: { d: edge(targetDef.parameters, side), pose: target },
      anchored,
    };
  }
  function choose(fits: (Snap | null)[]) {
    const anchored = fits.filter(f => f?.anchored),
      usable = (anchored.length ? anchored : fits.filter(Boolean)) as Snap[];
    for (const fit of usable) if (!best || fit.score < best.score) best = fit;
  }
  function overlap(a: SF.Pose, b: SF.PlacedPiece) {
    const aa = direction(-90, a),
      bb = direction(-90, b),
      as = (a.flip ? -1 : 1) * p.angleDeg!,
      bs = (b.flip ? -1 : 1) * defs[b.definitionId].parameters.angleDeg!,
      lo = aa + Math.min(0, as),
      hi = lo + Math.abs(as),
      bl = bb + Math.min(0, bs);
    return Math.max(...[-360, 0, 360].map(k => Math.min(hi, bl + Math.abs(bs) + k) - Math.max(lo, bl + k)));
  }
  for (const target of items) {
    if (target.id === moving.id) continue;
    const td = defs[target.definitionId],
      q = td.parameters;
    if (td.family !== def.family || q.type !== p.type || td.geometry.connectors.length !== 2) continue;
    if (p.type === 'curve') {
      if (dist([moving.x, moving.y], [target.x, target.y]) > threshold + 1e-6) continue;
      for (const ms of [0, 1])
        for (const ts of [0, 1]) {
          if (ms === ts || Math.abs(p.innerRadiusMm! + ms * p.widthMm - q.innerRadiusMm! - ts * q.widthMm) > 0.01)
            continue;
          const centered = { ...moving, x: target.x, y: target.y },
            fits: (Snap | null)[] = [];
          if (overlap(centered, target) > Math.min(p.angleDeg!, q.angleDeg!) * 0.05)
            fits.push(accept(centered, target, td, ts, false));
          for (const mi of [0, 1])
            for (const ti of [0, 1]) {
              const turn = wrap(direction(-90 + ti * q.angleDeg!, target) - direction(-90 + mi * p.angleDeg!, moving));
              if (Math.abs(turn) > 15) continue;
              const aligned = { ...centered, angle: wrap(moving.angle + turn) },
                rotationMotion = Math.max(...probes.map(v => dist(point(v, centered), point(v, aligned))));
              if (
                rotationMotion > threshold / 2 ||
                overlap(aligned, target) <= Math.min(p.angleDeg!, q.angleDeg!) * 0.05
              )
                continue;
              fits.push(accept(aligned, target, td, ts, true));
            }
          choose(fits);
        }
    } else {
      const turn = [wrap(target.angle - moving.angle), wrap(target.angle + 180 - moving.angle)].sort(
        (a, b) => Math.abs(a) - Math.abs(b)
      )[0];
      if (Math.abs(turn) > 15) continue;
      const pivot = [p.lengthMm! / 2, p.widthMm / 2],
        center = point(pivot, moving),
        u = [Math.cos(rad(target.angle)), Math.sin(rad(target.angle))],
        delta = sub(center, point([q.lengthMm! / 2, q.widthMm / 2], target));
      if (
        Math.abs(dot(delta, u)) > (p.lengthMm! + q.lengthMm!) / 2 + threshold ||
        Math.abs(dot(delta, [-u[1], u[0]])) > (p.widthMm + q.widthMm) / 2 + threshold
      )
        continue;
      const rotated = { ...moving, x: 0, y: 0, angle: wrap(moving.angle + turn) },
        rc = point(pivot, rotated);
      rotated.x = center[0] - rc[0];
      rotated.y = center[1] - rc[1];
      const forward = dot([Math.cos(rad(rotated.angle)), Math.sin(rad(rotated.angle))], u);
      for (const ms of [0, 1])
        for (const ts of [0, 1]) {
          const mn = point([0, ms ? 1 : -1], { ...rotated, x: 0, y: 0 }),
            tn = point([0, ts ? 1 : -1], { ...target, x: 0, y: 0 });
          if (dot(mn, tn) > -0.999999) continue;
          const ma = point([0, ms * p.widthMm], rotated),
            ta = point([0, ts * q.widthMm], target),
            normal = dot(sub(ta, ma), tn);
          if (Math.abs(normal) > threshold) continue;
          const projected = { ...rotated, x: rotated.x + normal * tn[0], y: rotated.y + normal * tn[1] },
            start = dot(sub(point([0, ms * p.widthMm], projected), ta), u),
            end = start + forward * p.lengthMm!;
          const hasOverlap = (shift: number) =>
            Math.min(Math.max(start, end) + shift, q.lengthMm!) - Math.max(Math.min(start, end) + shift, 0) >
            Math.min(p.lengthMm!, q.lengthMm!) * 0.05;
          const fits: (Snap | null)[] = [];
          if (hasOverlap(0)) fits.push(accept(projected, target, td, ts, false));
          for (const a of [start, end])
            for (const b of [0, q.lengthMm!]) {
              const shift = b - a;
              if (Math.abs(shift) > threshold / 2 || !hasOverlap(shift)) continue;
              fits.push(
                accept(
                  { ...projected, x: projected.x + shift * u[0], y: projected.y + shift * u[1] },
                  target,
                  td,
                  ts,
                  true
                )
              );
            }
          choose(fits);
        }
    }
  }
  return best;
}
/** The best snap for a moving piece; portIndices limits which of its ends, openTargets which ends it may join. */
function snap(
  moving: SF.PlacedPiece,
  items: SF.PlacedPiece[],
  defs: SF.Definitions,
  threshold = 60,
  portIndices: number[] | null = null,
  openTargets: Port[] | null = null
): Snap | null {
  const remaining = items.filter(p => p.id !== moving.id),
    targets = openTargets || connections(remaining, defs).open;
  let best = sideSnap(moving, remaining, defs, threshold);
  for (const a of ports(moving, defs).filter(p => !portIndices || portIndices.includes(p.index)))
    for (const b of targets) {
      if (!compatible(a, b) || Math.abs(a.heightMm - (b.heightMm || 0)) >= 0.15) continue;
      const distance = dist(a.position, b.position),
        turn = Math.abs(wrap(b.angle + 180 - a.angle));
      if (distance <= threshold && turn <= 65) {
        const joined = join(moving, defs[moving.definitionId], a.index, b),
          jp = ports(joined, defs)[a.index];
        if (!slotsMatch(jp, b, 0.1)) continue;
        const score = distance + turn * 0.3;
        if (!best || score < best.score) best = { kind: 'end', pose: joined, score, target: b };
      }
    }
  return best;
}
/** A piece's footprint as a polygon in its own coordinates. */
function outline(def: { parameters: SF.PieceParameters; geometry?: SF.PieceGeometry }): number[][] {
  if (def.geometry?.sampledOutline) return def.geometry.sampledOutline;
  const p = def.parameters;
  if (p.type === 'scenery' || p.type.startsWith('straight'))
    return [
      [0, 0],
      [p.lengthMm!, 0],
      [p.lengthMm!, p.widthMm],
      [0, p.widthMm],
    ];
  const n = Math.max(2, Math.ceil(p.angleDeg! / 1));
  return Array.from({ length: n + 1 }, (_, i) => G.pt(p.innerRadiusMm! + p.widthMm, rad((p.angleDeg! * i) / n))).concat(
    Array.from({ length: n + 1 }, (_, i) => G.pt(p.innerRadiusMm!, rad(p.angleDeg! * (1 - i / n))))
  );
}
/** [x, y, width, height] of the pieces, in millimetres. */
function bounds(items: SF.PlacedPiece[], defs: SF.Definitions): number[] {
  if (!items.length) return [0, 0, 1000, 700];
  const ps = items.flatMap(p => outline(defs[p.definitionId]).map(v => point(v, p)));
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const [x, y] of ps) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return [minX, minY, maxX - minX, maxY - minY];
}
// Apply the same rigid motion (including reflection) to an entire selection.
function repositionGroup(items: SF.PlacedPiece[], from: SF.Pose, to: SF.Pose): SF.PlacedPiece[] {
  const turn = rad(-from.angle),
    reflect = from.flip !== to.flip;
  return items.map(p => {
    const dx = p.x - from.x,
      dy = p.y - from.y;
    const local = [dx * Math.cos(turn) - dy * Math.sin(turn), dx * Math.sin(turn) + dy * Math.cos(turn)];
    const origin = point(local, { ...to, flip: reflect });
    return {
      ...p,
      x: origin[0],
      y: origin[1],
      angle: wrap(to.angle + (reflect ? -1 : 1) * (p.angle - from.angle)),
      flip: p.flip !== reflect,
    };
  });
}
// Test the actual sampled footprint, so selecting empty space inside a bend
// does not accidentally select that bend's rectangular bounding box.
function inSelectionBox(p: SF.PlacedPiece, def: SF.PieceDefinition, a: number[], b: number[]): boolean {
  const x0 = Math.min(a[0], b[0]),
    x1 = Math.max(a[0], b[0]),
    y0 = Math.min(a[1], b[1]),
    y1 = Math.max(a[1], b[1]);
  const polygon = outline(def).map(q => point(q, p)),
    corners = [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ];
  if (polygon.some(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1)) return true;
  const inside = ([x, y]: number[]) => {
    let hit = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const a = polygon[i],
        b = polygon[j];
      if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
    }
    return hit;
  };
  if (corners.some(inside)) return true;
  const cross = (a: number[], b: number[], c: number[]) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const intersects = (a: number[], b: number[], c: number[], d: number[]) =>
    Math.max(Math.min(a[0], b[0]), Math.min(c[0], d[0])) <= Math.min(Math.max(a[0], b[0]), Math.max(c[0], d[0])) &&
    Math.max(Math.min(a[1], b[1]), Math.min(c[1], d[1])) <= Math.min(Math.max(a[1], b[1]), Math.max(c[1], d[1])) &&
    cross(a, b, c) * cross(a, b, d) <= 0 &&
    cross(c, d, a) * cross(c, d, b) <= 0;
  return polygon.some((q, i) =>
    corners.some((c, j) => intersects(q, polygon[(i + 1) % polygon.length], c, corners[(j + 1) % 4]))
  );
}
/** Points along one lane of a placed piece, with distance d and curvature k. */
function samples(p: SF.PlacedPiece, def: SF.PieceDefinition, lane: number, reverse = false): RouteSample[] {
  const l = def.geometry.lanePaths[lane],
    s = l.segments[0];
  let list: RouteSample[];
  if (s.type === 'polyline')
    list = s.points.map((q, i) => ({ p: q, d: s.distancesMm[i], k: s.curvaturesPerMm[i] * (p.flip ? -1 : 1) }));
  else if (s.type === 'line')
    list = [
      { p: s.from, d: 0, k: 0 },
      { p: s.to, d: l.lengthMm, k: 0 },
    ];
  else {
    const n = Math.min(128, Math.max(2, Math.ceil(l.lengthMm / 12)));
    list = Array.from({ length: n + 1 }, (_, i) => {
      const a = rad(s.startAngleDeg + (s.sweepDeg * i) / n);
      return {
        p: [s.center[0] + s.radiusMm * Math.cos(a), s.center[1] + s.radiusMm * Math.sin(a)],
        d: (l.lengthMm * i) / n,
        k: (p.flip ? -1 : 1) / s.radiusMm,
      };
    });
  }
  list = list.map(q => ({ ...q, p: point(q.p, p) }));
  if (reverse) list = list.reverse().map(q => ({ ...q, d: l.lengthMm - q.d, k: -q.k }));
  return list;
}
/** A point along a lane: position p, distance d along it (mm) and curvature k (1/mm). */
export interface RouteSample {
  p: number[];
  d: number;
  k: number;
}
/** One part of a lane route: a lane of one placed piece, in driving order. */
export interface RouteSection {
  pieceId: string;
  laneIndex: number;
  reverse: boolean;
  startMm: number;
  lengthMm: number;
}
/** One lane's route round a closed circuit (routes()). */
export interface LaneRoute {
  id: string;
  lengthMm: number;
  sections: RouteSection[];
  /** Sampled points (not on FreeForm routes): at() uses them for a route given without segments. */
  points?: RouteSample[];
  /** World coordinates, one per section (worldSegments()); routes() always sets them. */
  segments: SF.LaneSegment[];
  /** Where the slots cross over: how many laps the route takes to come back to its start lane. */
  laps?: number;
}
/** The racing routes of a layout (routes()); routes is empty unless closed. */
export interface RouteNetwork {
  closed: boolean;
  openEnds: number;
  routes: LaneRoute[];
  reason: string;
}
/** The end across a piece from end i (the other end of its road), or -1 for a branch's own end. */
function across(def: SF.PieceDefinition, i: number): number {
  for (const [a, b] of def.geometry.through || [[0, 1]]) {
    if (a === i) return b;
    if (b === i) return a;
  }
  return -1;
}
/** The lane path that meets end `end` of a piece at its slot `slot`. */
function laneAt(def: SF.PieceDefinition, end: number, slot: number): number {
  const id = def.geometry.connectors[end]?.lanes[slot]?.pathId,
    i = def.geometry.lanePaths.findIndex(l => l.id === id);
  return i >= 0 ? i : slot;
}
/** Whether roads other than the loop remain, beyond the pit lanes hanging off it. */
function stray(roads: SF.PlacedPiece[], defs: SF.Definitions, net: Connections, seen: Set<string>): boolean {
  const onLoop = new Set([...seen].map(k => k.slice(0, k.lastIndexOf(':')))),
    side = new Set<string>(),
    queue: string[] = [];
  // Pit lanes: whatever hangs off a branch end of a piece on the loop, up to the loop again.
  for (const q of net.all)
    if (q.branch && onLoop.has(q.pieceId)) {
      const to = net.links.get(q.pieceId + ':' + q.index)?.pieceId;
      if (to && !onLoop.has(to)) queue.push(to);
    }
  while (queue.length) {
    const id = queue.pop()!;
    if (side.has(id)) continue;
    side.add(id);
    for (const q of net.all)
      if (q.pieceId === id) {
        const to = net.links.get(id + ':' + q.index)?.pieceId;
        if (to && !onLoop.has(to) && !side.has(to)) queue.push(to);
      }
  }
  return roads.some(
    p =>
      !side.has(p.id) &&
      (defs[p.definitionId].geometry.through || [[0, 1]]).some(
        ([a, b]: number[]) => !seen.has(p.id + ':' + Math.min(a, b))
      )
  );
}
function routes(items: SF.PlacedPiece[], defs: SF.Definitions): RouteNetwork {
  if (items.some(p => defs[p.definitionId].parameters.foldOverride))
    return {
      closed: false,
      openEnds: connections(items, defs).open.length,
      routes: [],
      reason:
        'Planning-only fold overrides are present. Repair them and turn off the override to calculate racing routes.',
    };
  const free = items.filter(p => defs[p.definitionId].parameters.type === 'freeform');
  if (free.length) {
    const p = free[0],
      d = defs[p.definitionId],
      g = d.geometry;
    if (items.length !== 1 || !g.closed)
      return {
        closed: false,
        openEnds: d.parameters.freeform!.closed ? 0 : 2,
        routes: [],
        reason:
          items.length !== 1
            ? 'FreeForm uses one whole circuit per design.'
            : g.issues[0]?.message || 'Close the FreeForm reference loop.',
      };
    const routes = g.lanePaths.map((lane, i) => {
      const route = {
        id: lane.id,
        lengthMm: lane.lengthMm,
        sections: [{ pieceId: p.id, laneIndex: i, reverse: false, startMm: 0, lengthMm: lane.lengthMm }],
      } as LaneRoute; // segments are set next
      route.segments = worldSegments(route, items, defs);
      return route;
    });
    return { closed: true, openEnds: 0, routes, reason: 'Closed FreeForm circuit' };
  }
  const roads = items.filter(p => defs[p.definitionId].geometry.connectors.length >= 2),
    net = connections(roads, defs),
    // A pit lane branch left open does not stop the lap; it is still shown as an open end.
    open = net.open.filter(q => !q.branch);
  if (!roads.length || open.length || net.ambiguous.size)
    return {
      closed: false,
      openEnds: net.open.length,
      routes: [],
      reason: roads.length ? 'Connect every road end to preview a closed circuit.' : 'Add road pieces to begin.',
    };
  const byId = Object.fromEntries(roads.map(p => [p.id, p])),
    start = roads[0],
    order: { p: SF.PlacedPiece; entry: number; exit: number }[] = [],
    seen = new Set<string>();
  // Round the loop from the first piece's first end. A crossing is passed once on each of its roads.
  let cur = start,
    entry = 0;
  for (;;) {
    const exit = across(defs[cur.definitionId], entry);
    if (exit < 0) return { closed: false, openEnds: 0, routes: [], reason: 'The loop runs into a pit lane branch.' };
    const key = cur.id + ':' + Math.min(entry, exit);
    if (seen.has(key)) break;
    seen.add(key);
    order.push({ p: cur, entry, exit });
    const next = net.links.get(cur.id + ':' + exit);
    if (!next) return { closed: false, openEnds: 1, routes: [], reason: 'Unconnected road end.' };
    cur = byId[next.pieceId];
    entry = next.index;
  }
  if (cur.id !== start.id || entry !== 0 || stray(roads, defs, net, seen))
    return {
      closed: false,
      openEnds: 0,
      routes: [],
      reason: 'Use one connected circuit for preview; separate loops are present.',
    };
  const first = ports(start, defs)[0],
    result: LaneRoute[] = [];
  for (let slot = 0; slot < first.lanes.length; slot++) {
    const startLane = laneAt(defs[start.definitionId], 0, slot);
    let lane = startLane,
      total = 0,
      laps = 0,
      list: RouteSample[] = [],
      sections: RouteSection[] = [];
    // Where the slots cross over, a lane comes back to its start only after more than one lap.
    do {
      for (let i = 0; i < order.length; i++) {
        const { p, entry, exit } = order[i],
          def = defs[p.definitionId],
          reverse = entry > exit,
          part = samples(p, def, lane, reverse),
          len = def.geometry.lanePaths[lane].lengthMm;
        sections.push({ pieceId: p.id, laneIndex: lane, reverse, startMm: total, lengthMm: len });
        list.push(...part.map(q => ({ ...q, d: q.d + total })));
        total += len;
        const end = part.at(-1)!.p,
          next = order[(i + 1) % order.length],
          nextPorts = ports(next.p, defs)[next.entry],
          out = ports(p, defs)[exit],
          at = nextPorts.lanes.findIndex(l => dist(l, end) < 0.2);
        // Only a joint closed by hand may have its slots apart.
        const slotAt =
          at < 0 && dist(out.position, nextPorts.position) > 0.15
            ? laneAcross(
                out,
                nextPorts,
                Math.max(
                  0,
                  out.lanes.findIndex(l => dist(l, end) < 0.2)
                )
              )
            : at;
        if (slotAt < 0)
          return { closed: false, openEnds: 0, routes: [], reason: 'Slot positions do not match at a connection.' };
        lane = laneAt(defs[next.p.definitionId], next.entry, slotAt);
      }
      laps++;
    } while (lane !== startLane && laps < 8);
    if (lane !== startLane)
      return { closed: false, openEnds: 0, routes: [], reason: 'The lanes do not come back to where they started.' };
    const route = {
      id: 'lane-' + (slot + 1),
      lengthMm: total,
      points: list,
      sections,
      ...(laps > 1 ? { laps } : {}),
    } as LaneRoute; // segments are set next
    route.segments = worldSegments(route, items, defs);
    result.push(route);
  }
  return { closed: true, openEnds: 0, routes: result, reason: 'One closed circuit' };
}
/** Where a car is at distance d along a route; heading in degrees, curvature in 1/mm. */
export interface RoutePoint {
  x: number;
  y: number;
  heading: number;
  curvature: number;
}
function at(route: LaneRoute, d: number): RoutePoint {
  d = ((d % route.lengthMm) + route.lengthMm) % route.lengthMm;
  if (route.segments) {
    const sections = route.sections;
    let lo = 0,
      hi = sections.length;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (sections[mid].startMm <= d) lo = mid;
      else hi = mid;
    }
    const segment = route.segments[lo],
      fraction = (d - sections[lo].startMm) / sections[lo].lengthMm;
    if (segment.type === 'polyline')
      return R.Spline.at(segment as Parameters<typeof R.Spline.at>[0], d - sections[lo].startMm);
    if (segment.type === 'line')
      return {
        x: segment.from[0] + (segment.to[0] - segment.from[0]) * fraction,
        y: segment.from[1] + (segment.to[1] - segment.from[1]) * fraction,
        heading: deg(Math.atan2(segment.to[1] - segment.from[1], segment.to[0] - segment.from[0])),
        curvature: 0,
      };
    const angle = segment.startAngleDeg + segment.sweepDeg * fraction;
    return {
      x: segment.center[0] + segment.radiusMm * Math.cos(rad(angle)),
      y: segment.center[1] + segment.radiusMm * Math.sin(rad(angle)),
      heading: angle + (segment.sweepDeg > 0 ? 90 : -90),
      curvature: Math.sign(segment.sweepDeg) / segment.radiusMm,
    };
  }
  const ps = route.points!; // a route given without segments has points
  let lo = 0,
    hi = ps.length - 1;
  while (lo + 1 < hi) {
    const m = (lo + hi) >> 1;
    if (ps[m].d <= d) lo = m;
    else hi = m;
  }
  while (hi < ps.length - 1 && ps[hi].d <= ps[lo].d) hi++;
  const a = ps[lo],
    b = ps[hi],
    f = (d - a.d) / (b.d - a.d || 1);
  return {
    x: a.p[0] + (b.p[0] - a.p[0]) * f,
    y: a.p[1] + (b.p[1] - a.p[1]) * f,
    heading: deg(Math.atan2(b.p[1] - a.p[1], b.p[0] - a.p[0])),
    curvature: a.k,
  };
}
const presets = {
  Relaxed: { speed: 800, acceleration: 700, brake: 1300, corner: 0.48, drift: 5 },
  Balanced: { speed: 1200, acceleration: 1300, brake: 2200, corner: 0.57, drift: 10 },
  Aggressive: { speed: 1800, acceleration: 2200, brake: 3200, corner: 0.68, drift: 16 },
};
/** How a car drives: top speed (mm/s), acceleration and braking (mm/s²), cornering grip and drift. */
export type DriveProfile = typeof presets.Balanced;
/** Speed (mm/s) by distance along the route, for a driving profile. */
function speedPlan(route: LaneRoute, profile: DriveProfile): (d: number) => number {
  const count = Math.min(20000, Math.max(40, Math.ceil(route.lengthMm / 15))),
    ds = route.lengthMm / count;
  const speeds = Array.from({ length: count }, (_, i) => {
    const k = Math.abs(at(route, i * ds).curvature);
    return k ? Math.min(profile.speed, profile.speed * profile.corner * Math.sqrt(1 / k / 350)) : profile.speed;
  });
  for (let pass = 0; pass < 5; pass++) {
    for (let i = count * 2 - 1; i >= 0; i--) {
      const j = i % count;
      speeds[j] = Math.min(speeds[j], Math.sqrt(speeds[(j + 1) % count] ** 2 + 2 * profile.brake * ds));
    }
    for (let i = 0; i < count * 2; i++) {
      const j = i % count;
      speeds[j] = Math.min(speeds[j], Math.sqrt(speeds[(j + count - 1) % count] ** 2 + 2 * profile.acceleration * ds));
    }
  }
  return d => {
    const u = ((((d / route.lengthMm) % 1) + 1) % 1) * count,
      i = Math.floor(u),
      f = u - i;
    return Math.sqrt(speeds[i] ** 2 * (1 - f) + speeds[(i + 1) % count] ** 2 * f);
  };
}
// Lap time for one lane from a speed plan (mm/s by distance): the sum of distance over speed.
// It is as realistic as the Tune profile it comes from.
function lapTime(
  plan: (d: number) => number,
  lengthMm: number,
  stepMm = 10
): { seconds: number; averageMmS: number; topMmS: number; slowestMmS: number } | null {
  if (!(lengthMm > 0) || typeof plan !== 'function') return null;
  const n = Math.min(50000, Math.max(50, Math.ceil(lengthMm / stepMm))),
    ds = lengthMm / n;
  let seconds = 0,
    top = 0,
    slowest = Infinity;
  for (let i = 0; i < n; i++) {
    const v = plan((i + 0.5) * ds);
    if (!(v > 0) || !Number.isFinite(v)) return null;
    seconds += ds / v;
    top = Math.max(top, v);
    slowest = Math.min(slowest, v);
  }
  return { seconds, averageMmS: lengthMm / seconds, topMmS: top, slowestMmS: slowest };
}
// Older versions placed some pieces as pictures ("reference" pieces) instead of real track. Loading a
// layout turns each into the catalogue piece it showed, centred where its picture was; useCatalogue()
// supplies the catalogue. Without it (or without a match), the picture's own shape is kept as a piece.
let catalogueLookup: ((d: { family: string; sku: string; name: string }) => SF.PieceDefinition | null) | null = null;
function useCatalogue(lookup: typeof catalogueLookup): void {
  catalogueLookup = lookup;
}
/** Where an upgraded picture's middle was (its own coordinates), and whether it was drawn turned round. */
const legacy = new WeakMap<SF.PieceDefinition, { centre: number[]; turn: number }>();
// any: an untrusted "reference" definition from an older saved layout, read field by field here
function upgradeReference(raw: any): SF.PieceDefinition {
  const p = raw.parameters,
    L = Number(p.lengthMm) > 0 ? Number(p.lengthMm) : 350,
    W = Number(p.widthMm) > 0 ? Number(p.widthMm) : 200,
    plan = p.planning && typeof p.planning === 'object' ? p.planning : null,
    family = typeof raw.family === 'string' ? raw.family : 'custom',
    found = catalogueLookup?.({ family, sku: String(raw.sku || ''), name: String(raw.name || '').trim() }) || null;
  let parameters: SF.PieceParameters;
  if (found) parameters = structuredClone(found.parameters);
  else if (plan?.type === 'curve' && plan.innerRadiusMm > 0 && plan.angleDeg > 0 && plan.widthMm > 0)
    parameters = {
      type: 'curve',
      innerRadiusMm: plan.innerRadiusMm,
      angleDeg: Math.min(180, plan.angleDeg),
      widthMm: plan.widthMm,
      laneCount: 2,
      laneSpacingMm: plan.widthMm / 2,
    };
  else if (plan?.type === 'straight' && plan.lengthMm > 0 && plan.widthMm > 0)
    parameters = {
      type: 'straight',
      lengthMm: plan.lengthMm,
      widthMm: plan.widthMm,
      laneCount: 2,
      laneSpacingMm: plan.widthMm / 2,
    };
  else parameters = { type: 'scenery', lengthMm: L, widthMm: W };
  const def = validateDefinition({
    id: raw.id,
    name: found?.name || raw.name,
    sku: found?.sku ?? raw.sku,
    pack: found?.pack ?? raw.pack,
    family: found?.family ?? family,
    color: found?.color ?? raw.color,
    status: 'nominal',
    mirror: found ? found.mirror : raw.mirror !== false && !plan?.reflectX,
    parameters,
  });
  // A picture drawn reflected shows a left-hand curve turned half round from the catalogue's.
  legacy.set(def, { centre: [L / 2, W / 2], turn: found && plan?.reflectX ? 180 : 0 });
  return def;
}
/** A placed piece of an upgraded picture, moved so the new piece sits where the picture was. */
function upgradedPose(p: SF.PlacedPiece, def: SF.PieceDefinition): SF.PlacedPiece {
  const was = legacy.get(def);
  if (!was) return p;
  const centre = point(was.centre, p),
    b = def.geometry.boundsMm,
    moved = { ...p, x: 0, y: 0, angle: wrap(p.angle + was.turn), flip: !!def.mirror && p.flip },
    at = point([b[0] + b[2] / 2, b[1] + b[3] / 2], moved);
  return { ...moved, x: centre[0] - at[0], y: centre[1] - at[1] };
}
// any: untrusted piece definition from a file, pack or storage, checked field by field here
function validateDefinition(raw: any): SF.PieceDefinition {
  if (raw && raw.mirror !== undefined && typeof raw.mirror !== 'boolean')
    throw Error('Piece reflection support must be true or false.');
  if (raw && raw.family !== undefined && (typeof raw.family !== 'string' || !/^[-\w:.]{1,100}$/.test(raw.family)))
    throw Error('Invalid connector family.');
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !/^[-\w:.]{1,100}$/.test(raw.id))
    throw Error('A piece needs a valid unique ID.');
  if (typeof raw.name !== 'string' || !raw.name.trim() || raw.name.length > 100)
    throw Error('Piece names must be 1–100 characters.');
  const p = raw.parameters;
  if (p?.type === 'freeform') {
    if (
      Object.keys(p).some(k => !['type', 'freeform', 'routed', 'widthMm', 'laneOffsetsMm'].includes(k)) ||
      p.routed?.constructionMode !== 'table'
    )
      throw Error('FreeForm needs its supported tabletop authoring parameters.');
    const d = FF.definition(p.freeform, p.routed, raw.id, raw.name.trim());
    if (
      !Number.isFinite(p.widthMm) ||
      Math.abs(p.widthMm - d.parameters.widthMm) > 1e-6 ||
      !Array.isArray(p.laneOffsetsMm) ||
      p.laneOffsetsMm.length !== d.parameters.laneOffsetsMm!.length ||
      p.laneOffsetsMm.some(
        (v: number, i: number) => !Number.isFinite(v) || Math.abs(v - d.parameters.laneOffsetsMm![i]) > 1e-6
      )
    )
      throw Error('FreeForm slot offsets disagree with its construction profile.');
    return { ...d, color: /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : d.color, mirror: raw.mirror !== false };
  }
  if (p?.type === 'reference') return upgradeReference(raw);
  if (
    !p ||
    Array.isArray(p) ||
    typeof p !== 'object' ||
    !['straight', 'curve', 'routed-spline', 'straight-border', 'curve-border', 'track', 'scenery'].includes(p.type)
  )
    throw Error('Only straight, curve, border, track and trackside templates are supported.');
  for (const v of Object.values(p))
    if (typeof v === 'number' && (!Number.isFinite(v) || Math.abs(v) > 10000))
      throw Error('Dimensions must be finite and no larger than 10,000 mm.');
  if (p.laneCount > 8) throw Error('At most 8 lanes are supported.');
  if (p.type === 'routed-spline' && !p.routed) throw Error('Flowing curves need a routed profile.');
  if (p.type === 'track') return validateTrack(raw, p);
  for (const key of [
    'widthMm',
    ...(p.type === 'routed-spline'
      ? []
      : p.type === 'scenery' || p.type.startsWith('straight')
        ? ['lengthMm']
        : ['innerRadiusMm', 'angleDeg']),
  ])
    if (!Number.isFinite(p[key]) || p[key] < 0.01 || p[key] > 10000)
      throw Error(key + ' must be between 0.01 and 10,000.');
  const clean: SF.PieceParameters = { type: p.type, widthMm: p.widthMm };
  if (p.foldOverride !== undefined) {
    if (p.foldOverride !== true || p.type !== 'routed-spline' || !p.routed)
      throw Error('Fold override is supported only as true on a flowing routed planning piece.');
    clean.foldOverride = true;
  }
  if (p.squeeze !== undefined) {
    if (p.type !== 'routed-spline' || !p.routed) throw Error('Squeeze is only supported on flowing routed sections.');
    clean.squeeze = R.Spline.squeezeSettings(p.squeeze, R.settings(p.routed));
  }
  if (p.type === 'routed-spline') clean.controlPointsMm = R.Spline.curve(p.controlPointsMm);
  else if (p.type === 'scenery' || p.type.startsWith('straight')) clean.lengthMm = p.lengthMm;
  else {
    clean.innerRadiusMm = p.innerRadiusMm;
    clean.angleDeg = p.angleDeg;
  }
  if (p.type === 'scenery') {
  } else if (p.type.endsWith('border')) {
    clean.side = p.side;
    if (p.taper !== undefined) clean.taper = p.taper;
    if (p.narrowMm !== undefined) clean.narrowMm = p.narrowMm;
  } else if (p.laneOffsetsMm !== undefined) {
    if (!Array.isArray(p.laneOffsetsMm)) throw Error('Invalid lane offsets.');
    if (p.laneSpacingMm !== undefined || (p.laneCount !== undefined && p.laneCount !== p.laneOffsetsMm.length))
      throw Error('Use explicit lane offsets or uniform lane spacing, without conflicting lane counts.');
    if (!Array.isArray(p.laneOffsetsMm) || p.laneOffsetsMm.length > 8) throw Error('Invalid lane offsets.');
    clean.laneOffsetsMm = [...p.laneOffsetsMm];
  } else {
    clean.laneCount = p.laneCount;
    clean.laneSpacingMm = p.laneSpacingMm;
  }
  if (
    !['scenery', 'straight-border', 'curve-border'].includes(clean.type) &&
    !clean.laneOffsetsMm && // without a lane count this is NaN, not a throw; G.derive() reports it
    (clean.laneCount! - 1) * (clean.laneSpacingMm || 0) >= clean.widthMm
  )
    throw Error('The slots must fit inside the road. Reduce slot spacing or increase surface width.');
  if (p.laneChange !== undefined) {
    clean.laneChange = p.laneChange;
    clean.switchStartMm = p.switchStartMm;
    clean.switchEndMm = p.switchEndMm;
    if (p.switchEaseMm !== undefined) clean.switchEaseMm = p.switchEaseMm;
  }
  if (['straight', 'curve'].includes(p.type)) {
    if (p.laneRoutes !== undefined) {
      if (p.laneChange !== undefined) throw Error('A lane changer keeps its slots in place.');
      clean.laneRoutes = numbers(p.laneRoutes, 3) as number[][][];
    }
    if (p.slotless !== undefined) {
      if (p.slotless !== true) throw Error('Slotless must be true when set.');
      clean.slotless = true;
    }
    if (p.endFamily !== undefined || p.endWidthMm !== undefined) {
      if (typeof p.endFamily !== 'string' || !/^[-\w:.]{1,100}$/.test(p.endFamily) || !Number.isFinite(p.endWidthMm))
        throw Error('An adapter needs the track system and width of its far end.');
      clean.endFamily = p.endFamily;
      clean.endWidthMm = p.endWidthMm;
    }
  }
  Object.assign(clean, looks(p));
  if (p.laneAdjustment !== undefined) clean.laneAdjustment = PL.settings(p.laneAdjustment, p);
  if (p.routed !== undefined) clean.routed = R.validateParameters({ ...clean, routed: p.routed });
  const geometry = clean.routed
    ? R.geometry(clean)
    : clean.laneAdjustment
      ? PL.geometry(clean, raw.family)
      : G.derive(clean);
  return finish(raw, clean, geometry);
}
/** Markings and housings a piece may carry (detail, label, box, tint), checked. */
// any: untrusted parameters, read field by field here
function looks(p: any): Partial<SF.PieceParameters> {
  const out: Partial<SF.PieceParameters> = {};
  if (p.detail !== undefined) {
    if (!(D.DETAILS as readonly string[]).includes(p.detail)) throw Error('Unknown piece marking.');
    out.detail = p.detail;
  }
  if (p.label !== undefined) {
    if (typeof p.label !== 'string' || p.label.length > 24) throw Error('Labels are at most 24 characters.');
    out.label = p.label;
  }
  if (p.tint !== undefined) {
    if (!/^#[0-9a-f]{6}$/i.test(p.tint)) throw Error('Invalid colour.');
    out.tint = p.tint;
  }
  if (p.box !== undefined) {
    const box = numbers(p.box, 1) as number[];
    if (box.length !== 4 || box[2] <= 0 || box[3] <= 0) throw Error('Invalid housing.');
    out.box = box;
  }
  return out;
}
/** A copy of nested arrays of finite numbers, depth levels deep (checked). */
function numbers(v: unknown, depth: number): unknown[] {
  if (!Array.isArray(v) || v.length > 128) throw Error('Invalid list of numbers.');
  return v.map(x => {
    if (depth > 1) return numbers(x, depth - 1);
    if (typeof x !== 'number' || !Number.isFinite(x) || Math.abs(x) > 100000) throw Error('Invalid number.');
    return x;
  });
}
// any: untrusted track-type parameters (roads, branches, outline), copied field by field here
function validateTrack(raw: any, p: any): SF.PieceDefinition {
  if (!Array.isArray(p.roads) || !p.roads.length || p.roads.length > 4)
    throw Error('A track piece needs 1 to 4 roads.');
  // any: one untrusted road of a track piece
  const roads = p.roads.map((r: any) => {
    const road: SF.PieceParameters = {
      type: 'road',
      x: r.x,
      y: r.y,
      angleDeg: r.angleDeg,
      widthMm: r.widthMm,
      parts: numbers(r.parts, 2) as number[][],
    };
    if (r.laneOffsetsMm !== undefined) road.laneOffsetsMm = numbers(r.laneOffsetsMm, 1) as number[];
    else {
      road.laneCount = r.laneCount;
      if (r.laneSpacingMm !== undefined) road.laneSpacingMm = r.laneSpacingMm;
    }
    if (r.laneRoutes !== undefined) road.laneRoutes = numbers(r.laneRoutes, 3) as number[][][];
    if (r.changes !== undefined) road.changes = numbers(r.changes, 2) as number[][];
    if (r.slotless !== undefined) {
      if (r.slotless !== true) throw Error('Slotless must be true when set.');
      road.slotless = true;
    }
    const { type: _type, ...rest } = road;
    return rest;
  });
  // any: one untrusted branch of a track piece
  const spurs =
    p.spurs === undefined
      ? undefined
      : (Array.isArray(p.spurs) ? p.spurs.slice(0, 4) : null)?.map((b: any) => ({
          road: b.road,
          lane: b.lane,
          at: b.at,
          end: numbers(b.end, 1),
          widthMm: b.widthMm,
        }));
  if (p.spurs !== undefined && !spurs) throw Error('Invalid branches.');
  const clean: SF.PieceParameters = {
    type: 'track',
    widthMm: roads[0]?.widthMm,
    roads,
    ...(spurs ? { spurs } : {}),
    ...(p.outline !== undefined ? { outline: numbers(p.outline, 2) as number[][] } : {}),
    ...looks(p),
  };
  return finish(raw, clean, G.derive(clean));
}
/** The checked definition around its parameters and geometry. */
// any: the untrusted definition the parameters came from
function finish(raw: any, clean: SF.PieceParameters, geometry: SF.PieceGeometry): SF.PieceDefinition {
  const family = typeof raw.family === 'string' && /^[-\w:.]{1,100}$/.test(raw.family) ? raw.family : 'custom';
  return {
    id: raw.id,
    name: raw.name.trim(),
    pack: typeof raw.pack === 'string' ? raw.pack.slice(0, 100) : 'Custom',
    family,
    parameters: clean,
    geometry,
    color: /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : '#343a40',
    status: raw.status === 'nominal' ? 'nominal' : 'user-defined',
    sku: typeof raw.sku === 'string' ? raw.sku.slice(0, 80) : '',
    mirror: raw.mirror !== false,
  };
}
// Optional editor-only space reference; it never participates in road geometry.
/** The available-space guide or table outline (validateSpaceGuide()), in millimetres. */
export interface SpaceGuide {
  x: number;
  y: number;
  lengthMm: number;
  widthMm: number;
  /** Always set on a validated guide; guides built in code may leave it out. */
  locked?: boolean;
  /** Set for a table; a plain guide leaves it out. */
  kind?: 'table';
  shape?: SF.TableShape;
}
// any: untrusted space guide from a saved or imported layout, checked field by field here
function validateSpaceGuide(raw: any): SpaceGuide | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid available-space guide.');
  for (const k of ['x', 'y'])
    if (!Number.isFinite(raw[k]) || Math.abs(raw[k]) > 1000000)
      throw Error('Guide coordinates must be within ±1,000,000 mm.');
  for (const k of ['lengthMm', 'widthMm'])
    if (!Number.isFinite(raw[k]) || raw[k] < 10 || raw[k] > 50000)
      throw Error('Guide length and width must be between 10 and 50,000 mm.');
  if (typeof raw.locked !== 'boolean') throw Error('Guide lock must be true or false.');
  if (raw.kind !== undefined && !['table', 'guide'].includes(raw.kind)) throw Error('Invalid guide kind.');
  return {
    x: raw.x,
    y: raw.y,
    lengthMm: raw.lengthMm,
    widthMm: raw.widthMm,
    locked: raw.locked,
    ...(raw.kind === 'table' ? { kind: 'table' } : {}),
    ...(raw.shape !== undefined ? { shape: R.Table.shape(raw.shape, raw.lengthMm, raw.widthMm) } : {}),
  };
}
function resizeSpaceGuide(raw: unknown, dx: number, dy: number, proportional = false): SpaceGuide {
  const g = validateSpaceGuide(raw);
  if (!g) throw Error('Add a space guide first.');
  if (g.locked) return g;
  if (proportional) {
    const minimum =
      g.shape?.type === 'boards'
        ? Math.max(...g.shape.boards!.flatMap(b => [10 / b.lengthMm, 10 / b.widthMm]))
        : g.shape
          ? Math.max(
              10 / g.shape.cutoutLengthMm!,
              10 / g.shape.cutoutWidthMm!,
              10 / (g.lengthMm - g.shape.cutoutLengthMm!),
              10 / (g.widthMm - g.shape.cutoutWidthMm!)
            )
          : 10 / Math.min(g.lengthMm, g.widthMm);
    const factor = Math.max(
      minimum,
      Math.min(
        50000 / Math.max(g.lengthMm, g.widthMm),
        1 + (Math.abs(dx / g.lengthMm) >= Math.abs(dy / g.widthMm) ? dx / g.lengthMm : dy / g.widthMm)
      )
    );
    return validateSpaceGuide(R.Table.resized(g, g.lengthMm * factor, g.widthMm * factor))!;
  }
  return validateSpaceGuide(
    R.Table.resized(g, Math.max(10, Math.min(50000, g.lengthMm + dx)), Math.max(10, Math.min(50000, g.widthMm + dy)))
  )!;
}
function moveSpaceGuide(raw: unknown, dx: number, dy: number): SpaceGuide {
  const g = validateSpaceGuide(raw);
  if (!g) throw Error('Add a space guide first.');
  return g.locked
    ? g
    : validateSpaceGuide({
        ...g,
        x: Math.max(-1000000, Math.min(1000000, g.x + dx)),
        y: Math.max(-1000000, Math.min(1000000, g.y + dy)),
      })!;
}
/** A layout checked by validateLayout(). */
export interface ValidLayout {
  workspace?: {
    planning?: ReturnType<typeof PD.validate>;
    spaceGuide?: SpaceGuide;
    routed?: ReturnType<typeof R.workspace>;
    previewCar?: ReturnType<typeof PC.settings>;
    power?: SF.PowerData;
  };
  title: string;
  pieces: SF.PlacedPiece[];
  definitions: Record<string, SF.PieceDefinition>;
  profile: DriveProfile;
}
// any: untrusted layout JSON from a file or storage, checked field by field here
function validateLayout(raw: any): ValidLayout {
  if (raw?.format !== 'slotforge.layout' || raw.version !== 1) throw Error('Choose a SlotForge v1 layout JSON file.');
  if (
    !Array.isArray(raw.definitions) ||
    raw.definitions.length > MAX_PIECES ||
    !Array.isArray(raw.pieces) ||
    raw.pieces.length > MAX_PIECES
  )
    throw Error(`Layouts support up to ${MAX_PIECES} pieces and definitions.`);
  const defs: Record<string, SF.PieceDefinition> = Object.create(null);
  for (const d of raw.definitions) {
    const def = validateDefinition(d);
    if (defs[def.id]) throw Error('Duplicate definition ID.');
    defs[def.id] = def;
  }
  const ids = new Set<string>();
  // any: untrusted placed piece, checked here
  const pieces: SF.PlacedPiece[] = raw.pieces.map((p: any): SF.PlacedPiece => {
    if (!p || typeof p !== 'object' || typeof p.definitionId !== 'string') throw Error('Invalid placed piece.');
    if (!defs[p.definitionId]) throw Error('A placed piece has no embedded definition.');
    if (typeof p.id !== 'string' || ids.has(p.id) || !/^[\w-]{1,100}$/.test(p.id))
      throw Error('Invalid or duplicate placement ID.');
    ids.add(p.id);
    if (p.flip !== undefined && typeof p.flip !== 'boolean') throw Error('Reflection must be true or false.');
    if (p.flip && !defs[p.definitionId].mirror && !legacy.has(defs[p.definitionId]))
      throw Error('This definition does not support reflection.');
    for (const k of ['x', 'y', 'angle'])
      if (!Number.isFinite(p[k]) || Math.abs(p[k]) > 1000000) throw Error('Invalid placement coordinates.');
    if (p.locked !== undefined && typeof p.locked !== 'boolean') throw Error('Invalid piece lock.');
    if (p.groupId !== undefined && (typeof p.groupId !== 'string' || !/^[-\w]{1,100}$/.test(p.groupId)))
      throw Error('Invalid piece group.');
    return upgradedPose(
      {
        ...(p.locked ? { locked: true } : {}),
        ...(p.groupId ? { groupId: p.groupId } : {}),
        id: p.id,
        definitionId: p.definitionId,
        x: p.x,
        y: p.y,
        angle: wrap(p.angle),
        flip: !!p.flip,
        ...(p.elevation !== undefined ? { elevation: H.settings(p.elevation) } : {}),
      },
      defs[p.definitionId]
    );
  });
  // Joints closed by hand travel in the workspace: the pieces themselves are what other apps read.
  if (raw.workspace?.joints !== undefined || raw.pieces.some((p: { joins?: unknown }) => p?.joins !== undefined)) {
    const joints = [
      ...(Array.isArray(raw.workspace?.joints) ? raw.workspace.joints : []),
      ...raw.pieces.flatMap((p: { id: string; joins?: unknown }) =>
        Array.isArray(p.joins) ? p.joins.map((j: object) => ({ ...j, from: p.id })) : []
      ),
    ];
    const seen = new Set<string>();
    for (const j of joints.slice(0, MAX_PIECES)) {
      const p = pieces.find(q => q.id === j?.from),
        end = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 8;
      if (!p || !ids.has(j.to) || j.to === j.from || !end(j.index) || !end(j.toIndex)) continue;
      const mark = [j.from, j.index, j.to, j.toIndex].join();
      if (seen.has(mark)) continue;
      seen.add(mark);
      (p as SF.PlacedPiece).joins = [
        ...((p as SF.PlacedPiece).joins || []),
        { index: j.index, to: j.to, toIndex: j.toIndex },
      ];
    }
  }
  if (pieces.some(p => p.elevation && defs[p.definitionId].parameters.type === 'freeform'))
    throw Error('Set FreeForm heights on its anchors.');
  if (pieces.some(p => defs[p.definitionId].parameters.type === 'freeform') && pieces.length !== 1)
    throw Error('A FreeForm design contains one complete circuit. Create a separate design for track pieces.');
  const profile: DriveProfile = { ...presets.Balanced };
  for (const [k, limits] of Object.entries({
    speed: [200, 3000],
    acceleration: [100, 4000],
    brake: [100, 5000],
    corner: [0.2, 0.95],
    drift: [0, 30],
  })) {
    const v = raw.profile?.[k];
    if (Number.isFinite(v)) profile[k as keyof DriveProfile] = Math.max(limits[0], Math.min(limits[1], v));
  }
  if (
    raw.workspace !== undefined &&
    (!raw.workspace || typeof raw.workspace !== 'object' || Array.isArray(raw.workspace))
  )
    throw Error('Invalid workspace metadata.');
  const guide = validateSpaceGuide(raw.workspace?.spaceGuide),
    routed = raw.workspace?.routed === undefined ? null : R.workspace(raw.workspace.routed);
  const previewCar = raw.workspace?.previewCar === undefined ? null : PC.settings(raw.workspace.previewCar);
  const planning = raw.workspace?.planning === undefined ? null : PD.validate(raw.workspace.planning);
  // Power taps belong to pieces of this layout; feeds and readings of removed pieces are dropped.
  const power =
    raw.workspace?.power === undefined
      ? null
      : PW.prune(
          PW.settings(raw.workspace.power),
          pieces.map(p => p.id)
        );
  return {
    ...(guide || routed || previewCar || planning || (power && PW.used(power))
      ? {
          workspace: {
            ...(planning ? { planning } : {}),
            ...(guide ? { spaceGuide: guide } : {}),
            ...(routed ? { routed } : {}),
            ...(previewCar ? { previewCar } : {}),
            ...(power && PW.used(power) ? { power } : {}),
          },
        }
      : {}),
    title: typeof raw.title === 'string' ? raw.title.slice(0, 100) : 'Imported circuit',
    pieces,
    definitions: defs,
    profile,
  };
}

/** Incoming definitions to add to existing ones: ids that clash with a different piece are renamed, and pieces follow. */
function mergeDefinitions(
  incoming: SF.Definitions,
  pieces: SF.PlacedPiece[],
  existing: SF.Definitions
): { definitions: SF.Definitions; pieces: SF.PlacedPiece[] } {
  const additions: SF.Definitions = Object.create(null),
    remap = new Map<string, string>();
  // Keys in a fixed order: a saved piece whose parameters list the same values in another order (as
  // validateDefinition writes them) is still the catalogue piece, not a new imported copy.
  const sortedJSON = (v: unknown) =>
    JSON.stringify(v, (_key, x) =>
      x && typeof x === 'object' && !Array.isArray(x)
        ? Object.fromEntries(
            Object.keys(x)
              .sort()
              .map(k => [k, (x as Record<string, unknown>)[k]])
          )
        : x
    );
  const signature = (d: SF.PieceDefinition) =>
    d.parameters.type === 'freeform'
      ? sortedJSON([d.name, d.parameters, d.color, d.mirror !== false])
      : sortedJSON([
          d.name,
          d.sku || '',
          d.pack,
          d.family,
          d.color,
          d.status,
          d.mirror !== false,
          G.resolve(d.parameters),
        ]);
  for (const d of Object.values(incoming)) {
    const old = existing[d.id];
    let id = d.id;
    if (old && signature(old) !== signature(d))
      do {
        id = 'import:' + uid();
      } while (existing[id] || incoming[id] || additions[id]);
    remap.set(d.id, id);
    if (!old || id !== d.id) additions[id] = { ...d, id };
  }
  return {
    definitions: additions,
    pieces: pieces.map(p => ({ ...p, definitionId: remap.get(p.definitionId) || p.definitionId })),
  };
}
// Plan border placement without changing the layout. Smaller compatible border
// segments can tile one road edge (for example two 22.5° borders on a 45° road).
// Keep an edge continuous across connectors. In a closed circuit, winding
// determines the inside; open chains inherit the side of a connected bend.
function borderSideMap(
  items: SF.PlacedPiece[],
  defs: SF.Definitions
): { inside: Map<string, boolean>; fallback: boolean } {
  const roads = items
      .filter(p => defs[p.definitionId].geometry.connectors.length === 2)
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    byId = new Map<string, SF.PlacedPiece>(roads.map(p => [p.id, p])),
    net = connections(roads, defs),
    seen = new Set<string>(),
    inside = new Map<string, boolean>();
  let fallback = false;
  for (const seed of roads) {
    if (seen.has(seed.id)) continue;
    const component: SF.PlacedPiece[] = [],
      queue = [seed];
    while (queue.length) {
      const p = queue.pop()!;
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      component.push(p);
      for (let i = 0; i < 2; i++) {
        const next = net.links.get(p.id + ':' + i);
        if (next && !seen.has(next.pieceId)) queue.push(byId.get(next.pieceId)!);
      }
    }
    const circuit = routes(component, defs),
      route = circuit.routes[0],
      turn = route?.segments!.reduce((sum, s) => sum + (s.type === 'arc' ? s.sweepDeg : 0), 0) || 0;
    if (circuit.closed && Math.abs(Math.abs(turn) - 360) < 1) {
      for (const s of route.sections) {
        const p = byId.get(s.pieceId)!,
          right = turn * (s.reverse ? -1 : 1) * (p.flip ? -1 : 1) > 0;
        inside.set(p.id, right);
      }
      continue;
    }
    fallback = true;
    const anchor =
        component
          .filter(p => defs[p.definitionId].parameters.type === 'curve')
          .sort((a, b) => (a.id < b.id ? -1 : 1))[0] || seed,
      local = new Map([[anchor.id, true]]),
      pending = [anchor];
    let conflict = false;
    while (pending.length) {
      const p = pending.pop()!;
      for (let i = 0; i < 2; i++) {
        const next = net.links.get(p.id + ':' + i);
        if (!next) continue;
        const q = byId.get(next.pieceId)!,
          sign = (i === 1 ? 1 : -1) * (next.index === 0 ? 1 : -1) * (p.flip ? -1 : 1) * (q.flip ? -1 : 1),
          right = sign === 1 ? local.get(p.id)! : !local.get(p.id);
        if (local.has(q.id)) {
          if (local.get(q.id) !== right) conflict = true;
        } else {
          local.set(q.id, right);
          pending.push(q);
        }
      }
    }
    for (const p of component) inside.set(p.id, conflict ? true : local.get(p.id)!);
  }
  return { inside, fallback };
}
/** Borders planned along road pieces (planBorders()); nothing is placed until the caller adds them. */
export interface BorderPlan {
  added: SF.PlacedPiece[];
  /** Roads with no fitting border in the catalogue; side is the requested side. */
  missing: { pieceId: string; name: string; side: string }[];
  /** Borders left out because the same border is already there. */
  duplicates: number;
  /** Stopped at the piece limit (MAX_PIECES). */
  overflow?: boolean;
  /** 'circuit' when the inside came from a closed circuit, else 'connected-or-local'. */
  sideMode: string;
}
function planBorders(
  roads: SF.PlacedPiece[],
  existing: SF.PlacedPiece[],
  defs: SF.Definitions,
  sides = ['inner', 'outer']
): BorderPlan {
  const near = (a: number, b: number) => Math.abs(a - b) < 0.01,
    added: SF.PlacedPiece[] = [],
    missing: BorderPlan['missing'] = [],
    catalogue = Object.values(defs).filter(d => d.parameters.type.endsWith('border'));
  const context = borderSideMap(existing, defs),
    sideMode = context.fallback ? 'connected-or-local' : 'circuit';
  const signature = (p: SF.PlacedPiece) =>
    outline(defs[p.definitionId])
      .map(v =>
        point(v, p)
          .map(n => Math.round(n * 100))
          .join(',')
      )
      .sort()
      .join(';') + JSON.stringify(p.elevation || null);
  const occupied = new Set(
    existing.filter(p => defs[p.definitionId].parameters.type.endsWith('border')).map(signature)
  );
  let duplicates = 0;
  for (const road of roads) {
    const d = defs[road.definitionId],
      r = d.parameters;
    if (!['straight', 'curve'].includes(r.type)) continue;
    for (const requestedSide of sides) {
      const right = context.inside.get(road.id) ?? true,
        insideSide = r.type === 'straight' ? (right ? 'outer' : 'inner') : right ? 'inner' : 'outer';
      const side = requestedSide === 'inner' ? insideSide : insideSide === 'inner' ? 'outer' : 'inner';
      const candidates = catalogue
        .filter(border => {
          const b = border.parameters;
          if (border.family !== d.family || b.type !== r.type + '-border') return false;
          const size = r.type === 'straight' ? r.lengthMm! : r.angleDeg!,
            step = r.type === 'straight' ? b.lengthMm! : b.angleDeg!,
            count = Math.round(size / step);
          if (count < 1 || count > 500 || !near(count * step, size)) return false;
          if (
            r.type === 'curve' &&
            (b.side !== side ||
              !near(
                side === 'inner' ? b.innerRadiusMm! + b.widthMm : b.innerRadiusMm!,
                side === 'inner' ? r.innerRadiusMm! : r.innerRadiusMm! + r.widthMm
              ))
          )
            return false;
          const localFlip = r.type === 'straight' && (side === 'inner') === (b.side === 'outer');
          return border.mirror !== false || road.flip === localFlip;
        })
        .sort(
          (a, b) =>
            (b.parameters.lengthMm || b.parameters.angleDeg!) - (a.parameters.lengthMm || a.parameters.angleDeg!) ||
            a.id.localeCompare(b.id)
        );
      const border = candidates[0];
      if (!border) {
        missing.push({ pieceId: road.id, name: d.name, side: requestedSide });
        continue;
      }
      const b = border.parameters,
        count = Math.round((r.lengthMm || r.angleDeg!) / (b.lengthMm || b.angleDeg!));
      for (let i = 0; i < count; i++) {
        let p = { ...pose(border), x: road.x, y: road.y, angle: road.angle, flip: road.flip };
        if (r.type === 'curve') p.angle = wrap(road.angle + (road.flip ? -1 : 1) * i * b.angleDeg!);
        else {
          const flip = (side === 'inner') === (b.side === 'outer'),
            y = side === 'inner' ? (flip ? 0 : -b.widthMm) : flip ? r.widthMm + b.widthMm : r.widthMm,
            origin = point([i * b.lengthMm!, y], road);
          p.x = origin[0];
          p.y = origin[1];
          p.flip = road.flip !== flip;
        }
        if (road.elevation) {
          const e = H.settings(road.elevation);
          p.elevation = { ...e, startMm: H.at(e, i / count), endMm: H.at(e, (i + 1) / count) };
        }
        const key = signature(p);
        if (occupied.has(key)) {
          duplicates++;
          continue;
        }
        occupied.add(key);
        added.push(p);
        if (existing.length + added.length > MAX_PIECES)
          return { added, missing, duplicates, overflow: true, sideMode };
      }
    }
  }
  return { added, missing, duplicates, sideMode };
}
/** The lane changers' crossing routes, in world coordinates. */
function alternateRoutes(
  items: SF.PlacedPiece[],
  defs: SF.Definitions
): {
  pieceId: string;
  id: string;
  fromLaneIndex: number;
  toLaneIndex: number;
  lengthMm: number;
  segments: SF.SwitchSegment[];
}[] {
  return items.flatMap(p =>
    (defs[p.definitionId].geometry.alternateLanePaths || []).map(route => ({
      pieceId: p.id,
      id: route.id,
      fromLaneIndex: route.fromLaneIndex,
      toLaneIndex: route.toLaneIndex,
      lengthMm: route.lengthMm,
      segments: route.segments.map(segment => {
        const result = { ...segment };
        // A line has no control points; the check skips them.
        for (const key of ['from', 'to', 'control1', 'control2'] as const)
          if ((segment as SF.CubicSegment)[key])
            (result as SF.CubicSegment)[key] = point((segment as SF.CubicSegment)[key], p);
        return result;
      }),
    }))
  );
}
// Trusted, generated markings for buildable starting-grid variants.
// Reuse these in the canvas, print report and portable picture renderer.
function surfaceMarkings(def: SF.PieceDefinition, print = false): string {
  const brand = def.family || '',
    q = def.parameters;
  if (
    ['slotforge.carrera-go', 'slotforge.fleischmann-auto-rallye'].includes(brand) &&
    ['straight', 'curve'].includes(q.type)
  ) {
    const line = (y: number) =>
      q.type === 'straight'
        ? `M 0 ${y} H ${q.lengthMm!}`
        : `M 0 ${-(q.innerRadiusMm! + y)} A ${q.innerRadiusMm! + y} ${q.innerRadiusMm! + y} 0 0 1 ${G.pt(q.innerRadiusMm! + y, rad(q.angleDeg!))}`;
    const color = print ? '#777' : '#ddded7';
    let marks = `<g data-artwork="${brand.endsWith('carrera-go') ? 'go' : 'fleischmann'}-road">`;
    for (const y of [3, q.widthMm - 3]) marks += G.path(line(y), 'none', color, 1.2);
    marks += G.path(
      line(q.widthMm / 2),
      'none',
      color,
      brand.endsWith('carrera-go') ? 1.8 : 2.3,
      `stroke-dasharray="${brand.endsWith('carrera-go') ? '15 11' : '22 15'}"`
    );
    return marks + '</g>';
  }
  const p = def.parameters;
  if (p.laneRoutes || p.slotless) return '';
  if (p.type !== 'straight') return '';
  const ninco = def.family.includes('ninco') && def.sku === '10114',
    scalextric = def.family.includes('scalextric') && def.sku === 'C7018';
  if (ninco || scalextric) {
    const width = ninco ? 180 : 156,
      length = ninco ? 200 : 175,
      stroke = print ? '#555555' : '#eeeee5',
      mark = ninco ? 48 : 42;
    let body = `<g data-artwork="${ninco ? 'ninco' : 'scalextric'}-start-grid" transform="scale(${p.lengthMm! / length} ${p.widthMm / width})">`;
    for (const [x, y] of ninco
      ? [
          [35, 45],
          [110, 135],
        ]
      : [
          [35, 39],
          [105, 117],
        ])
      body += G.path(`M ${x} ${y - 24} h ${mark} v 48 h ${-mark}`, 'none', stroke, 2);
    if (ninco) body += G.path('M 0 90 H 200', 'none', stroke, 2, 'stroke-dasharray="24 17"');
    return body + '</g>';
  }
  if (!def.family.includes('scaleauto') || !['SC-10001C', 'SC-10001D'].includes(def.sku)) return '';
  const light = print ? '#f5f5f5' : '#e5e7df',
    dark = print ? '#333333' : '#343d3a';
  let body = `<g data-artwork="scaleauto-start-grid" transform="scale(${p.lengthMm! / 400} ${p.widthMm / 200})"><rect x="28" y="0" width="20" height="200" fill="${light}"/>`;
  for (let y = 0; y < 200; y += 20)
    for (let i = 0; i < 2; i++)
      if ((y / 20 + i) % 2 === 0) body += `<rect x="${28 + i * 10}" y="${y}" width="10" height="20" fill="${dark}"/>`;
  body +=
    G.path('M 54 0 V 200 M 94 0 V 200', 'none', print ? '#777777' : '#e38324', 2) +
    `<rect x="60" y="75" width="27" height="50" fill="${print ? '#bbbbbb' : '#454e49'}"/>`;
  for (const [x, y] of [
    [130, 50],
    [230, 150],
  ])
    body +=
      G.path(`M ${x} ${y - 29} H ${x + 80} V ${y + 29} H ${x}`, 'none', light, 2) +
      G.path(`M ${x - 8} ${y} h 16`, 'none', print ? '#777777' : '#e3d851', 2);
  if (def.sku === 'SC-10001D')
    body += `<rect x="63" y="77" width="21" height="46" fill="${print ? '#999999' : '#4f8a6d'}"/>`;
  return body + '</g>';
}
/** A piece's SVG drawing in its own coordinates; print uses paper colours. */
function drawBody(d: SF.PieceDefinition, print = false): string {
  const g = d.geometry,
    p = d.parameters;
  if (p.routed) return R.draw(d, print);
  if (p.type === 'scenery') return D.details(p, print, g);
  const border = p.type.endsWith('border');
  let body = G.path(
    g.outlineSvgPath,
    print
      ? '#f0f0ed'
      : border
        ? d.family.includes('scalextric')
          ? '#b69d70'
          : d.family.includes('scaleauto')
            ? '#868d90'
            : '#373d43'
        : d.color,
    print ? '#444' : '#858d97',
    0.8
  );
  if (border) {
    if (d.family.includes('carrera')) {
      const curb = Math.min(24, p.widthMm),
        half = curb / 2,
        kr = p.type.startsWith('curve')
          ? p.side === 'outer'
            ? p.innerRadiusMm! + half
            : p.innerRadiusMm! + p.widthMm - half
          : 0;
      const line = p.type.startsWith('straight')
        ? `M 0 ${p.side === 'outer' ? half : p.widthMm - half} H ${p.lengthMm}`
        : `M 0 ${-kr} A ${kr} ${kr} 0 0 1 ${G.pt(kr, rad(p.angleDeg!))}`;
      body +=
        G.path(line, 'none', print ? '#ccc' : '#ebe7db', curb) +
        G.path(line, 'none', print ? '#888' : '#d63a40', curb, 'stroke-dasharray="24 24"');
    }
    return body + D.details(p, print, g);
  }
  body += surfaceMarkings(d, print);
  const slotless = p.slotless || p.roads?.some(r => r.slotless);
  if (
    d.family.includes('carrera') &&
    d.family !== 'slotforge.carrera-go' &&
    g.lanePaths.length === 2 &&
    ['straight', 'curve'].includes(p.type) &&
    !p.laneRoutes
  ) {
    const r = p.innerRadiusMm! + p.widthMm / 2,
      line =
        p.type === 'straight'
          ? `M 0 ${p.widthMm / 2} H ${p.lengthMm}`
          : `M 0 ${-r} A ${r} ${r} 0 0 1 ${G.pt(r, rad(p.angleDeg!))}`;
    body += G.path(line, 'none', print ? '#888' : '#dadbd3', 2, 'stroke-dasharray="20 18"');
  }
  if (g.centreDashSvgPath && d.family.includes('carrera'))
    body += G.path(g.centreDashSvgPath, 'none', print ? '#888' : '#dadbd3', 2);
  const afx = PL.NARROW_RAILS.has(d.family),
    go = d.family === 'slotforge.carrera-go',
    fleischmann = d.family === 'slotforge.fleischmann-auto-rallye';
  for (const l of [
    ...g.lanePaths,
    ...(g.alternateLanePaths || []).map(route => ({ d: route.switchSvgPath })),
    ...(g.branches || []),
  ])
    body += slotless
      ? G.path(l.d, 'none', print ? '#999' : '#e8e6e1', 3, 'stroke-dasharray="30 22"')
      : G.path(l.d, 'none', print ? '#bbb' : '#aeb5b7', afx ? 4 : go ? 7 : fleischmann ? 11 : 8) +
        G.path(l.d, 'none', print ? '#333' : '#14181d', afx ? 1.1 : go ? 2.4 : 2.8);
  return body + D.details(p, print, g);
}
// SVG paints in array order. Keep the relative order within each group intact.
function arrange<T extends { id: string }>(items: T[], selectedIds: Iterable<string>, position: string): T[] {
  const selected = new Set(selectedIds),
    chosen = items.filter(p => selected.has(p.id)),
    rest = items.filter(p => !selected.has(p.id));
  return position === 'front' ? [...rest, ...chosen] : position === 'back' ? [...chosen, ...rest] : items.slice();
}
/** The command for a key press, or null. */
/** Calls render every frame between start() and stop(); request and cancel are e.g. requestAnimationFrame. */
function animationLoop<H>(
  request: (tick: (t: number) => void) => H,
  cancel: (handle: H) => void,
  render: (t: number) => void
): { start(): void; stop(): void } {
  let active = false,
    handle: H | null = null;
  const tick = (t: number) => {
    handle = null;
    if (!active) return;
    render(t);
    if (active) handle = request(tick);
  };
  return {
    start() {
      if (active) return;
      active = true;
      handle = request(tick);
    },
    stop() {
      active = false;
      if (handle !== null) cancel(handle);
      handle = null;
    },
  };
}
/** The lane segments of a route's sections, in world coordinates and driving direction. */
function worldSegments(
  route: { sections: (Pick<RouteSection, 'pieceId' | 'laneIndex' | 'reverse'> & Partial<RouteSection>)[] },
  items: SF.PlacedPiece[],
  defs: SF.Definitions
): SF.LaneSegment[] {
  const byId = new Map<string, SF.PlacedPiece>(items.map(p => [p.id, p]));
  return route.sections.flatMap(section => {
    const placement = byId.get(section.pieceId)!,
      lane = defs[placement.definitionId].geometry.lanePaths[section.laneIndex];
    return lane.segments.map(segment => {
      if (segment.type === 'line')
        return {
          type: 'line',
          from: point(section.reverse ? segment.to : segment.from, placement),
          to: point(section.reverse ? segment.from : segment.to, placement),
          lengthMm: section.lengthMm,
        };
      if (segment.type === 'polyline') {
        const out = {
          ...segment,
          distancesMm: segment.distancesMm.slice(),
          referenceFractions: segment.referenceFractions.slice(),
          points: segment.points.map(q => point(q, placement)),
          headingsDeg: segment.headingsDeg.map(a => direction(a, placement)),
          curvaturesPerMm: segment.curvaturesPerMm.map(k => k * (placement.flip ? -1 : 1)),
        };
        if (section.reverse) {
          out.points.reverse();
          out.distancesMm = segment.distancesMm
            .slice()
            .reverse()
            .map(d => segment.lengthMm - d);
          out.referenceFractions = segment.referenceFractions
            .slice()
            .reverse()
            .map(v => 1 - v);
          out.headingsDeg = out.headingsDeg.reverse().map(a => wrap(a + 180));
          out.curvaturesPerMm = out.curvaturesPerMm.reverse().map(k => -k);
        }
        return out;
      }
      let startAngleDeg = direction(segment.startAngleDeg, placement),
        sweepDeg = segment.sweepDeg * (placement.flip ? -1 : 1);
      if (section.reverse) {
        startAngleDeg += sweepDeg;
        sweepDeg = -sweepDeg;
      }
      return {
        type: 'arc',
        center: point(segment.center, placement),
        radiusMm: segment.radiusMm,
        startAngleDeg,
        sweepDeg,
        lengthMm: section.lengthMm,
      };
    });
  });
}

export {
  MAX_PIECES,
  PD as Planning,
  PL as PlasticLanes,
  PC as PreviewCar,
  PW as Power,
  H as Elevation,
  OV as Overlaps,
  FF as FreeForm,
  R as Routed,
  useCatalogue,
  drawBody,
  validateSpaceGuide,
  resizeSpaceGuide,
  moveSpaceGuide,
  surfaceMarkings,
  arrange,
  alternateRoutes,
  planBorders,
  mergeDefinitions,
  animationLoop,
  worldSegments,
  slotsMatch,
  G,
  rad,
  deg,
  dist,
  wrap,
  uid,
  point,
  direction,
  pose,
  ports,
  compatible,
  join,
  connections,
  sideSnap,
  snap,
  outline,
  bounds,
  repositionGroup,
  nearJoints,
  slackJoints,
  withJoints,
  laneAcross,
  inSelectionBox,
  routes,
  at,
  presets,
  speedPlan,
  lapTime,
  validateDefinition,
  validateLayout,
};
