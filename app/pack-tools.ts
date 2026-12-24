// Tools for a user's own track pack: change the road of every piece at once, suggest the
// standard pieces of a set from a few measurements, and move the pieces already on a track
// so they stay joined after their measurements change.
import * as F from './core.ts';

/** The road shared by the pieces of a pack. */
export type Road = { widthMm: number; laneCount: number; laneSpacingMm: number };

/** What the standard pieces of a set are made from. */
export type SetMeasurements = Road & {
  /** The standard straight. */
  straightMm: number;
  /** Fractions of the standard straight to make, such as 1, 1/2, 1/3, 1/4. */
  fractions: number[];
  /** The inner edge of the road on the tightest curve (R1). */
  innerRadiusMm: number;
  /** How many radii, each one road width further out: R1, R2 … */
  radii: number;
  /** The angle of each curve. */
  angleDeg: number;
};

export type Suggestion = { key: string; name: string; parameters: SF.PieceParameters; already: boolean };

const near = (a: number | undefined, b: number | undefined, tol = 0.5) =>
  typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol;

/** Pieces whose road can be changed: plain straights, curves and lane changers. Borders, routed,
 *  freeform pieces, and pieces whose slots move or that join another system keep their measurements. */
export function hasRoad(d: Pick<SF.PieceDefinition, 'parameters'>): boolean {
  const p = d.parameters;
  return (
    !!p && (p.type === 'straight' || p.type === 'curve') && !p.routed && !p.laneRoutes && !p.endFamily && !p.slotless
  );
}

/** The pack's road as most of its pieces have it. */
export function packRoad(pieces: SF.PieceDefinition[]): Road | null {
  const counts = new Map<string, { road: Road; n: number }>();
  for (const d of pieces) {
    if (!hasRoad(d)) continue;
    const p = d.parameters,
      lanes = p.laneOffsetsMm?.length || p.laneCount || 2,
      spacing =
        p.laneOffsetsMm && p.laneOffsetsMm.length > 1
          ? (p.laneOffsetsMm.at(-1)! - p.laneOffsetsMm[0]) / (p.laneOffsetsMm.length - 1)
          : p.laneSpacingMm || p.widthMm! / 2,
      road = { widthMm: p.widthMm!, laneCount: lanes, laneSpacingMm: spacing },
      key = JSON.stringify(road),
      seen = counts.get(key);
    counts.set(key, { road, n: (seen?.n || 0) + 1 });
  }
  return [...counts.values()].sort((a, b) => b.n - a.n)[0]?.road || null;
}

/** A piece with the road changed; pieces without a road are returned as they are. */
export function withRoad(d: SF.PieceDefinition, road: Road): SF.PieceDefinition {
  if (!hasRoad(d)) return d;
  const { laneOffsetsMm: _offsets, ...p } = d.parameters;
  return F.validateDefinition({
    ...d,
    parameters: {
      ...p,
      widthMm: road.widthMm,
      laneCount: p.laneChange ? 2 : road.laneCount,
      laneSpacingMm: road.laneSpacingMm,
    },
  });
}

const fractionName = (f: number) =>
  f === 1
    ? 'Standard straight'
    : ({ 0.5: 'Half straight', 0.25: 'Quarter straight' } as Record<number, string>)[f] ||
      (Math.abs(f - 1 / 3) < 1e-6 ? 'One-third straight' : Math.round(f * 100) + '% straight');

/** The standard pieces of a set, marked when the pack already has a piece of that shape. */
export function suggestions(m: SetMeasurements, existing: SF.PieceDefinition[]): Suggestion[] {
  const road = { widthMm: m.widthMm, laneCount: m.laneCount, laneSpacingMm: m.laneSpacingMm },
    out: Suggestion[] = [];
  const has = (p: SF.PieceParameters) =>
    existing.some(d => {
      const q = d.parameters;
      if (!q || q.type !== p.type || q.laneChange || q.routed) return false;
      return p.type === 'straight'
        ? near(q.lengthMm, p.lengthMm)
        : near(q.innerRadiusMm, p.innerRadiusMm) && near(q.angleDeg, p.angleDeg, 0.05);
    });
  for (const f of [...new Set(m.fractions)].filter(f => f > 0 && f <= 4).sort((a, b) => b - a)) {
    const parameters: SF.PieceParameters = { type: 'straight', lengthMm: +(m.straightMm * f).toFixed(2), ...road };
    out.push({
      key: 'straight:' + parameters.lengthMm,
      name: `${fractionName(f)} · ${parameters.lengthMm} mm`,
      parameters,
      already: has(parameters),
    });
  }
  for (let r = 1; r <= Math.min(8, Math.max(0, Math.floor(m.radii))); r++) {
    const parameters: SF.PieceParameters = {
      type: 'curve',
      innerRadiusMm: m.innerRadiusMm + (r - 1) * m.widthMm,
      angleDeg: m.angleDeg,
      ...road,
    };
    out.push({
      key: `curve:${r}:${m.angleDeg}`,
      name: `R${r} / ${m.angleDeg}° curve`,
      parameters,
      already: has(parameters),
    });
  }
  return out;
}

/** Piece `b` lies against the side of piece `a`: a border, or a second road beside it. */
type Beside = {
  id: string;
  /** Straight sides: where they touch, along and across `a`, and across `b`; curves share their centre. */
  at?: { along: number; far: boolean; mine: boolean };
};
/** World position to a piece's own coordinates. */
function local(v: number[], p: SF.Pose): number[] {
  const a = F.rad(p.angle),
    dx = v[0] - p.x,
    dy = v[1] - p.y,
    y = -dx * Math.sin(a) + dy * Math.cos(a);
  return [dx * Math.cos(a) + dy * Math.sin(a), p.flip ? -y : y];
}
const TOUCH = 0.25;
/** How b lies against a, or null when it does not. */
function beside(a: SF.PlacedPiece, b: SF.PlacedPiece, defs: SF.Definitions): Beside | null {
  const p = defs[a.definitionId].parameters,
    q = defs[b.definitionId].parameters;
  if (p.type.startsWith('curve') && q.type.startsWith('curve')) {
    if (Math.hypot(a.x - b.x, a.y - b.y) > TOUCH) return null;
    const [r, s] = [p.innerRadiusMm!, q.innerRadiusMm!];
    if (Math.abs(r + p.widthMm - s) > TOUCH && Math.abs(s + q.widthMm - r) > TOUCH) return null;
    // The sweeps have to share some of the turn.
    const span = (x: SF.PlacedPiece, angle: number) => {
        const from = F.direction(-90, x);
        return x.flip ? [from - angle, from] : [from, from + angle];
      },
      [a0, a1] = span(a, p.angleDeg!),
      [b0, b1] = span(b, q.angleDeg!);
    return [-720, -360, 0, 360, 720].some(k => Math.min(a1, b1 + k) - Math.max(a0, b0 + k) > 0.5) ? { id: b.id } : null;
  }
  const flat = (x: SF.PieceParameters) => x.type.startsWith('straight') || (x.type === 'track' && !!x.widthMm);
  if (!flat(p) || !flat(q) || (p.type === 'track' && q.type === 'track')) return null;
  const turn = Math.abs(F.wrap(a.angle - b.angle));
  if (Math.min(turn, 180 - turn) > 0.1) return null;
  const long = (x: SF.PlacedPiece) =>
      defs[x.definitionId].parameters.lengthMm || defs[x.definitionId].geometry.boundsMm[2],
    la = long(a),
    lb = long(b);
  for (const mine of [false, true]) {
    const y = mine ? q.widthMm : 0,
      u = local(F.point([0, y], b), a),
      v = local(F.point([lb, y], b), a),
      from = Math.max(0, Math.min(u[0], v[0])),
      to = Math.min(la, Math.max(u[0], v[0])),
      far = Math.abs(u[1] - p.widthMm) < TOUCH;
    if (to - from < 1 || (!far && Math.abs(u[1]) > TOUCH)) continue;
    // On the outside of that side, not lying on the road.
    const inside = local(F.point([lb / 2, q.widthMm / 2], b), a)[1];
    if (far ? inside < p.widthMm : inside > 0) continue;
    return { id: b.id, at: { along: (u[0] + v[0]) / 2 / la, far, mine } };
  }
  return null;
}
/** Where b goes to keep lying against a in the same way, now a stands at `next`. */
function putBeside(
  b: SF.PlacedPiece,
  a: SF.PlacedPiece,
  next: SF.PlacedPiece,
  side: Beside,
  defs: SF.Definitions
): SF.PlacedPiece {
  const angle = F.wrap(b.angle + next.angle - a.angle);
  if (!side.at) return { ...b, angle, x: next.x, y: next.y };
  const size = (x: SF.PlacedPiece) => {
      const d = defs[x.definitionId];
      return [d.parameters.lengthMm || d.geometry.boundsMm[2], d.parameters.widthMm];
    },
    [la, wa] = size(next),
    [lb, wb] = size(b),
    to = F.point([side.at.along * la, side.at.far ? wa : 0], next),
    from = F.point([lb / 2, side.at.mine ? wb : 0], { ...b, angle, x: 0, y: 0 });
  return { ...b, angle, x: to[0] - from[0], y: to[1] - from[1] };
}

/**
 * Moves the pieces of a track so they stay joined after some piece measurements change.
 * Each group of joined pieces keeps one piece where it is (the first in the track that did not
 * change, if any) and the rest are joined on from it, one at a time. A loop can no longer close
 * exactly: gaps lists how far apart the ends are where it meets itself.
 * With `sides`, borders and roads lying side by side stay against each other too.
 */
export function reflow(
  items: SF.PlacedPiece[],
  oldDefs: SF.Definitions,
  newDefs: SF.Definitions,
  changed: Set<string>,
  sides = false
): { items: SF.PlacedPiece[]; moved: number; gaps: number[] } {
  // Joints closed by hand are left out: following one would pull the ends together and open the track elsewhere.
  const links = F.connections(F.withJoints(items, []), oldDefs).links,
    byId = new Map(items.map(p => [p.id, p])),
    placed = new Map<string, SF.PlacedPiece>(),
    gaps: number[] = [];
  let moved = 0;
  // The joins of each piece, by connector: [its connector, the other piece, the other's connector].
  const joins = new Map<string, [number, string, number][]>();
  for (const [key, port] of links) {
    const at = key.lastIndexOf(':'),
      id = key.slice(0, at),
      index = Number(key.slice(at + 1));
    if (!joins.has(id)) joins.set(id, []);
    joins.get(id)!.push([index, port.pieceId, port.index]);
  }
  // What lies against each piece; only looked for when asked.
  const touching = new Map<string, Beside[]>();
  if (sides)
    for (const a of items) {
      const list = items.flatMap(b => (a === b ? [] : beside(a, b, oldDefs) || []));
      if (list.length) touching.set(a.id, list);
    }
  const group = (start: string) => {
    const seen = new Set([start]),
      queue = [start];
    for (let i = 0; i < queue.length; i++)
      for (const other of [
        ...(joins.get(queue[i]) || []).map(j => j[1]),
        ...(touching.get(queue[i]) || []).map(s => s.id),
      ])
        if (!seen.has(other) && byId.has(other)) {
          seen.add(other);
          queue.push(other);
        }
    return queue;
  };
  const settle = (was: SF.PlacedPiece, next: SF.PlacedPiece, queue: string[]) => {
    if (Math.hypot(next.x - was.x, next.y - was.y) > 1e-6 || Math.abs(next.angle - was.angle) > 1e-6) moved++;
    placed.set(was.id, next);
    queue.push(was.id);
  };
  for (const item of items) {
    if (placed.has(item.id)) continue;
    const members = group(item.id);
    if (!members.some(id => changed.has(byId.get(id)!.definitionId))) {
      for (const id of members) placed.set(id, byId.get(id)!);
      continue;
    }
    const anchor =
      members.find(id => !changed.has(byId.get(id)!.definitionId)) ||
      members.find(id => byId.get(id)!.locked) ||
      members[0];
    placed.set(anchor, byId.get(anchor)!);
    const queue = [anchor];
    for (let i = 0; i < queue.length; i++) {
      const from = placed.get(queue[i])!,
        ports = F.ports(from, newDefs);
      for (const [index, otherId, otherIndex] of joins.get(from.id) || []) {
        const port = ports[index];
        if (!port) continue;
        const other = byId.get(otherId);
        if (!other) continue;
        if (placed.has(otherId)) {
          const back = F.ports(placed.get(otherId)!, newDefs)[otherIndex];
          if (back) {
            const gap = Math.hypot(back.position[0] - port.position[0], back.position[1] - port.position[1]);
            // Each join is seen from both ends; count it once.
            if (gap > 0.05 && from.id < otherId) gaps.push(gap);
          }
          continue;
        }
        if (!newDefs[other.definitionId].geometry.connectors[otherIndex]) continue;
        settle(other, F.join(other, newDefs[other.definitionId], otherIndex, port), queue);
      }
      // Joined pieces first; then one more that lies against a placed one, and on along its own joints.
      if (i < queue.length - 1) continue;
      search: for (const id of queue)
        for (const side of touching.get(id) || [])
          if (!placed.has(side.id)) {
            const b = byId.get(side.id)!;
            settle(b, putBeside(b, byId.get(id)!, placed.get(id)!, side, newDefs), queue);
            break search;
          }
    }
  }
  return { items: items.map(p => placed.get(p.id) || p), moved, gaps };
}
