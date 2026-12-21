const curves = ['#bf646a', '#c78650', '#b7a24f', '#73a878', '#50a39d', '#5797c0', '#8b83bc', '#b67ca6'];
const straights = ['#657888', '#527e9c', '#5994b4', '#69abc5', '#86bacb', '#a0cbd5'];
const shade = (palette: string[], i: number) =>
  palette[i] ||
  `hsl(${Math.round((i * 137.508 + (palette === curves ? 20 : 195)) % 360)} 38% ${45 + (Math.floor(i / 12) % 3) * 8}%)`;
/** Whether a piece gets a size colour: a plain plastic straight or curve. */
function eligible(
  d:
    | {
        geometry?: unknown;
        parameters?: { type?: string; routed?: unknown; laneChange?: unknown; laneRoutes?: unknown };
      }
    | null
    | undefined
): boolean {
  return (
    !!d?.geometry && // a piece with geometry has parameters
    !d.parameters!.routed &&
    !d.parameters!.laneChange &&
    !d.parameters!.laneRoutes &&
    ['straight', 'curve'].includes(d.parameters!.type!)
  );
}
const packKey = (d: SF.PieceDefinition) => (d.pack || 'Custom') + '|' + (d.family || 'custom');
const sizeKey = (d: SF.PieceDefinition) =>
  d.parameters.type + ':' + (d.parameters.type === 'curve' ? d.parameters.innerRadiusMm : d.parameters.lengthMm);
/** One colour of the size legend: a straight length or a curve radius. */
export interface ColourLegendEntry {
  color: string;
  label: string;
  type: string;
  /** Length or inner radius, mm. */
  size: number;
}
/** Colours by piece size, within each pack, and the legend for the pieces on a track. */
function build(definitions: Iterable<SF.PieceDefinition>): {
  colour: (d: SF.PieceDefinition) => string | undefined;
  legend: (pieces: SF.PieceDefinition[]) => ColourLegendEntry[];
} {
  const groups = new Map<string, SF.PieceDefinition[]>(),
    colours = new Map<string, string>(),
    legends = new Map<string, ColourLegendEntry[]>();
  for (const d of definitions)
    if (eligible(d)) {
      const key = packKey(d);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(d);
    }
  for (const [key, defs] of groups) {
    const entries: ColourLegendEntry[] = [];
    for (const type of ['straight', 'curve']) {
      const bySize = new Map<number, SF.PieceDefinition[]>();
      for (const d of defs.filter(d => d.parameters.type === type)) {
        const n = type === 'curve' ? d.parameters.innerRadiusMm! : d.parameters.lengthMm!;
        if (!bySize.has(n)) bySize.set(n, []);
        bySize.get(n)!.push(d);
      }
      const sizes = [...bySize.keys()].sort((a, b) => (type === 'curve' ? a - b : b - a));
      const standard =
        defs
          .filter(d => d.parameters.type === 'straight' && /\bstandard\b|\bfull[- ](?:length|straight)\b/i.test(d.name))
          .map(d => d.parameters.lengthMm!)
          .sort((a, b) => b - a)[0] || sizes[0];
      sizes.forEach((size, i) => {
        const members = bySize.get(size)!,
          color = shade(type === 'curve' ? curves : straights, i),
          r = members
            .map(d => d.name.match(/\bR\d+\b/i)?.[0].toUpperCase())
            .filter(Boolean)
            .sort()[0],
          ratio = size / standard,
          fraction = [2, 3, 4, 8].find(n => Math.abs(ratio - 1 / n) < 0.002),
          lengthLabel = fraction
            ? '1/' + fraction + ' straight'
            : Math.abs(ratio - 1) < 0.00001
              ? 'Full straight'
              : 'Straight',
          label =
            type === 'curve'
              ? (r || 'Curve') + ' · ' + Number(size.toFixed(2)) + ' mm inner radius'
              : lengthLabel + ' · ' + Number(size.toFixed(2)) + ' mm';
        entries.push({ color, label, type, size });
        for (const d of members) colours.set(key + '|' + sizeKey(d), color);
      });
    }
    legends.set(key, entries);
  }
  return {
    colour: d => (eligible(d) ? colours.get(packKey(d) + '|' + sizeKey(d)) : undefined),
    legend: pieces => {
      const keys = new Set(pieces.filter(eligible).map(packKey));
      return [...keys].flatMap(k => legends.get(k) || []);
    },
  };
}
export { eligible, build };
