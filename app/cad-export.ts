import * as F from './core.ts';
import * as O from './cad-outlines.ts';
import * as X from './track-exports.ts';
import * as C from './routed-checks.ts';
import type { Vec } from './routed-spline.ts';

/** Which layers a CAD export draws (options()). */
export interface CadOptions {
  slots: boolean;
  slotEdges: boolean;
  conductors: boolean;
  surfaces: boolean;
  table: boolean;
  timing: boolean;
  scale: boolean;
  /** One outline round all joined pieces. Left out of files made without it, as are the cut lines. */
  outline?: true;
  /** Where the centre of the cutter runs, for cutters of these diameters. */
  cuts?: { slotCutterMm: number; edgeCutterMm: number };
}
/** The layers that are simply on or off. */
type CadToggle = Exclude<keyof CadOptions, 'outline' | 'cuts'>;
/** A layer id: a key of layers. */
export type LayerId = keyof typeof layers;
/** A polyline on one layer; bulges[i] is the DXF bulge of the span from points[i] (0 = straight). */
export interface CadPath {
  layer: string;
  points: Vec[];
  bulges: number[];
  closed?: boolean;
  id?: string;
}
/** A layer used in a drawing, with how many paths it has. */
export interface CadLayer {
  id: string;
  label: string;
  color: string;
  aci: number;
  paths: number;
}
/** A routed construction drawing (build()), ready for serializeSVG() or serializeDXF(). */
export interface CadDrawing {
  format: string;
  version: number;
  title: string;
  units: string;
  paths: CadPath[];
  /** [x, y, width, height] in millimetres. */
  bounds: number[];
  layers: CadLayer[];
  config: CadOptions;
  routedSections: number;
  excluded: number;
  tableAvailable: boolean;
  timingAvailable: boolean;
  removedCaps: number;
  openSlots: number;
  messages: string[];
  routedProfiles: Record<string, unknown>[];
  /** Spot heights [x, y, zMm], when the layout has heights. */
  heights?: number[][];
  sampled: boolean;
}
/** Points and bulges of one edge, in a piece's own coordinates. */
interface LocalPath {
  points: Vec[];
  bulges: number[];
}

const R = F.Routed,
  S = R.Spline,
  TOL = 0.00001;
const defaults: Record<CadToggle, boolean> = {
  slots: true,
  slotEdges: false,
  conductors: false,
  surfaces: true,
  table: true,
  timing: false,
  scale: false,
};
const layers = {
  STOCK_SHEET: { label: 'Stock sheet boundary', color: '#7b8794', aci: 8 },
  SLOT_CENTRES: { label: 'Slot centrelines', color: '#2563a5', aci: 5 },
  SLOT_EDGES: { label: 'Slot edges', color: '#cc4040', aci: 1 },
  BRAID_EDGES: { label: 'Braid edges', color: '#946300', aci: 3 },
  TAPE_EDGES: { label: 'Copper tape edges', color: '#a35722', aci: 30 },
  SURFACE_EDGES: { label: 'Track surface contours', color: '#444c55', aci: 7 },
  MERGED_OUTLINE: { label: 'Merged track outline', color: '#1f7a4d', aci: 94 },
  TABLE: { label: 'Table outline', color: '#7b8794', aci: 8 },
  CUT_EDGE: { label: 'Cut line: outside edge', color: '#b0227a', aci: 220 },
  CUT_SLOTS: { label: 'Cut line: slots', color: '#d1499b', aci: 6 },
  CUT_BRAID: { label: 'Cut line: braid recess', color: '#7a3fb0', aci: 200 },
  TIMING_LINE: { label: 'Timing reference', color: '#8947ac', aci: 6 },
  SCALE_CHECK: { label: '100 mm scale check', color: '#111827', aci: 7 },
};
const number = (v: number) => {
  if (!Number.isFinite(v)) throw Error('CAD geometry must contain finite coordinates.');
  return String(Number(v.toFixed(6)));
};
const bulgeNumber = (v: number) => String(Number(v.toFixed(12)));
const xml = (v: unknown) =>
  String(v)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
function options(raw: Record<string, unknown> = {}): CadOptions {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid CAD export options.');
  const out: CadOptions = { ...defaults };
  const toggle = (key: string) => {
    if (raw[key] !== undefined && typeof raw[key] !== 'boolean')
      throw Error('CAD layer options must be true or false.');
    return raw[key] as boolean | undefined;
  };
  for (const key of Object.keys(defaults) as CadToggle[]) out[key] = toggle(key) ?? out[key];
  if (toggle('outline')) out.outline = true;
  if (raw.cuts) {
    const { slotCutterMm, edgeCutterMm } = raw.cuts as Record<string, unknown>;
    for (const v of [slotCutterMm, edgeCutterMm])
      if (typeof v !== 'number' || !(v >= 0.1 && v <= 50)) throw Error('Enter a cutter diameter of 0.1–50 mm.');
    out.cuts = { slotCutterMm: slotCutterMm as number, edgeCutterMm: edgeCutterMm as number };
  }
  return out;
}
export function edge(d: SF.PieceDefinition, offset: number): LocalPath {
  const p = d.parameters;
  if (p.type === 'straight')
    return {
      points: [
        [0, offset],
        [p.lengthMm!, offset],
      ],
      bulges: [0, 0],
    };
  if (p.type === 'curve') {
    const r = p.innerRadiusMm! + offset;
    return { points: [F.G.pt(r, 0), F.G.pt(r, F.rad(p.angleDeg!))], bulges: [Math.tan(F.rad(p.angleDeg!) / 4), 0] };
  }
  const points = S.edgePoints(p, d.geometry, offset);
  return { points, bulges: points.map(() => 0) };
}
// Metadata for SlotForge Foundry (optional fields; format and version stay the same).
// The routed profile of each distinct spec, straight from parameters.routed.
const PROFILE_FIELDS: (keyof SF.RoutedProfile)[] = [
  'slotWidthMm',
  'slotDepthMm',
  'conductor',
  'conductorWidthMm',
  'conductorGapMm',
  'recessDepthMm',
  'conductorThicknessMm',
  'boardThicknessMm',
  'laneCount',
  'laneSpacingMm',
];
function routedProfiles(roads: SF.PlacedPiece[], defs: SF.Definitions) {
  const seen = new Map<string, Record<string, unknown>>();
  for (const placement of roads) {
    const q = defs[placement.definitionId].parameters,
      s = q.routed!,
      profile: Record<string, unknown> = {};
    for (const key of PROFILE_FIELDS) if (s[key] !== undefined) profile[key] = s[key];
    // The whole road surface (FreeForm keeps its road width here too), rounded like the heights.
    if (Number.isFinite(q.widthMm)) profile.roadWidthMm = Math.round(q.widthMm * 1000) / 1000;
    const key = JSON.stringify(profile);
    if (!seen.has(key)) seen.set(key, profile);
  }
  return [...seen.values()];
}
// Spot heights of the running surface on every slot centreline: [x, y, zMm] in builder world
// mm (positive Y down, like the paths). Every piece end is kept, and enough points between
// that straight-line interpolation of neighbours stays within HEIGHT_TOLERANCE_MM of the real
// height; a sample also falls at least every HEIGHT_SPACING_MM so a reader finds one close by.
const HEIGHT_TOLERANCE_MM = 0.25,
  HEIGHT_SPACING_MM = 150;
function byDistance(points: Vec[], heightAt: (f: number) => number) {
  const run = [0];
  for (let i = 1; i < points.length; i++) run.push(run[i - 1] + F.dist(points[i - 1], points[i]));
  const total = run.at(-1) || 1;
  return run.map(r => heightAt(r / total));
}
function pieceHeights(placement: SF.PlacedPiece, d: SF.PieceDefinition) {
  const p = d.parameters,
    g = d.geometry,
    lanes: { points: Vec[]; heights: number[] }[] = [];
  if (p.type === 'freeform') {
    const ref = g.reference;
    for (let i = 0; i < g.lanePaths.length; i++) {
      const points = (g.lanePaths[i].segments[0] as SF.PolylineSegment).points;
      lanes.push({
        points,
        heights:
          ref.heightsMm.length === points.length
            ? ref.heightsMm.slice()
            : byDistance(points, f => {
                const at = f * ref.lengthMm;
                let j = ref.distancesMm.findIndex((x: number) => x >= at);
                if (j <= 0) return ref.heightsMm[Math.max(0, j)];
                const a = ref.distancesMm[j - 1],
                  b = ref.distancesMm[j];
                return ref.heightsMm[j - 1] + (ref.heightsMm[j] - ref.heightsMm[j - 1]) * ((at - a) / (b - a || 1));
              }),
      });
    }
  } else {
    const s = F.Elevation.settings(placement.elevation, p.routed!.boardThicknessMm || 10),
      at = (t: number) => F.Elevation.at(s, t);
    for (const offset of p.laneOffsetsMm!) {
      if (p.type === 'straight' || p.type === 'curve') {
        const length = p.type === 'straight' ? p.lengthMm! : F.rad(p.angleDeg!) * (p.innerRadiusMm! + offset),
          n = Math.max(1, Math.ceil(length / HEIGHT_SPACING_MM)),
          points: Vec[] = [],
          heights: number[] = [];
        for (let k = 0; k <= n; k++) {
          const t = k / n;
          points.push(
            p.type === 'straight'
              ? [p.lengthMm! * t, offset]
              : F.G.pt(p.innerRadiusMm! + offset, F.rad(p.angleDeg! * t))
          );
          heights.push(at(t));
        }
        lanes.push({ points, heights });
      } else {
        const points = edge(d, offset).points;
        lanes.push({
          points,
          heights: g.parametersT?.length === points.length ? g.parametersT.map(at) : byDistance(points, at),
        });
      }
    }
  }
  return lanes.map(l => ({ points: l.points.map(q => F.point(q, placement)), heights: l.heights }));
}
// Keeps the first and last sample and only those between that interpolation needs.
function thin(points: Vec[], heights: number[]) {
  const n = points.length,
    run = [0];
  for (let i = 1; i < n; i++) run.push(run[i - 1] + F.dist(points[i - 1], points[i]));
  const keep = [0];
  let a = 0;
  for (let j = a + 2; j < n; j++) {
    let ok = run[j] - run[a] <= HEIGHT_SPACING_MM;
    for (let k = a + 1; ok && k < j; k++) {
      const f = (run[k] - run[a]) / (run[j] - run[a] || 1);
      if (Math.abs(heights[a] + (heights[j] - heights[a]) * f - heights[k]) > HEIGHT_TOLERANCE_MM) ok = false;
    }
    if (!ok) {
      a = j - 1;
      keep.push(a);
    }
  }
  if (n > 1) keep.push(n - 1);
  return keep;
}
const round = (v: number) => Math.round(v * 1000) / 1000 || 0;
function spotHeights(roads: SF.PlacedPiece[], defs: SF.Definitions) {
  const out: number[][] = [];
  for (const placement of roads)
    for (const lane of pieceHeights(placement, defs[placement.definitionId]))
      for (const i of thin(lane.points, lane.heights))
        out.push([round(lane.points[i][0]), round(lane.points[i][1]), round(lane.heights[i])]);
  return out;
}
function reverse(path: CadPath): CadPath {
  const n = path.points.length;
  return {
    ...path,
    points: path.points.slice().reverse(),
    bulges: path.points.map((_, i) => (!path.closed && i === n - 1 ? 0 : -path.bulges[(n - 2 - i + n) % n])),
  };
}
function signature(path: CadPath) {
  return (
    path.layer +
    '|' +
    path.points.map((p, i) => p.map(number).join(',') + ':' + bulgeNumber(path.bulges[i])).join(';') +
    '|' +
    !!path.closed
  );
}
function simplify(path: CadPath): CadPath {
  if (path.closed || path.points.length < 3 || path.bulges.some(Boolean)) return path;
  const a = path.points[0],
    b = path.points.at(-1)!,
    length = F.dist(a, b);
  if (!length) return path;
  if (
    path.points.some(
      p =>
        Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / length > 1e-7 ||
        (p[0] - a[0]) * (p[0] - b[0]) + (p[1] - a[1]) * (p[1] - b[1]) > 0
    )
  )
    return path;
  return { ...path, points: [a, b], bulges: [0, 0] };
}
function join(paths: CadPath[]) {
  const seen = new Set<string>(),
    unique: CadPath[] = [];
  let duplicates = 0;
  for (const input of paths) {
    const p = simplify(input),
      a = signature(p),
      b = signature(reverse(p));
    if (seen.has(a) || seen.has(b)) {
      duplicates++;
      continue;
    }
    seen.add(a);
    unique.push(p);
  }
  const closed = unique.filter(p => p.closed),
    open = unique.filter(p => !p.closed),
    nodes: Vec[] = [],
    buckets = new Map<string, number[]>(),
    adj = new Map<number, number[]>();
  function node(point: Vec, layer: string) {
    const cell = point.map(v => Math.floor(v / TOL));
    for (let x = -1; x <= 1; x++)
      for (let y = -1; y <= 1; y++)
        for (const i of buckets.get(layer + '|' + (cell[0] + x) + ',' + (cell[1] + y)) || [])
          if (F.dist(point, nodes[i]) < TOL) return i;
    const i = nodes.length;
    nodes.push(point);
    const key = layer + '|' + cell.join(',');
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(i);
    return i;
  }
  const ends = open.map((p, i) => {
    const a = node(p.points[0], p.layer),
      b = node(p.points.at(-1)!, p.layer);
    for (const n of [a, b]) {
      if (!adj.has(n)) adj.set(n, []);
      adj.get(n)!.push(i);
    }
    return [a, b];
  });
  const used = new Set<number>(),
    result = closed.slice();
  function trace(first: number, start: number) {
    let current = first,
      at = start,
      out: CadPath | null = null;
    const origin = start;
    while (!used.has(current)) {
      used.add(current);
      const [a, b] = ends[current],
        part = a === at ? open[current] : reverse(open[current]),
        next = a === at ? b : a;
      if (!out) out = { ...part, points: part.points.slice(), bulges: part.bulges.slice() };
      else {
        out.bulges[out.bulges.length - 1] = part.bulges[0];
        out.points.push(...part.points.slice(1));
        out.bulges.push(...part.bulges.slice(1));
      }
      if (next === origin && adj.get(next)!.length === 2) {
        out.closed = true;
        out.points.pop();
        out.bulges.pop();
        break;
      }
      if (adj.get(next)!.length !== 2) break;
      const candidate = adj.get(next)!.find(i => !used.has(i));
      if (candidate === undefined) break;
      at = next;
      current = candidate;
    }
    if (out) result.push(out);
  }
  for (let i = 0; i < open.length; i++)
    if (!used.has(i)) {
      const [a, b] = ends[i];
      if (adj.get(a)!.length !== 2 || adj.get(b)!.length !== 2) trace(i, adj.get(a)!.length !== 2 ? a : b);
    }
  for (let i = 0; i < open.length; i++) if (!used.has(i)) trace(i, ends[i][0]);
  return { paths: result, duplicates, junctions: [...adj.values()].filter(v => v.length > 2).length };
}
function arc(a: Vec, b: Vec, bulge: number) {
  const chord = F.dist(a, b),
    radius = (chord * (1 + bulge * bulge)) / (4 * Math.abs(bulge)),
    dx = b[0] - a[0],
    dy = b[1] - a[1],
    h = (1 - bulge * bulge) / (4 * bulge);
  return { radius, center: [(a[0] + b[0]) / 2 - dy * h, (a[1] + b[1]) / 2 + dx * h], sweep: 4 * Math.atan(bulge) };
}
function bounds(paths: CadPath[]) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  const add = (p: Vec) => {
    x0 = Math.min(x0, p[0]);
    y0 = Math.min(y0, p[1]);
    x1 = Math.max(x1, p[0]);
    y1 = Math.max(y1, p[1]);
  };
  for (const p of paths) {
    p.points.forEach(add);
    for (let i = 0; i < p.points.length - (p.closed ? 0 : 1); i++) {
      const bulge = p.bulges[i];
      if (!bulge) continue;
      const a = p.points[i],
        b = p.points[(i + 1) % p.points.length],
        c = arc(a, b, bulge),
        start = Math.atan2(a[1] - c.center[1], a[0] - c.center[0]);
      for (const angle of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
        const delta = (((Math.sign(c.sweep) * (angle - start)) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        if (delta <= Math.abs(c.sweep) + 1e-10)
          add([c.center[0] + c.radius * Math.cos(angle), c.center[1] + c.radius * Math.sin(angle)]);
      }
    }
  }
  return [x0, y0, x1 - x0, y1 - y0];
}
// any: untrusted design snapshot (open track or saved library track), checked by TrackExports.build()
function info(raw: any) {
  const model = X.build(raw),
    roads = model.pieces.filter(p => model.definitions[p.definitionId].parameters.routed);
  if (!roads.length) throw Error('SVG / DXF construction export needs at least one routed section.');
  return {
    title: model.title,
    routedSections: roads.length,
    excluded: model.pieces.length - roads.length,
    surfacesAvailable: roads.some(
      p => model.definitions[p.definitionId].parameters.routed!.constructionMode !== 'table'
    ),
    tableAvailable: model.layout.workspace?.spaceGuide?.kind === 'table',
    timingAvailable: roads.some(p => p.id === model.layout.timing.startFinish?.pieceId),
    // The narrowest slot: the widest slot cutter that fits everywhere.
    slotWidthMm: Math.min(...roads.map(p => model.definitions[p.definitionId].parameters.routed!.slotWidthMm)),
  };
}
// any: untrusted design snapshot, checked by TrackExports.build()
function build(raw: any, requested?: Record<string, unknown>): CadDrawing {
  const model = X.build(raw),
    config = options(requested),
    { pieces, definitions: defs } = model,
    roads = pieces.filter(p => defs[p.definitionId].parameters.routed);
  if (!roads.length) throw Error('SVG / DXF construction export needs at least one routed section.');
  if (roads.some(p => defs[p.definitionId].parameters.foldOverride))
    throw Error(
      'Repair planning-only fold overrides and turn them off before exporting SVG / DXF construction geometry. Use PDF or PNG for a planning picture.'
    );
  let vertexCount = 0;
  const paths: CadPath[] = [],
    push = (path: CadPath) => {
      vertexCount += path.points.length;
      if (vertexCount > 1000000)
        throw Error('CAD export exceeds one million vertices. Select fewer layers or use a smaller layout.');
      paths.push(path);
    },
    net = F.connections(roads, defs),
    byId = new Map<string, SF.PlacedPiece>(roads.map(p => [p.id, p]));
  let removedCaps = 0;
  const add = (local: LocalPath, placement: SF.PlacedPiece, layer: string, closed = false) =>
    push({
      layer,
      points: local.points.map(p => F.point(p, placement)),
      bulges: local.bulges.map(b => b * (placement.flip ? -1 : 1)),
      closed,
    });
  function cap(p: SF.PlacedPiece, index: number) {
    const d = defs[p.definitionId],
      a = edge(d, 0),
      b = edge(d, d.parameters.widthMm);
    return [a.points[index ? a.points.length - 1 : 0], b.points[index ? b.points.length - 1 : 0]].map(q =>
      F.point(q, p)
    );
  }
  const footprints: Vec[][] = [],
    tooWide = new Set<string>();
  // The passes of the slot cutter, as offsets from a slot's centre.
  function grooves(s: SF.RoutedProfile): [offset: number, layer: 'CUT_SLOTS' | 'CUT_BRAID'][] {
    if (!config.cuts) return [];
    const cutter = config.cuts.slotCutterMm,
      out: [number, 'CUT_SLOTS' | 'CUT_BRAID'][] = [],
      slot = O.passes(s.slotWidthMm, cutter);
    if (slot) out.push(...slot.map((o): [number, 'CUT_SLOTS'] => [o, 'CUT_SLOTS']));
    else tooWide.add('the ' + s.slotWidthMm + ' mm slot');
    if (s.conductor === 'braid' && s.recessDepthMm > 0) {
      const recess = O.passes(s.conductorWidthMm, cutter),
        delta = s.slotWidthMm / 2 + s.conductorGapMm + s.conductorWidthMm / 2;
      if (recess)
        for (const side of [-1, 1])
          out.push(...recess.map((o): [number, 'CUT_BRAID'] => [side * delta + o, 'CUT_BRAID']));
      else tooWide.add('the ' + s.conductorWidthMm + ' mm braid recess');
    }
    return out;
  }
  for (const placement of roads) {
    const d = defs[placement.definitionId],
      p = d.parameters,
      s = p.routed!;
    if (p.type === 'freeform') {
      if (!d.geometry.valid) throw Error('Repair the invalid FreeForm draft before exporting construction geometry.');
      const closed = p.freeform!.closed,
        put = (i: number, delta: number, layer: string) => {
          let points = F.FreeForm.edge(d, i, delta);
          if (closed) points = points.slice(0, -1);
          add({ points, bulges: points.map(() => 0) }, placement, layer, closed);
        };
      for (let i = 0; i < d.geometry.lanePaths.length; i++) {
        if (config.slots) put(i, 0, 'SLOT_CENTRES');
        if (config.slotEdges) for (const side of [-1, 1]) put(i, (side * s.slotWidthMm) / 2, 'SLOT_EDGES');
        if (config.conductors) {
          const delta = s.slotWidthMm / 2 + s.conductorGapMm + s.conductorWidthMm / 2;
          for (const side of [-1, 1])
            for (const boundary of [-1, 1])
              put(
                i,
                side * delta + (boundary * s.conductorWidthMm) / 2,
                s.conductor === 'braid' ? 'BRAID_EDGES' : 'TAPE_EDGES'
              );
        }
        for (const [offset, layer] of grooves(s)) put(i, offset, layer);
      }
      continue;
    }
    for (const offset of p.laneOffsetsMm!) {
      if (config.slots) add(edge(d, offset), placement, 'SLOT_CENTRES');
      if (config.slotEdges)
        for (const side of [-1, 1]) add(edge(d, offset + (side * s.slotWidthMm) / 2), placement, 'SLOT_EDGES');
      if (config.conductors) {
        const delta = s.slotWidthMm / 2 + s.conductorGapMm + s.conductorWidthMm / 2;
        for (const side of [-1, 1])
          for (const boundary of [-1, 1])
            add(
              edge(d, offset + side * delta + (boundary * s.conductorWidthMm) / 2),
              placement,
              s.conductor === 'braid' ? 'BRAID_EDGES' : 'TAPE_EDGES'
            );
      }
      for (const [delta, layer] of grooves(s)) add(edge(d, offset + delta), placement, layer);
    }
    if ((config.outline || config.cuts) && s.constructionMode !== 'table')
      footprints.push(O.footprint(edge(d, 0), edge(d, p.widthMm)).map(q => F.point(q, placement)));
    if (config.surfaces && s.constructionMode !== 'table') {
      add(edge(d, 0), placement, 'SURFACE_EDGES');
      add(edge(d, p.widthMm), placement, 'SURFACE_EDGES');
      for (const index of [0, 1]) {
        const ends = cap(placement, index),
          link = net.links.get(placement.id + ':' + index),
          other =
            link && defs[byId.get(link.pieceId)!.definitionId].parameters.routed!.constructionMode !== 'table'
              ? cap(byId.get(link.pieceId)!, link.index)
              : null;
        if (
          other &&
          ((F.dist(ends[0], other[0]) < TOL && F.dist(ends[1], other[1]) < TOL) ||
            (F.dist(ends[0], other[1]) < TOL && F.dist(ends[1], other[0]) < TOL))
        ) {
          removedCaps++;
          continue;
        }
        push({ layer: 'SURFACE_EDGES', points: ends, bulges: [0, 0], closed: false });
      }
    }
  }
  const table = model.layout.workspace?.spaceGuide,
    tableAvailable = table?.kind === 'table';
  if (config.table && tableAvailable)
    for (const points of F.Routed.Table.contours(table))
      push({ layer: 'TABLE', points, bulges: points.map(() => 0), closed: true });
  // One outline round the joined pieces, and the outside cut round it. A tabletop is cut along the table's edge.
  const cutter = config.cuts?.edgeCutterMm || 0;
  let narrow = 0;
  if (footprints.length) {
    const merged = O.outline(footprints, cutter);
    if (config.outline) for (const c of merged.outline) push({ layer: 'MERGED_OUTLINE', ...c, closed: true });
    for (const c of merged.cut) push({ layer: 'CUT_EDGE', ...c, closed: true });
    narrow += merged.narrow;
  }
  if (cutter && tableAvailable && footprints.length < roads.length) {
    const board = O.outline(F.Routed.Table.contours(table), cutter, true);
    for (const c of board.cut) push({ layer: 'CUT_EDGE', ...c, closed: true });
    narrow += board.narrow;
  }
  const timing = model.layout.timing.startFinish,
    piece = timing && byId.get(timing.pieceId);
  let timingAvailable = !!piece;
  if (config.timing && piece) {
    const d = defs[piece.definitionId],
      p = d.parameters,
      f = timing.fraction,
      ends =
        p.type === 'freeform'
          ? // Valid: an invalid FreeForm draft stopped the export above.
            F.FreeForm.crossSection(d, f)!
          : p.type === 'routed-spline'
            ? S.crossSection(p, d.geometry, f)
            : p.type === 'straight'
              ? [
                  [f * p.lengthMm!, 0],
                  [f * p.lengthMm!, p.widthMm],
                ]
              : [
                  F.G.pt(p.innerRadiusMm!, F.rad(p.angleDeg! * f)),
                  F.G.pt(p.innerRadiusMm! + p.widthMm, F.rad(p.angleDeg! * f)),
                ];
    add({ points: ends, bulges: [0, 0] }, piece, 'TIMING_LINE');
  }
  if (!paths.length) throw Error('Choose at least one available geometry layer.');
  const joined = join(paths),
    drawing = joined.paths;
  if (config.scale) {
    const b = bounds(drawing),
      x = b[0],
      y = b[1] + b[3] + 20;
    for (const points of [
      [
        [x, y],
        [x + 100, y],
      ],
      [
        [x, y - 5],
        [x, y + 5],
      ],
      [
        [x + 100, y - 5],
        [x + 100, y + 5],
      ],
    ])
      drawing.push({ layer: 'SCALE_CHECK', points, bulges: [0, 0], closed: false });
  }
  const extent = bounds(drawing),
    messages = C.checks(roads, defs, tableAvailable ? table : null)
      .filter(i => i.code !== 'conductor-height')
      .map(i => i.message),
    excluded = pieces.length - roads.length;
  const elevated = F.Elevation.active(pieces, defs);
  if (elevated)
    messages.push(
      'Height plan exported as XY projection only. Do not route overlapping bridge paths into a single flat board. Heights, ramp lengths and slopes are not encoded as 3D CAD; spot heights are carried in the file metadata for SlotForge Foundry.',
      ...F.Elevation.checks(pieces, defs, F).map(i => i.message)
    );
  if (roads.some(p => defs[p.definitionId].parameters.routed!.constructionMode === 'table'))
    messages.unshift(
      'Tabletop routing has no separate piece outlines. Use the table outline for the board boundary; only slots and conductor geometry are exported for tabletop sections.'
    );
  if (excluded) messages.unshift(excluded + ' non-routed piece(s) excluded from construction geometry.');
  if (joined.duplicates) messages.push(joined.duplicates + ' duplicate path(s) removed.');
  if (joined.junctions)
    messages.push(joined.junctions + ' CAD junction(s) have multiple branches; paths were left separate.');
  const openSlots = drawing.filter(p => p.layer === 'SLOT_CENTRES' && !p.closed).length * 2;
  if (openSlots) messages.push(openSlots + ' open CAD slot ends. Gaps above 0.00001 mm are retained.');
  if (config.conductors)
    messages.push(
      'Conductor boundaries use the entered braid/tape width; recess clearance and cutter compensation are not added.'
    );
  if (config.outline)
    messages.push(
      'The merged outline joins pieces that touch or overlap and closes gaps up to ' + O.CLOSE_GAP + ' mm between them.'
    );
  if (config.cuts) {
    messages.push(cutNote(config.cuts) + ' Depths, tabs and the order of cutting are up to your CAM program.');
    for (const groove of tooWide)
      messages.push('The ' + config.cuts.slotCutterMm + ' mm slot cutter is too wide for ' + groove + ': no cut line.');
    if (narrow)
      messages.push(narrow + ' opening(s) are narrower than the ' + cutter + ' mm edge cutter and have no cut line.');
  }
  const used = Object.keys(layers).filter(id => drawing.some(p => p.layer === id));
  return {
    format: 'slotforge.cad',
    version: 1,
    title: model.title,
    units: 'mm',
    paths: drawing.map((p, i) => ({ ...p, id: p.layer.toLowerCase() + '-' + (i + 1) })),
    bounds: extent,
    layers: used.map(id => ({ id, ...layers[id as LayerId], paths: drawing.filter(p => p.layer === id).length })),
    config,
    routedSections: roads.length,
    excluded,
    tableAvailable,
    timingAvailable,
    removedCaps,
    openSlots,
    messages,
    routedProfiles: routedProfiles(roads, defs),
    ...(elevated ? { heights: spotHeights(roads, defs) } : {}),
    sampled: roads.some(
      p =>
        defs[p.definitionId].parameters.type === 'routed-spline' || defs[p.definitionId].parameters.type === 'freeform'
    ),
  };
}
const cutNote = (c: NonNullable<CadOptions['cuts']>) =>
  'Cut lines show where the centre of the cutter runs: ' +
  c.slotCutterMm +
  ' mm for slots and braid recesses, ' +
  c.edgeCutterMm +
  ' mm for the outside edge.';
function pathData(p: CadPath) {
  let d = 'M ' + p.points[0].map(number).join(' ');
  for (let i = 0; i < p.points.length - (p.closed ? 0 : 1); i++) {
    const a = p.points[i],
      b = p.points[(i + 1) % p.points.length],
      bulge = p.bulges[i];
    if (bulge) {
      const r = arc(a, b, bulge).radius;
      d +=
        ' A ' +
        number(r) +
        ' ' +
        number(r) +
        ' 0 ' +
        (Math.abs(bulge) > 1 ? 1 : 0) +
        ' ' +
        (bulge > 0 ? 1 : 0) +
        ' ' +
        b.map(number).join(' ');
    } else d += ' L ' + b.map(number).join(' ');
  }
  return d + (p.closed ? ' Z' : '');
}
// The metadata both files carry (SVG <metadata>, DXF header comment): identical in each.
function metadata(model: CadDrawing) {
  return {
    format: 'slotforge.cad',
    version: 1,
    units: 'mm',
    coordinates: 'builder-world-positive-y-down',
    joinToleranceMm: TOL,
    flowingSamplingTargetMm: model.sampled ? 0.025 : null,
    options: model.config,
    routedProfiles: model.routedProfiles,
    ...(model.heights ? { heights: model.heights } : {}),
  };
}
function svgDisplayWeight(model: CadDrawing) {
  return Math.max(0.25, (Math.max(model.bounds[2], model.bounds[3]) + 10) / 500);
}
/** @param [requested] scale denominator, or 'compact' for the smallest standard scale */
function svgSize(model: CadDrawing, requested: number | 'compact' = 1) {
  // Keep the complete visible stroke inside the page, including large tables.
  // Both appearances share a frame so changing colour never changes page size.
  const paddingMm = Math.max(5, svgDisplayWeight(model) / 2 + 0.5),
    width = model.bounds[2] + 2 * paddingMm,
    height = model.bounds[3] + 2 * paddingMm;
  // A compact page, not a geometry simplification. Standard scales remain easy
  // to reverse in drawing software; display zoom depends on the user's screen.
  const denominator =
    requested === 'compact'
      ? [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000, 2000, 5000, 10000].find(
          n => width / n <= 400 && height / n <= 225
        )
      : requested;
  if (typeof denominator !== 'number' || !Number.isFinite(denominator) || denominator < 1 || denominator > 10000)
    throw Error('Choose an SVG scale between 1:1 and 1:10000.');
  return {
    denominator,
    widthMm: width / denominator,
    heightMm: height / denominator,
    restorePercent: denominator * 100,
    paddingMm,
  };
}
function serializeSVG(
  model: CadDrawing,
  preview = false,
  requestedScale: number | 'compact' = 1,
  appearance = 'black'
): string {
  if (!['black', 'layers'].includes(appearance)) throw Error('Choose black lines or layer colours for SVG appearance.');
  // Display weight only: never expand a stroke into a contour or alter path data.
  const strokeWidth = preview ? 1 : appearance === 'black' ? svgDisplayWeight(model) : 0.25;
  const b = model.bounds,
    size = svgSize(model, preview ? 1 : requestedScale),
    pad = size.paddingMm,
    width = b[2] + pad * 2,
    height = b[3] + pad * 2,
    description =
      (size.denominator === 1
        ? 'Millimetres; 1 SVG user unit = 1 mm. '
        : 'Scale 1:' +
          size.denominator +
          '. Enlarge to ' +
          size.restorePercent +
          '% to restore full size. Coordinates remain full-size millimetres. ') +
      (model.config.cuts
        ? cutNote(model.config.cuts) + ' The other layers have no cutter compensation; no depths or toolpaths. SVG'
        : 'Routed construction paths; no cutter compensation, depths or toolpaths. SVG') +
      ' stroke weight is for visibility only, not slot width or cutting allowance. ' +
      (model.sampled ? 'Flowing offsets use adaptive samples (0.025 mm target). ' : '') +
      model.messages.join(' ');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${number(size.widthMm)}mm" height="${number(size.heightMm)}mm" viewBox="${[b[0] - pad, b[1] - pad, width, height].map(number).join(' ')}" role="img"><title>${xml(model.title)} - routed construction${size.denominator === 1 ? '' : ' - scale 1:' + size.denominator}</title><desc>${xml(description)}</desc><metadata>${xml(JSON.stringify({ ...metadata(model), scaleDenominator: size.denominator, restoreFullSizePercent: size.restorePercent, svgAppearance: appearance, displayStrokeWidth: strokeWidth }))}</metadata>${model.layers
    .map(
      layer =>
        `<g id="${layer.id}" inkscape:groupmode="layer" inkscape:label="${layer.label}" fill="none" stroke="${appearance === 'black' ? '#000000' : layer.color}" stroke-width="${number(strokeWidth)}" stroke-linecap="butt" stroke-linejoin="round">${model.paths
          .filter(p => p.layer === layer.id)
          .map(p => `<path id="${p.id}" d="${pathData(p)}"${preview ? ' vector-effect="non-scaling-stroke"' : ''}/>`)
          .join('')}</g>`
    )
    .join('')}</svg>\n`;
}
function dxfText(text: unknown) {
  return String(text)
    .replace(/[\r\n\t\u0000-\u001f]/g, ' ')
    .replace(/[^\x20-\x7e]/g, c => '\\U+' + c.charCodeAt(0).toString(16).padStart(4, '0').toUpperCase());
}
function serializeDXF(model: CadDrawing): string {
  let counter = 256;
  const handle = () => (++counter).toString(16).toUpperCase();
  /** Group code / value pairs, one per line. */
  const codes = (...args: (string | number)[]) =>
    args
      .map((v, i) => (i % 2 === 0 ? String(v).padStart(3, ' ') : typeof v === 'number' ? number(v) : v))
      .join('\r\n') + '\r\n';
  const b = model.bounds,
    tableIds = Object.fromEntries(
      ['VPORT', 'LTYPE', 'LAYER', 'STYLE', 'VIEW', 'UCS', 'APPID', 'DIMSTYLE', 'BLOCK_RECORD'].map(name => [
        name,
        handle(),
      ])
    );
  const modelRecord = handle(),
    paperRecord = handle(),
    dictionary = handle(),
    standardStyle = handle(),
    layoutDictionary = handle(),
    modelLayout = handle(),
    paperLayout = handle(),
    plotStyles = handle(),
    normalPlotStyle = handle(),
    groups = handle();
  const record = (type: string, subclass: string, name: string, values: (string | number)[] = [], id = handle()) =>
    codes(
      0,
      type,
      type === 'DIMSTYLE' ? 105 : 5,
      id,
      330,
      tableIds[type],
      100,
      'AcDbSymbolTableRecord',
      100,
      subclass,
      2,
      name,
      70,
      0,
      ...values
    );
  const table = (name: string, records: string[]) =>
    codes(
      0,
      'TABLE',
      2,
      name,
      5,
      tableIds[name],
      330,
      '0',
      100,
      'AcDbSymbolTable',
      70,
      records.length,
      ...(name === 'DIMSTYLE' ? [100, 'AcDbDimStyleTable'] : [])
    ) +
    records.join('') +
    codes(0, 'ENDTAB');
  // Strict CAD importers need the standard symbol tables even when there is no
  // text/dimension geometry. Tolerant readers silently supplied these before.
  const tables =
    codes(0, 'SECTION', 2, 'TABLES') +
    table('VPORT', [
      record('VPORT', 'AcDbViewportTableRecord', '*Active', [
        10,
        0,
        20,
        0,
        11,
        1,
        21,
        1,
        12,
        b[0] + b[2] / 2,
        22,
        -b[1] - b[3] / 2,
        13,
        0,
        23,
        0,
        14,
        10,
        24,
        10,
        15,
        10,
        25,
        10,
        16,
        0,
        26,
        0,
        36,
        1,
        17,
        0,
        27,
        0,
        37,
        0,
        40,
        Math.max(10, b[3] * 1.1),
        41,
        Math.max(0.01, b[2]) / Math.max(0.01, b[3]),
        42,
        50,
        43,
        0,
        44,
        0,
        50,
        0,
        51,
        0,
        71,
        0,
        72,
        100,
        73,
        1,
        74,
        3,
        75,
        0,
        76,
        0,
        77,
        0,
        78,
        0,
      ]),
    ]) +
    table(
      'LTYPE',
      ['ByBlock', 'ByLayer', 'CONTINUOUS'].map(name =>
        record('LTYPE', 'AcDbLinetypeTableRecord', name, [
          3,
          name === 'CONTINUOUS' ? 'Solid line' : '',
          72,
          65,
          73,
          0,
          40,
          0,
        ])
      )
    ) +
    table(
      'LAYER',
      ['0', ...model.layers.map(l => l.id)].map(name =>
        record('LAYER', 'AcDbLayerTableRecord', name, [
          62,
          layers[name as LayerId]?.aci || 7,
          6,
          'CONTINUOUS',
          370,
          -3,
          390,
          normalPlotStyle,
        ])
      )
    ) +
    table('STYLE', [
      record(
        'STYLE',
        'AcDbTextStyleTableRecord',
        'Standard',
        [40, 0, 41, 1, 50, 0, 71, 0, 42, 2.5, 3, 'txt', 4, ''],
        standardStyle
      ),
    ]) +
    table('VIEW', []) +
    table('UCS', []) +
    table('APPID', [record('APPID', 'AcDbRegAppTableRecord', 'ACAD')]) +
    table('DIMSTYLE', [
      record('DIMSTYLE', 'AcDbDimStyleTableRecord', 'Standard', [40, 1, 41, 2.5, 140, 2.5, 340, standardStyle]),
    ]) +
    table(
      'BLOCK_RECORD',
      [
        [modelRecord, '*Model_Space', modelLayout],
        [paperRecord, '*Paper_Space', paperLayout],
      ].map(([id, name, layout]) => record('BLOCK_RECORD', 'AcDbBlockTableRecord', name, [340, layout], id))
    ) +
    codes(0, 'ENDSEC');
  const blocks =
    codes(0, 'SECTION', 2, 'BLOCKS') +
    [
      [modelRecord, '*Model_Space'],
      [paperRecord, '*Paper_Space'],
    ]
      .map(([owner, name]) =>
        codes(
          0,
          'BLOCK',
          5,
          handle(),
          330,
          owner,
          100,
          'AcDbEntity',
          8,
          '0',
          100,
          'AcDbBlockBegin',
          2,
          name,
          70,
          0,
          10,
          0,
          20,
          0,
          30,
          0,
          3,
          name,
          1,
          '',
          0,
          'ENDBLK',
          5,
          handle(),
          330,
          owner,
          100,
          'AcDbEntity',
          8,
          '0',
          100,
          'AcDbBlockEnd'
        )
      )
      .join('') +
    codes(0, 'ENDSEC');
  const entities =
    codes(0, 'SECTION', 2, 'ENTITIES') +
    model.paths
      .map(
        p =>
          codes(
            0,
            'LWPOLYLINE',
            5,
            handle(),
            330,
            modelRecord,
            100,
            'AcDbEntity',
            8,
            p.layer,
            100,
            'AcDbPolyline',
            90,
            p.points.length,
            70,
            p.closed ? 1 : 0,
            43,
            0
          ) +
          p.points
            .map((point, i) =>
              codes(10, point[0], 20, -point[1], ...(p.bulges[i] ? [42, bulgeNumber(-p.bulges[i])] : []))
            )
            .join('')
      )
      .join('') +
    codes(0, 'ENDSEC');
  const layout = (id: string, name: string, order: number, block: string) =>
    codes(
      0,
      'LAYOUT',
      5,
      id,
      330,
      layoutDictionary,
      100,
      'AcDbPlotSettings',
      1,
      '',
      4,
      'A4',
      6,
      '',
      40,
      0,
      41,
      0,
      42,
      0,
      43,
      0,
      44,
      297,
      45,
      210,
      46,
      0,
      47,
      0,
      48,
      0,
      49,
      0,
      140,
      0,
      141,
      0,
      142,
      1,
      143,
      1,
      70,
      order === 0 ? 1024 : 0,
      72,
      1,
      73,
      0,
      74,
      5,
      7,
      '',
      75,
      16,
      76,
      0,
      77,
      2,
      78,
      300,
      147,
      1,
      148,
      0,
      149,
      0,
      100,
      'AcDbLayout',
      1,
      name,
      70,
      1,
      71,
      order,
      10,
      b[0],
      20,
      -b[1] - b[3],
      11,
      b[0] + b[2],
      21,
      -b[1],
      12,
      0,
      22,
      0,
      32,
      0,
      14,
      b[0],
      24,
      -b[1] - b[3],
      34,
      0,
      15,
      b[0] + b[2],
      25,
      -b[1],
      35,
      0,
      146,
      0,
      13,
      0,
      23,
      0,
      33,
      0,
      16,
      1,
      26,
      0,
      36,
      0,
      17,
      0,
      27,
      1,
      37,
      0,
      76,
      1,
      330,
      block
    );
  const objects =
    codes(
      0,
      'SECTION',
      2,
      'OBJECTS',
      0,
      'DICTIONARY',
      5,
      dictionary,
      330,
      '0',
      100,
      'AcDbDictionary',
      281,
      1,
      3,
      'ACAD_GROUP',
      350,
      groups,
      3,
      'ACAD_LAYOUT',
      350,
      layoutDictionary,
      3,
      'ACAD_PLOTSTYLENAME',
      350,
      plotStyles,
      0,
      'DICTIONARY',
      5,
      groups,
      330,
      dictionary,
      100,
      'AcDbDictionary',
      281,
      1,
      0,
      'ACDBDICTIONARYWDFLT',
      5,
      plotStyles,
      330,
      dictionary,
      100,
      'AcDbDictionary',
      281,
      1,
      3,
      'Normal',
      350,
      normalPlotStyle,
      100,
      'AcDbDictionaryWithDefault',
      340,
      normalPlotStyle,
      0,
      'ACDBPLACEHOLDER',
      5,
      normalPlotStyle,
      330,
      plotStyles,
      0,
      'DICTIONARY',
      5,
      layoutDictionary,
      330,
      dictionary,
      100,
      'AcDbDictionary',
      281,
      1,
      3,
      'Model',
      350,
      modelLayout,
      3,
      'Layout1',
      350,
      paperLayout
    ) +
    layout(modelLayout, 'Model', 0, modelRecord) +
    layout(paperLayout, 'Layout1', 1, paperRecord) +
    codes(0, 'ENDSEC');
  const header = codes(
    0,
    'SECTION',
    2,
    'HEADER',
    9,
    '$ACADVER',
    1,
    'AC1015',
    9,
    '$DWGCODEPAGE',
    3,
    'ANSI_1252',
    9,
    '$HANDSEED',
    5,
    (counter + 1).toString(16).toUpperCase(),
    9,
    '$INSUNITS',
    70,
    4,
    9,
    '$MEASUREMENT',
    70,
    1,
    9,
    '$LUNITS',
    70,
    2,
    9,
    '$LUPREC',
    70,
    6,
    9,
    '$INSBASE',
    10,
    0,
    20,
    0,
    30,
    0,
    9,
    '$EXTMIN',
    10,
    b[0],
    20,
    -(b[1] + b[3]),
    30,
    0,
    9,
    '$EXTMAX',
    10,
    b[0] + b[2],
    20,
    -b[1],
    30,
    0,
    9,
    '$LIMMIN',
    10,
    b[0],
    20,
    -(b[1] + b[3]),
    9,
    '$LIMMAX',
    10,
    b[0] + b[2],
    20,
    -b[1],
    999,
    'SlotForge Circuit - routed construction geometry',
    999,
    'SlotForge Circuit metadata ' + dxfText(JSON.stringify(metadata(model))),
    999,
    dxfText(model.title),
    999,
    model.config.cuts
      ? 'Units: mm. XY geometry only, no toolpaths. ' + cutNote(model.config.cuts)
      : 'Units: mm. XY geometry only; no cutter compensation or toolpaths.',
    999,
    ...(model.messages.some(m => m.includes('XY projection'))
      ? ['WARNING: HEIGHT PLAN IS XY PROJECTION ONLY; bridge paths must not be routed into one flat board.', 999]
      : []),
    'Builder X preserved; CAD Y is negative builder Y; origin is unchanged.',
    0,
    'ENDSEC'
  );
  return (
    header + codes(0, 'SECTION', 2, 'CLASSES', 0, 'ENDSEC') + tables + blocks + entities + objects + codes(0, 'EOF')
  );
}
// any: untrusted design snapshot, checked by build()
function svg(raw: any, config?: Record<string, unknown>, scale: number | 'compact' = 1, appearance = 'black') {
  return serializeSVG(build(raw, config), false, scale, appearance);
}
// any: untrusted design snapshot, checked by build()
function dxf(raw: any, config?: Record<string, unknown>) {
  return serializeDXF(build(raw, config));
}
function preview(model: CadDrawing, appearance = 'black') {
  return serializeSVG(model, true, 1, appearance).replace(/^<\?xml[^>]*>\s*/, '');
}
export {
  defaults,
  layers,
  options,
  info,
  build,
  svg,
  dxf,
  preview,
  pathData,
  svgSize,
  serializeSVG,
  serializeDXF,
  join,
  arc,
  bounds,
};
