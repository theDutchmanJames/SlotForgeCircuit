import * as C from './cad-export.ts';
import * as O from './cad-outlines.ts';
import * as F from './core.ts';
import type { SpaceGuide } from './core.ts';
import type { FreeformNode } from './freeform.ts';
import type { Vec } from './routed-spline.ts';
import type { BoardShape } from './table-boards.ts';
import type { StockPlan, StockSheet } from './table-stock.ts';

/** A rectangle in millimetres: a panel, in builder coordinates. */
interface Rect {
  x: number;
  y: number;
  lengthMm: number;
  widthMm: number;
}
/** A clipped span of a path, before its layer is set. */
type CadSegment = Omit<C.CadPath, 'layer'>;
/** A board-built table (table()). */
export type PanelTable = SpaceGuide & { shape: BoardShape };
/** A layout's table and its whole construction drawing, ready to cut into panels (prepare()). */
export interface PreparedPanels {
  table: PanelTable;
  drawing: C.CadDrawing;
}
/** The drawing of one table panel, in its own coordinates (panel()). */
export interface PanelDrawing extends C.CadDrawing {
  panel: { id: string; index: number; name: string; originMm: number[]; lengthMm: number; widthMm: number };
}
/** The panels placed on one stock sheet (stock()). */
export interface SheetDrawing extends C.CadDrawing {
  stockSheet: StockSheet;
}
/** A file in a ZIP archive (zip()). */
export interface ZipFile {
  name: string;
  data: string | Uint8Array | ArrayBuffer | ArrayLike<number>;
}

const B = F.Routed.Table.Boards,
  EPS = 1e-8,
  TAU = 2 * Math.PI;
const inside = (p: Vec, r: Rect) =>
  p[0] >= r.x - EPS && p[1] >= r.y - EPS && p[0] <= r.x + r.lengthMm + EPS && p[1] <= r.y + r.widthMm + EPS;
// Split analytic segments at intersections with the four panel edges. Circular
// arcs retain their exact circle and fractional bulge; no visual clip masks.
function clipSegment(a: Vec, b: Vec, bulge: number, r: Rect) {
  const cuts = [0, 1];
  let at: (t: number) => Vec;
  if (!bulge) {
    at = t => a.map((v, i) => v + (b[i] - v) * t);
    for (const [axis, values] of [
      [0, [r.x, r.x + r.lengthMm]],
      [1, [r.y, r.y + r.widthMm]],
    ] as [number, number[]][])
      if (Math.abs(b[axis] - a[axis]) > EPS)
        for (const v of values) {
          const t = (v - a[axis]) / (b[axis] - a[axis]);
          if (t > 0 && t < 1) cuts.push(t);
        }
  } else {
    const arc = C.arc(a, b, bulge),
      start = Math.atan2(a[1] - arc.center[1], a[0] - arc.center[0]);
    at = t =>
      t === 0
        ? a
        : t === 1
          ? b
          : [
              arc.center[0] + arc.radius * Math.cos(start + arc.sweep * t),
              arc.center[1] + arc.radius * Math.sin(start + arc.sweep * t),
            ];
    const add = (angle: number) => {
      const delta = (((Math.sign(arc.sweep) * (angle - start)) % TAU) + TAU) % TAU,
        t = delta / Math.abs(arc.sweep);
      if (t > EPS && t < 1 - EPS) cuts.push(t);
    };
    for (const x of [r.x, r.x + r.lengthMm]) {
      const n = (x - arc.center[0]) / arc.radius;
      if (n >= -1 - EPS && n <= 1 + EPS) {
        const angle = Math.acos(Math.max(-1, Math.min(1, n)));
        add(angle);
        add(-angle);
      }
    }
    for (const y of [r.y, r.y + r.widthMm]) {
      const n = (y - arc.center[1]) / arc.radius;
      if (n >= -1 - EPS && n <= 1 + EPS) {
        const angle = Math.asin(Math.max(-1, Math.min(1, n)));
        add(angle);
        add(Math.PI - angle);
      }
    }
  }
  cuts.sort((a, b) => a - b);
  const ts = cuts.filter((t, i) => !i || t - cuts[i - 1] > 1e-10),
    out: CadSegment[] = [];
  const snap = (p: Vec) =>
    p.map((v, i) => {
      const low = i ? r.y : r.x,
        high = low + (i ? r.widthMm : r.lengthMm);
      return Math.abs(v - low) < EPS ? low : Math.abs(v - high) < EPS ? high : v;
    });
  for (let i = 1; i < ts.length; i++) {
    const t0 = ts[i - 1],
      t1 = ts[i];
    if (!inside(at((t0 + t1) / 2), r)) continue;
    const from = snap(at(t0)),
      to = snap(at(t1));
    if (F.dist(from, to) < EPS) continue;
    out.push({ points: [from, to], bulges: [bulge ? Math.tan(Math.atan(bulge) * (t1 - t0)) : 0, 0], closed: false });
  }
  return out;
}
function clipPath(path: C.CadPath, r: Rect): C.CadPath[] {
  const out: C.CadPath[] = [];
  for (let i = 0; i < path.points.length - (path.closed ? 0 : 1); i++)
    for (const segment of clipSegment(path.points[i], path.points[(i + 1) % path.points.length], path.bulges[i], r))
      out.push({ ...segment, layer: path.layer });
  return C.join(out).paths;
}
// any: an untrusted layout, checked by validateSpaceGuide and validateLayout
function table(raw: any): PanelTable {
  const g = F.validateSpaceGuide(raw.workspace?.spaceGuide) as PanelTable;
  if (g?.kind !== 'table' || g.shape?.type !== 'boards')
    throw Error('Create boards in Table Designer before exporting panels.');
  const problems = B.issues(g.shape);
  if (problems.length) throw Error('Resolve overlapping boards before exporting: ' + problems.join(' '));
  return g;
}
function prepare(raw: unknown, config?: Record<string, unknown>): PreparedPanels {
  const g = table(raw),
    clean = F.validateLayout(raw);
  if (
    clean.pieces.some(
      p =>
        (p.elevation?.startMm || 0) !== 0 ||
        (p.elevation?.endMm || 0) !== 0 ||
        clean.definitions[p.definitionId].parameters.freeform?.nodes.some((n: FreeformNode) => (n.heightMm || 0) !== 0)
    )
  )
    throw Error(
      'Panel export currently supports flat layouts only. Heights and bridges need explicit board assignment; use the whole-layout CAD export for a clearly labelled XY reference.'
    );
  return { table: g, drawing: C.build(raw, { ...config, table: true, scale: false }) };
}
function panel(prepared: PreparedPanels, id: string): PanelDrawing {
  const { drawing, table: g } = prepared,
    b = g.shape.boards.find(b => b.id === id);
  if (!b) throw Error('Choose an existing table panel.');
  const r = { ...b, x: g.x + b.x, y: g.y + b.y },
    cuts = drawing.config.cuts,
    // Each panel gets a cut line round its own edge, in place of the one round the whole table.
    paths = drawing.paths
      .filter(p => !['TABLE', 'SCALE_CHECK', 'CUT_EDGE'].includes(p.layer))
      .flatMap(p => clipPath(p, r)),
    world = paths.map(p => ({ ...p, points: p.points.map(([x, y]) => [x - r.x, y - r.y]) }));
  const outline = B.rectangle({ x: 0, y: 0, lengthMm: b.lengthMm, widthMm: b.widthMm });
  world.push({ layer: 'TABLE', points: outline, bulges: [0, 0, 0, 0], closed: true });
  if (cuts)
    world.push({ layer: 'CUT_EDGE', ...O.aroundRectangle(b.lengthMm, b.widthMm, cuts.edgeCutterMm), closed: true });
  // The cut line runs outside the panel; the origin stays the panel's own corner.
  const margin = (cuts?.edgeCutterMm || 0) / 2;
  const index = g.shape.boards.indexOf(b) + 1,
    layerIds = Object.keys(C.layers).filter(id => world.some(p => p.layer === id)),
    seamPaths = paths.filter(
      p =>
        p.layer === 'SLOT_CENTRES' &&
        p.points.some((a, i) => {
          if ((i === p.points.length - 1 && !p.closed) || p.bulges[i]) return false;
          const c = p.points[(i + 1) % p.points.length];
          return (
            [r.x, r.x + r.lengthMm].some(x => Math.abs(a[0] - x) < EPS && Math.abs(c[0] - x) < EPS) ||
            [r.y, r.y + r.widthMm].some(y => Math.abs(a[1] - y) < EPS && Math.abs(c[1] - y) < EPS)
          );
        })
    );
  return {
    ...drawing,
    title: drawing.title + ' · Panel ' + index + ' · ' + b.name,
    paths: world.map((p, i) => ({ ...p, id: p.layer.toLowerCase() + '-' + (i + 1) })),
    bounds: [-margin || 0, -margin || 0, b.lengthMm + 2 * margin, b.widthMm + 2 * margin],
    layers: layerIds.map(id => ({ id, ...C.layers[id as C.LayerId], paths: world.filter(p => p.layer === id).length })),
    config: { ...drawing.config, table: true, scale: false },
    panel: { id: b.id, index, name: b.name, originMm: [r.x, r.y], lengthMm: b.lengthMm, widthMm: b.widthMm },
    messages: [
      ...drawing.messages,
      'Panel ' +
        index +
        '; local origin is its top-left corner. Assembly origin in builder millimetres: ' +
        Number(r.x.toFixed(3)) +
        ', ' +
        Number(r.y.toFixed(3)) +
        (cuts
          ? '. Paths are clipped to the exact panel boundary; the cut line round it is for the edge cutter.'
          : '. Paths are clipped to the exact panel boundary; no kerf or cutter compensation is applied.'),
      ...(seamPaths.length ? ['A slot follows a panel edge. Move that seam before manufacturing.'] : []),
    ],
  };
}
// Offline ZIP writer (stored entries, UTF-8 names), with CRC and size guards.
function zip(files: ZipFile[]) {
  const enc = new TextEncoder(),
    chunks: Uint8Array[] = [],
    central: Uint8Array[] = [];
  let offset = 0;
  const crcTable = Array.from({ length: 256 }, (_, i) => {
    for (let j = 0; j < 8; j++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0);
    return i >>> 0;
  });
  const crc = (data: Uint8Array) => {
    let c = 0xffffffff;
    for (const v of data) c = crcTable[(c ^ v) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const bytes = (n: number) => {
    const data = new Uint8Array(n);
    return { data, v: new DataView(data.buffer) };
  };
  const names = new Set<string>();
  for (const f of files) {
    if (
      typeof f.name !== 'string' ||
      f.name.startsWith('/') ||
      f.name.includes('..') ||
      f.name.includes('\\') ||
      names.has(f.name)
    )
      throw Error('Invalid or duplicate ZIP filename.');
    names.add(f.name);
    const name = enc.encode(f.name),
      data =
        typeof f.data === 'string'
          ? enc.encode(f.data)
          : f.data instanceof Uint8Array
            ? f.data
            : new Uint8Array(f.data);
    if (offset + data.length > 128 * 1024 * 1024) throw Error('Panel ZIP exceeds 128 MB. Export panels individually.');
    const checksum = crc(data),
      h = bytes(30 + name.length),
      c = bytes(46 + name.length);
    h.v.setUint32(0, 0x04034b50, true);
    h.v.setUint16(4, 20, true);
    h.v.setUint16(6, 0x800, true);
    h.v.setUint16(12, 33, true);
    h.v.setUint32(14, checksum, true);
    h.v.setUint32(18, data.length, true);
    h.v.setUint32(22, data.length, true);
    h.v.setUint16(26, name.length, true);
    h.data.set(name, 30);
    c.v.setUint32(0, 0x02014b50, true);
    c.v.setUint16(4, 20, true);
    c.v.setUint16(6, 20, true);
    c.v.setUint16(8, 0x800, true);
    c.v.setUint16(14, 33, true);
    c.v.setUint32(16, checksum, true);
    c.v.setUint32(20, data.length, true);
    c.v.setUint32(24, data.length, true);
    c.v.setUint16(28, name.length, true);
    c.v.setUint32(42, offset, true);
    c.data.set(name, 46);
    chunks.push(h.data, data);
    central.push(c.data);
    offset += h.data.length + data.length;
  }
  const size = central.reduce((n, a) => n + a.length, 0),
    end = bytes(22);
  end.v.setUint32(0, 0x06054b50, true);
  end.v.setUint16(8, files.length, true);
  end.v.setUint16(10, files.length, true);
  end.v.setUint32(12, size, true);
  end.v.setUint32(16, offset, true);
  const output = new Uint8Array(offset + size + 22);
  let pos = 0;
  for (const chunk of [...chunks, ...central, end.data]) {
    output.set(chunk, pos);
    pos += chunk.length;
  }
  return output;
}
function manifest(prepared: PreparedPanels) {
  return {
    format: 'slotforge.table-panels',
    version: 1,
    units: 'mm',
    coordinates: 'builder-world-positive-y-down',
    title: prepared.drawing.title,
    kerfCompensationMm: 0,
    panels: prepared.table.shape.boards.map((b, i) => ({
      number: i + 1,
      id: b.id,
      name: b.name,
      originMm: [prepared.table.x + b.x, prepared.table.y + b.y],
      lengthMm: b.lengthMm,
      widthMm: b.widthMm,
      files: ['svg', 'dxf'].map(ext => 'panel-' + String(i + 1).padStart(3, '0') + '.' + ext),
    })),
  };
}
function stock(prepared: PreparedPanels) {
  const settings = prepared.table.shape.planning,
    cuts = prepared.drawing.config.cuts;
  if (!settings) throw Error('Save sheet settings in Table Designer → Splits & stock sheets first.');
  const plan = B.Stock.pack(prepared.table.shape.boards, settings);
  if (plan.unplaced.length)
    throw Error(
      'Some panels do not fit the saved sheet / transport limits. Review Splits & stock sheets: ' +
        plan.unplaced.map(p => p.name + ' (' + p.reason + ')').join(', ')
    );
  const models = new Map<string, ReturnType<typeof panel>>(
      prepared.table.shape.boards.map(b => [b.id, panel(prepared, b.id)])
    ),
    drawings = plan.sheets.map((sheet): SheetDrawing => {
      const paths: C.CadPath[] = [];
      for (const placement of sheet.placements) {
        // Every placed panel is one of the table's boards.
        const m = models.get(placement.id)!;
        for (const path of m.paths)
          paths.push({
            ...path,
            id: 'panel-' + placement.number + '-' + path.id,
            points: path.points.map(([x, y]) =>
              placement.rotationDeg === 90
                ? [placement.x + m.panel.widthMm - y, placement.y + x]
                : [placement.x + x, placement.y + y]
            ),
          });
      }
      const points = B.rectangle({ x: 0, y: 0, lengthMm: settings.sheetLengthMm, widthMm: settings.sheetWidthMm });
      paths.unshift({ id: 'stock-boundary', layer: 'STOCK_SHEET', points, bulges: [0, 0, 0, 0], closed: true });
      const ids = Object.keys(C.layers).filter(id => paths.some(p => p.layer === id));
      return {
        ...prepared.drawing,
        title: prepared.drawing.title + ' · Stock sheet ' + sheet.number,
        paths,
        bounds: [0, 0, settings.sheetLengthMm, settings.sheetWidthMm],
        layers: ids.map(id => ({ id, ...C.layers[id as C.LayerId], paths: paths.filter(p => p.layer === id).length })),
        stockSheet: sheet,
        config: { ...prepared.drawing.config, table: true, scale: false },
        messages: [
          ...prepared.drawing.messages,
          'Stock sheet ' +
            sheet.number +
            '. Panel boundaries are finished dimensions; ' +
            settings.gapMm +
            ' mm separation and ' +
            settings.marginMm +
            ' mm edge margin are reserved. ' +
            (cuts
              ? cuts.edgeCutterMm > settings.gapMm
                ? 'WARNING: the ' +
                  cuts.edgeCutterMm +
                  ' mm edge cutter is wider than the gap and would cut into the next panel. '
                : 'Cut lines are for the edge cutter. '
              : 'No kerf compensation. ') +
            'No toolpaths or cut ordering. Use assembly.json and the PDF to identify panels. Clockwise rotations preserve slot and conductor geometry.',
        ],
      };
    });
  return { plan, drawings };
}
/** The stock part of the manifest: the sheet plan and the files each sheet is exported to. */
export interface StockManifest {
  settings: StockPlan['settings'];
  algorithm: string;
  panelAreaMm2: number;
  stockAreaMm2: number;
  utilization: number;
  sheets: (StockPlan['sheets'][number] & { files: string[] })[];
}
function stockManifest(prepared: PreparedPanels, result: ReturnType<typeof stock>) {
  const out: ReturnType<typeof manifest> & { stock?: StockManifest } = manifest(prepared);
  out.stock = {
    settings: result.plan.settings,
    algorithm: result.plan.algorithm,
    panelAreaMm2: result.plan.panelAreaMm2,
    stockAreaMm2: result.plan.stockAreaMm2,
    utilization: result.plan.utilization,
    sheets: result.plan.sheets.map(s => ({
      ...s,
      files: ['svg', 'dxf'].map(ext => 'sheet-' + String(s.number).padStart(3, '0') + '.' + ext),
    })),
  };
  return out;
}
export { clipSegment, clipPath, table, prepare, panel, zip, manifest, stock, stockManifest };
