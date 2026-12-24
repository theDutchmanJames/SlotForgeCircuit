// Tracks keep the measurements of their pieces as they were when the track was made. When a track pack is
// corrected later, this finds the pieces on a track that have a newer version, and swaps them all at once:
// the track is joined up again from a piece that stays where it is, and borders move along.
import * as F from './core.ts';
import * as PackTools from './pack-tools.ts';

/** The catalogue, by product code and by name within a road family (index()). */
export type Index = {
  ids: Set<string>;
  byCode: Map<string, SF.PieceDefinition[]>;
  byName: Map<string, SF.PieceDefinition[]>;
};
/** One kind of piece with a newer version. */
export interface Update {
  from: SF.PieceDefinition;
  to: SF.PieceDefinition;
  count: number;
}
/** What the track looks like after the update (plan()). */
export interface UpdatePlan {
  pieces: SF.PlacedPiece[];
  /** How many joints of the track no longer meet. */
  opened: number;
  /** The widest gap at such a joint, in mm; 0 when the road itself no longer fits. */
  gapMm: number;
}

/** Looks the built-in packs up quickly; routed sections are made to measure and have no newer version. */
export function index(catalogue: SF.PieceDefinition[]): Index {
  const out: Index = { ids: new Set(), byCode: new Map(), byName: new Map() },
    put = (map: Index['byCode'], key: string, d: SF.PieceDefinition) => map.set(key, [...(map.get(key) || []), d]);
  for (const d of catalogue) {
    if (!d.parameters || d.parameters.routed) continue;
    out.ids.add(d.id);
    if (d.sku) put(out.byCode, d.family + '|' + d.sku, d);
    put(out.byName, d.family + '|' + d.name, d);
  }
  return out;
}
/** The same values in any order give the same text. */
const text = (v: unknown): string =>
  JSON.stringify(v, (_key, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)))
      : x
  );
/** The current version of a piece from an older pack, or null when it is current, your own, or not certain. */
export function newer(d: SF.PieceDefinition, known: Index): SF.PieceDefinition | null {
  const p = d.parameters;
  if (known.ids.has(d.id) || d.status === 'user-defined' || p.routed || p.laneAdjustment || p.type === 'freeform')
    return null;
  const code = d.sku ? known.byCode.get(d.family + '|' + d.sku) || [] : [],
    // A code can cover several kinds; then the name tells which. Without a code only the name can.
    match = code.find(x => x.name === d.name) || (d.sku ? code : known.byName.get(d.family + '|' + d.name) || []);
  const to = Array.isArray(match) ? (match.length === 1 ? match[0] : null) : match;
  return to && text(F.G.resolve(to.parameters)) !== text(F.G.resolve(p)) ? to : null;
}
/** The kinds of piece on a track that have a newer version, most used first. */
export function find(items: SF.PlacedPiece[], defs: SF.Definitions, known: Index): Update[] {
  const used = new Map<string, number>();
  for (const p of items) used.set(p.definitionId, (used.get(p.definitionId) || 0) + 1);
  return [...used]
    .flatMap(([id, count]) => {
      const to = newer(defs[id], known);
      return to ? [{ from: defs[id], to, count }] : [];
    })
    .sort((a, b) => b.count - a.count);
}
/** Swaps every piece with a newer version and joins the track up again. The track itself is left alone. */
export function plan(items: SF.PlacedPiece[], defs: SF.Definitions, updates: Update[]): UpdatePlan {
  const swap = new Map(updates.map(u => [u.from.id, u.to])),
    // Measured with the old piece ids, so the joints before and after can be compared.
    next = { ...defs, ...Object.fromEntries(updates.map(u => [u.from.id, { ...u.to, id: u.from.id }])) },
    before = F.connections(items, defs).links,
    out = PackTools.reflow(items, defs, next, new Set(swap.keys()), true),
    after = F.connections(out.items, next),
    ports = new Map(after.all.map(p => [p.pieceId + ':' + p.index, p]));
  let opened = 0,
    gapMm = 0;
  for (const [key, b] of before) {
    const other = b.pieceId + ':' + b.index;
    // Every joint is in the list twice, once from each side.
    if (key > other || after.links.has(key)) continue;
    opened++;
    const [p, q] = [ports.get(key), ports.get(other)];
    if (p && q) gapMm = Math.max(gapMm, F.dist(p.position, q.position));
  }
  return {
    pieces: out.items.map(p => (swap.has(p.definitionId) ? { ...p, definitionId: swap.get(p.definitionId)!.id } : p)),
    opened,
    gapMm,
  };
}
/** What is different, in a few words: “198 mm wide, was 200 mm”. */
export function change({ from, to }: Pick<Update, 'from' | 'to'>, mm: (n: number) => string): string {
  const a = from.parameters,
    b = to.parameters,
    out: string[] = [],
    size = (key: 'widthMm' | 'lengthMm' | 'innerRadiusMm', words: string) => {
      const [x, y] = [a[key], b[key]];
      if (typeof x === 'number' && typeof y === 'number' && Math.abs(x - y) > 0.005)
        out.push(`${words} ${mm(y)}, was ${mm(x)}`);
    };
  size('widthMm', 'width');
  size('lengthMm', 'length');
  if (a.type === b.type) size('innerRadiusMm', 'inner radius');
  if (a.angleDeg && b.angleDeg && a.angleDeg !== b.angleDeg) out.push(`turns ${b.angleDeg}°, was ${a.angleDeg}°`);
  return out.join(' · ') || 'new drawing';
}
