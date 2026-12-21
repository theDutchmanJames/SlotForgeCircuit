// Exact overlaps between track pieces, with the Manifold geometry library (the one SlotForge Anvil and
// Frame use) run as WebAssembly. Each plastic piece's footprint becomes a polygon (curves in 1° steps);
// pieces whose boxes touch are intersected exactly. Joined and side-by-side pieces only touch, so each
// footprint is first made MARGIN smaller all round: an overlap has to be real to count.
//
// The library loads after the page (geometry-engine.ts); until then find() returns null and the checks
// carry on as before. In Node, the tests hand it over themselves (use()).
import type { CrossSection, ManifoldToplevel } from 'manifold-3d';
import type * as Forge from './core.ts';

/** How far apart two footprints may be pushed into each other before it counts, in mm. */
export const MARGIN = 0.5;
/** Smaller overlaps than this, in mm², are left out. */
export const MIN_AREA = 1;

/** Two pieces whose footprints overlap: how much, and a point in the middle of it. */
export interface Overlap {
  pieceIds: [string, string];
  areaMm2: number;
  point: number[];
  /** The area both pieces take up. */
  polygons: number[][][];
}

let wasm: ManifoldToplevel | null = null;
const shapes = new Map<string, { cs: CrossSection; box: number[] }>(),
  pairs = new Map<string, Omit<Overlap, 'pieceIds'> | null>();
const MAX_SHAPES = 6000,
  MAX_PAIRS = 40000;

/** Hands over the loaded library. */
export function use(m: ManifoldToplevel | null) {
  for (const s of shapes.values()) s.cs.delete();
  shapes.clear();
  pairs.clear();
  wasm = m;
}
export const ready = () => !!wasm;
/** The loaded library, for the CAD outlines and the car envelope. */
export const engine = () => wasm;
/** A shape from polygons in either direction: a mirrored piece runs the other way round. */
export function section(polygons: number[][][], fill: 'NonZero' | 'EvenOdd' = 'NonZero'): CrossSection {
  const oriented = polygons.map(polygon => {
    let area = 0;
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i],
        b = polygon[(i + 1) % polygon.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    return (area < 0 ? polygon.slice().reverse() : polygon) as [number, number][];
  });
  return new wasm!.CrossSection(oriented, fill);
}

/** Every piece with a footprint of its own: all but FreeForm drawings and picture-only pieces. */
export function solid(d: SF.PieceDefinition): boolean {
  const q = d.parameters;
  return !!q && !q.planning && q.type !== 'freeform' && q.type !== 'reference';
}
/** Plastic road and border pieces: routed, FreeForm and picture-only pieces have checks of their own. */
export function eligible(d: SF.PieceDefinition): boolean {
  const q = d.parameters;
  return !!q && !q.routed && !q.planning && (q.type.startsWith('straight') || q.type.startsWith('curve'));
}

function shape(p: SF.PlacedPiece, d: SF.PieceDefinition, F: typeof Forge) {
  const key = [d.id, JSON.stringify(d.parameters), p.x, p.y, p.angle, p.flip ? 1 : 0].join('|');
  let s = shapes.get(key);
  if (s) {
    // Most recently used last, so the oldest go first.
    shapes.delete(key);
    shapes.set(key, s);
    return { key, ...s };
  }
  const whole = section([F.outline(d).map(v => F.point(v, p))]),
    cs = whole.offset(-MARGIN, 'Miter');
  whole.delete();
  const b = cs.bounds();
  s = { cs, box: [b.min[0], b.min[1], b.max[0], b.max[1]] };
  shapes.set(key, s);
  while (shapes.size > MAX_SHAPES) {
    const [old, value] = shapes.entries().next().value!;
    value.cs.delete();
    shapes.delete(old);
  }
  return { key, ...s };
}

/** Every pair of pieces that overlaps (plastic ones by default), or null while the library is not loaded. */
export function find(
  items: SF.PlacedPiece[],
  defs: SF.Definitions,
  F: typeof Forge,
  include: (d: SF.PieceDefinition) => boolean = eligible
): Overlap[] | null {
  if (!wasm) return null;
  const list = items
    .filter(p => include(defs[p.definitionId]))
    .map(p => ({ id: p.id, ...shape(p, defs[p.definitionId], F) }))
    .sort((a, b) => a.box[0] - b.box[0]);
  const out: Overlap[] = [],
    // Pieces at a joint closed by hand may lie a little over each other.
    joined = new Set(items.flatMap(p => (p.joins || []).flatMap(j => [p.id + ':' + j.to, j.to + ':' + p.id])));
  // Sweep along x: only pieces whose boxes meet are compared.
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    for (let j = i + 1; j < list.length && list[j].box[0] <= a.box[2]; j++) {
      const b = list[j];
      if (b.box[1] > a.box[3] || b.box[3] < a.box[1] || joined.has(a.id + ':' + b.id)) continue;
      const key = a.key < b.key ? a.key + '#' + b.key : b.key + '#' + a.key;
      let hit = pairs.get(key);
      if (hit === undefined) {
        const both = a.cs.intersect(b.cs),
          area = both.area();
        if (area >= MIN_AREA) {
          const r = both.bounds();
          hit = {
            areaMm2: area,
            point: [(r.min[0] + r.max[0]) / 2, (r.min[1] + r.max[1]) / 2],
            polygons: both.toPolygons(),
          };
        } else hit = null;
        both.delete();
        pairs.set(key, hit);
        if (pairs.size > MAX_PAIRS) pairs.delete(pairs.keys().next().value!);
      }
      if (hit) out.push({ pieceIds: [a.id, b.id], ...hit });
    }
  }
  return out;
}

/**
 * The overlaps that cannot be built: pieces at the same height, or a bridge without enough room under it.
 * Slots routed into one tabletop share their board, so those are left to the routed checks.
 */
export function trouble(items: SF.PlacedPiece[], defs: SF.Definitions, F: typeof Forge): Overlap[] {
  const found = find(items, defs, F, d => solid(d) && d.parameters.routed?.constructionMode !== 'table') || [];
  if (!found.length || !F.Elevation.active(items, defs)) return found;
  const pair = (ids: string[]) => ids.slice().sort().join(':'),
    low = new Set(
      F.Elevation.checks(items, defs, F)
        .filter(i => i.code === 'height-clearance')
        .map(i => pair(i.pieceIds!))
    );
  return found.filter(o => low.has(pair(o.pieceIds)));
}
/** The added pieces that keep clear of the track and of each other, and how many do not. */
export function clearOf(existing: SF.PlacedPiece[], added: SF.PlacedPiece[], defs: SF.Definitions, F: typeof Forge) {
  const order = new Map(added.map((p, i) => [p.id, i])),
    no = new Set<string>();
  for (const { pieceIds } of trouble([...existing, ...added], defs, F)) {
    const fresh = pieceIds.filter(id => order.has(id));
    if (!fresh.length || fresh.some(id => no.has(id))) continue;
    // Of two new pieces the later one goes.
    no.add(fresh.reduce((a, b) => (order.get(a)! > order.get(b)! ? a : b)));
  }
  return { clear: added.filter(p => !no.has(p.id)), blocked: no.size };
}

/** The overlaps of a flat track as problems to fix. A track with heights has them in its height checks. */
export function issues(items: SF.PlacedPiece[], defs: SF.Definitions, F: typeof Forge) {
  if (F.Elevation.active(items, defs)) return [];
  const name = (id: string) => defs[items.find(p => p.id === id)!.definitionId].name;
  return (find(items, defs, F) || []).map(o => ({
    code: 'overlap',
    message: `${name(o.pieceIds[0])} and ${name(o.pieceIds[1])} overlap by ${Math.round(o.areaMm2).toLocaleString('en')} mm². Move one, or give them heights to make a bridge.`,
    pieceIds: o.pieceIds,
    point: o.point,
  }));
}
