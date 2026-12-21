// Starting layouts for plastic track packs. Each template is built from the
// pack's own standard straight and curves, so it closes exactly in that system.

import type * as Forge from './core.ts';

const SPECIAL = /grid|pit|adapter|single|start|personal|counter|chicane|cross|lap|sensor|bridge|banked|jump/i;
const divides = (whole: number, part: number) => part > 0 && Math.abs(whole / part - Math.round(whole / part)) < 1e-6;

// The pack's everyday pieces: its standard straight and curve families by radius.
/** A pack's standard straight (undefined when it has none) and its two usual curve radii (null when it has none). */
export interface TemplateParts {
  straight: SF.PieceDefinition | undefined;
  curve: SF.PieceDefinition | null;
  wideCurve: SF.PieceDefinition | null;
}
/** The pieces a template is built from: forPack() uses a template only when the pack has the ones it needs. */
type TemplatePieces = { [K in keyof TemplateParts]: NonNullable<TemplateParts[K]> };
/** A starting layout: the sequence of pieces it is made of. */
export interface TemplateKind {
  id: string;
  name: string;
  text: string;
  /** Needs the pack's wider curve. */
  needsWide?: boolean;
  sequence: (parts: TemplatePieces) => SF.PieceDefinition[];
}
/** A catalogue pack: its pieces by definition id. */
type TemplatePack = { pieces: { id: string }[] };
function standardPieces(pack: TemplatePack, defs: SF.Definitions): TemplateParts {
  const usable = pack.pieces
    .map(d => defs[d.id])
    .filter(
      d =>
        d?.geometry?.lanePaths?.length &&
        d.parameters &&
        !d.parameters.laneChange &&
        // Plain road only: no moving slots, markings, housings or adapter ends.
        !['laneRoutes', 'detail', 'box', 'endFamily', 'slotless'].some(k => d.parameters[k] !== undefined) &&
        !d.parameters.routed &&
        !SPECIAL.test(d.name)
    );
  const straights = usable.filter(d => d.parameters.type === 'straight');
  const laneCounts = straights.map(d => d.parameters.laneCount);
  const lanes = laneCounts.includes(2) ? 2 : laneCounts.sort((a, b) => b! - a!)[0]; // catalogue straights give a lane count
  const sameLanes = (d: SF.PieceDefinition) => d.parameters.laneCount === lanes;
  const straight =
    straights.filter(sameLanes).find(d => /standard/i.test(d.name)) ||
    straights.filter(sameLanes).sort((a, b) => b.parameters.lengthMm! - a.parameters.lengthMm!)[0];
  const curves = usable.filter(
    d => d.parameters.type === 'curve' && sameLanes(d) && divides(90, d.parameters.angleDeg!)
  );
  const radii = [...new Set<number>(curves.map(d => d.parameters.innerRadiusMm!))].sort((a, b) => a - b);
  // Largest angle per radius means fewest pieces per corner.
  const family = (radius: number) =>
    curves
      .filter(d => d.parameters.innerRadiusMm === radius)
      .sort((a, b) => b.parameters.angleDeg! - a.parameters.angleDeg!)[0] || null;
  const named = (n: number) => curves.find(d => new RegExp(`\\bR${n}\\b`).test(d.name))?.parameters.innerRadiusMm;
  const r2 = named(2) ?? radii[1] ?? radii[0],
    r3 = named(3) ?? radii[radii.indexOf(r2) + 1];
  return { straight, curve: r2 !== undefined ? family(r2) : null, wideCurve: r3 !== undefined ? family(r3) : null };
}

const repeat = (d: SF.PieceDefinition, n: number): SF.PieceDefinition[] => Array(Math.max(0, Math.round(n))).fill(d);
const turn = (curve: SF.PieceDefinition, degrees: number) => repeat(curve, degrees / curve.parameters.angleDeg!);

const KINDS: TemplateKind[] = [
  {
    id: 'compact-oval',
    name: 'Compact oval',
    text: 'Two straights on each side. Fits a small table.',
    sequence: ({ straight: s, curve: c }) => [...repeat(s, 2), ...turn(c, 180), ...repeat(s, 2), ...turn(c, 180)],
  },
  {
    id: 'long-oval',
    name: 'Long oval',
    text: 'Five straights per side for top speed and braking.',
    sequence: ({ straight: s, curve: c }) => [...repeat(s, 5), ...turn(c, 180), ...repeat(s, 5), ...turn(c, 180)],
  },
  {
    id: 'club-rectangle',
    name: 'Club rectangle',
    text: 'Four corners and two short straights, like a club circuit.',
    sequence: ({ straight: s, curve: c }) => [
      ...repeat(s, 4),
      ...turn(c, 90),
      ...repeat(s, 2),
      ...turn(c, 90),
      ...repeat(s, 4),
      ...turn(c, 90),
      ...repeat(s, 2),
      ...turn(c, 90),
    ],
  },
  {
    id: 'wide-oval',
    name: 'Wide oval',
    text: 'Wider curves for faster cornering.',
    needsWide: true,
    sequence: ({ straight: s, wideCurve: c }) => [...repeat(s, 3), ...turn(c, 180), ...repeat(s, 3), ...turn(c, 180)],
  },
];

// Templates available for a pack: [{ id, name, text, definitionIds }].
function forPack(
  pack: TemplatePack,
  defs: SF.Definitions
): { id: string; name: string; text: string; definitionIds: string[] }[] {
  const parts = standardPieces(pack, defs);
  if (!parts.straight || !parts.curve) return [];
  return KINDS.filter(k => !k.needsWide || parts.wideCurve).map(k => ({
    id: k.id,
    name: k.name,
    text: k.text,
    definitionIds: k.sequence(parts as TemplatePieces).map(d => d.id),
  }));
}

// Places the pieces end to end, each joined to the previous piece's far end.
function place(definitionIds: string[], defs: SF.Definitions, F: typeof Forge): SF.PlacedPiece[] {
  const items: SF.PlacedPiece[] = [];
  let last: SF.PlacedPiece | null = null;
  for (const id of definitionIds) {
    const d = defs[id];
    let p = F.pose(d, 0, 0);
    if (last) p = F.join(p, d, 0, F.ports(last, defs)[1]);
    items.push(p);
    last = p;
  }
  return items;
}

export { forPack, place, standardPieces, KINDS };
