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

/**
 * Moves the pieces of a track so they stay joined after some piece measurements change.
 * Each group of joined pieces keeps one piece where it is (the first in the track that did not
 * change, if any) and the rest are joined on from it, one at a time. A loop can no longer close
 * exactly: gaps lists how far apart the ends are where it meets itself.
 */
export function reflow(
  items: SF.PlacedPiece[],
  oldDefs: SF.Definitions,
  newDefs: SF.Definitions,
  changed: Set<string>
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
  const group = (start: string) => {
    const seen = new Set([start]),
      queue = [start];
    for (let i = 0; i < queue.length; i++)
      for (const [, other] of joins.get(queue[i]) || [])
        if (!seen.has(other) && byId.has(other)) {
          seen.add(other);
          queue.push(other);
        }
    return queue;
  };
  for (const item of items) {
    if (placed.has(item.id)) continue;
    const members = group(item.id);
    if (!members.some(id => changed.has(byId.get(id)!.definitionId))) {
      for (const id of members) placed.set(id, byId.get(id)!);
      continue;
    }
    const anchor = members.find(id => !changed.has(byId.get(id)!.definitionId)) || members[0];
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
        const next = F.join(other, newDefs[other.definitionId], otherIndex, port);
        if (Math.hypot(next.x - other.x, next.y - other.y) > 1e-6 || Math.abs(next.angle - other.angle) > 1e-6) moved++;
        placed.set(otherId, next);
        queue.push(otherId);
      }
    }
  }
  return { items: items.map(p => placed.get(p.id) || p), moved, gaps };
}
