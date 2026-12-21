import * as F from './core.ts';
import * as I from './integration.ts';

/** Everything the exports need from a layout: the prepared layout, pieces, routes, inventory and totals. */
function build(raw: unknown) {
  const layout = I.prepare(raw),
    clean = F.validateLayout(layout),
    pieces = clean.pieces,
    definitions = clean.definitions,
    inventory = new Map<string, { d: SF.PieceDefinition; count: number }>();
  let roads = 0,
    borders = 0,
    references = 0,
    planning = 0,
    length = 0;
  for (const p of pieces) {
    const d = definitions[p.definitionId];
    if (!inventory.has(d.id)) inventory.set(d.id, { d, count: 0 });
    inventory.get(d.id)!.count++;
    if (d.parameters.foldOverride) {
      references++;
      planning++;
    } else if (d.geometry.lanePaths.length) {
      roads++;
      length += d.geometry.centrelineLengthMm;
    } else if (d.parameters.type === 'reference') {
      references++;
      if (d.parameters.planning) planning++;
    } else if (d.parameters.type.endsWith('border')) borders++;
  }
  return {
    routed: F.Routed.materials(pieces, definitions),
    layout,
    title: clean.title,
    pieces,
    definitions,
    network: I.laps(pieces, definitions),
    inventory: [...inventory.values()],
    summary: {
      roads,
      borders,
      references,
      planning,
      length,
      ...(pieces.some(p => definitions[p.definitionId].parameters.type === 'freeform') ? { freeform: true } : {}),
      bounds: F.bounds(pieces, definitions),
      ...(pieces.some(
        p => definitions[p.definitionId].parameters.type === 'freeform' && !definitions[p.definitionId].geometry.valid
      )
        ? { invalidFreeform: true }
        : {}),
    },
  };
}
/** What to export a track from. */
export type TrackExportModel = ReturnType<typeof build>;
/** The track to export: 'current' (the open track) or 'saved:<id>' (a Track Library design). */
async function resolveSource(
  choice: string,
  current: () => unknown,
  getSaved: (id: string) => Promise<{ layout?: unknown } | null | undefined>
): Promise<TrackExportModel> {
  if (choice === 'current') return build(current());
  if (typeof choice === 'string' && choice.startsWith('saved:') && choice.length > 6) {
    const record = await getSaved(choice.slice(6));
    if (!record?.layout) throw Error('The selected saved track is unavailable. Choose another track.');
    return build(record.layout);
  }
  throw Error('Choose a track to export.');
}
/** The lap of every lane: also with loops side by side or joints closed by hand, which other apps do not get. */
function lapsOf(layout: {
  track?: { lanes: { label: string; lengthMm: number }[] };
  workspace?: object;
}): { label: string; lengthMm: number }[] {
  const laps = (layout.workspace as { laps?: { label: string; lengthMm: number }[] } | undefined)?.laps;
  return layout.track?.lanes.length ? layout.track.lanes : laps || [];
}
function filename(title: string): string {
  return (title || 'Track').replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').slice(0, 90) || 'Track';
}
function portableJSON(
  raw: unknown,
  maxBytes = 5 * 1024 * 1024
): { text: string; bytes: number; geometryIncluded: boolean } {
  if (!Number.isInteger(maxBytes) || maxBytes < 1) throw Error('Invalid JSON export size limit.');
  const layout = I.prepare(raw);
  let text = JSON.stringify(layout, null, 2),
    bytes = new TextEncoder().encode(text).length,
    geometryIncluded = true;
  if (bytes > maxBytes) {
    const compact = { ...layout } as { preparedGeometry?: unknown };
    delete compact.preparedGeometry;
    text = JSON.stringify(compact, null, 2);
    bytes = new TextEncoder().encode(text).length;
    geometryIncluded = false;
  }
  if (bytes > maxBytes)
    throw Error(
      'Layout JSON exceeds the import size limit, even without generated geometry. Reduce embedded artwork or use Storage to download a full workspace backup.'
    );
  return { text, bytes, geometryIncluded };
}
/** Centreline length of one piece, or null where it has no measured slot length. */
function pieceLength(d: SF.PieceDefinition): number | null {
  return d.parameters.foldOverride ||
    d.parameters.type === 'reference' ||
    (d.parameters.type === 'freeform' && !d.geometry.valid)
    ? null
    : d.geometry.centrelineLengthMm;
}
function csv(model: Pick<TrackExportModel, 'inventory'>): string {
  const quote = (s: unknown) => '"' + String(s).replaceAll('"', '""') + '"',
    safe = (s: unknown) => (/^(?:\s*[=+@-]|[\t\r\n])/.test(String(s)) ? "'" + s : s);
  const rows = [
    ['Piece', 'Product code', 'Pack', 'Quantity', 'Type', 'Centreline mm per piece', 'Measurement basis'],
    ...model.inventory.map(({ d, count }) => [
      safe(d.name),
      safe(d.sku || ''),
      safe(d.pack),
      count,
      d.parameters.type,
      pieceLength(d) ?? '',
      d.parameters.foldOverride ? 'planning-only fold override' : d.status,
    ]),
  ];
  return '\uFEFF' + rows.map(r => r.map(quote).join(',')).join('\r\n');
}
export { build, lapsOf, resolveSource, filename, csv, portableJSON, pieceLength };
