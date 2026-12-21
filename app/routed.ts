import * as G from '../track-packs/tools/geometry.ts';
import * as S from './routed-spline.ts';
import * as T from './table-shape.ts';
// freeform.js imports this file too; FreeForm is only used inside functions, after both have loaded.
import * as FreeForm from './freeform.ts';
import type { SpaceGuide } from './table-shape.ts';

/** The routed-wood pack that pack() builds for a routing profile. */
export interface RoutedPack {
  id: string;
  name: string;
  gallery: string;
  pieces: SF.PieceDefinition[];
  trackSystem: string;
}

const ID = 'slotforge.routed',
  FAMILY = 'slotforge.routed.v1';
const defaults = {
  laneCount: 2,
  laneSpacingMm: 100,
  innerClearanceMm: 100,
  outerClearanceMm: 100,
  slotWidthMm: 3.2,
  slotDepthMm: 8,
  conductor: 'braid',
  conductorWidthMm: 6,
  conductorGapMm: 1,
  conductorThicknessMm: 0.5,
  adhesiveThicknessMm: 0.1,
  recessDepthMm: 0.8,
  boardThicknessMm: 12,
  minRadiusMm: 250,
  allowancePct: 10,
};
const limits = {
  laneSpacingMm: [10, 300],
  innerClearanceMm: [10, 1000],
  outerClearanceMm: [10, 1000],
  slotWidthMm: [0.5, 10],
  slotDepthMm: [1, 30],
  conductorWidthMm: [1, 20],
  conductorGapMm: [0, 15],
  conductorThicknessMm: [0.01, 5],
  adhesiveThicknessMm: [0, 3],
  recessDepthMm: [0, 8],
  boardThicknessMm: [3, 50],
  minRadiusMm: [10, 3000],
  allowancePct: [0, 100],
};
/**
 * Checks a routed-track profile; missing values take the defaults.


 */
// any: an untrusted saved or imported routing profile, checked here
function settings(raw: any = defaults): SF.RoutedProfile {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid routed-track profile.');

  // Every field is set below before it is read.
  const s = {} as SF.RoutedProfile;
  if (raw.constructionMode !== undefined && !['sections', 'table'].includes(raw.constructionMode))
    throw Error('Choose Individual piece or Tabletop routing.');
  if (raw.constructionMode === 'table') s.constructionMode = 'table';
  s.laneCount = raw.laneCount ?? defaults.laneCount;
  if (!Number.isInteger(s.laneCount) || s.laneCount < 1 || s.laneCount > 8) throw Error('Choose 1–8 routed lanes.');
  for (const [k, [lo, hi]] of Object.entries(limits) as [keyof typeof limits, number[]][]) {
    const v = raw[k] ?? defaults[k];
    if (!Number.isFinite(v) || v < lo || v > hi) throw Error(k + ' must be between ' + lo + ' and ' + hi + '.');
    s[k] = v;
  }
  s.conductor = raw.conductor ?? defaults.conductor;
  if (!['braid', 'tape'].includes(s.conductor)) throw Error('Choose braid or copper tape.');
  if (s.slotDepthMm >= s.boardThicknessMm || s.recessDepthMm >= s.boardThicknessMm)
    throw Error('Slot and recess depths must be less than the board thickness.');
  const half = s.slotWidthMm / 2 + s.conductorGapMm + s.conductorWidthMm;
  if (s.constructionMode !== 'table' && Math.min(s.innerClearanceMm, s.outerClearanceMm) <= half)
    throw Error('Edge clearance must contain the complete slot and conductor.');
  if (s.laneCount > 1 && s.laneSpacingMm <= 2 * half)
    throw Error('Lane spacing must leave room between adjacent conductors.');
  return s as SF.RoutedProfile;
}
// any: the untrusted saved routed workspace, checked here
function workspace(raw?: any): { settings: SF.RoutedProfile; display: string } {
  if (raw == null) return { settings: settings(), display: 'surface' };
  if (
    typeof raw !== 'object' ||
    Array.isArray(raw) ||
    !['surface', 'conductors', 'slots'].includes(raw.display ?? 'surface')
  )
    throw Error('Invalid routed workspace.');
  return { settings: settings(raw.settings), display: raw.display ?? 'surface' };
}
function width(s: SF.RoutedProfile) {
  const edges = S.clearances(s);
  return (s.laneCount - 1) * s.laneSpacingMm + edges.first + edges.last;
}
/**
 * Checks a routed shape from a pack, file or editor and returns the piece parameters for it.
 * @param s routing profile
 * @param [shape] { type: 'straight', lengthMm } | { type: 'curve', slotRadiusMm, angleDeg } | a flowing curve

 */
// any: an untrusted profile and shape from a pack, file or editor, checked here
function parameters(s: any, shape: any = { type: 'straight', lengthMm: 1000 }): SF.PieceParameters {
  s = settings(s);
  if (shape?.squeeze !== undefined && shape.type !== S.TYPE) throw Error('Squeeze requires a flowing routed section.');
  if (!shape || !['straight', 'curve', S.TYPE].includes(shape.type))
    throw Error('Choose a routed straight, circular corner or flowing curve.');
  if (shape.foldOverride !== undefined && (shape.foldOverride !== true || shape.type !== S.TYPE))
    throw Error('Fold override is supported only as true on a flowing routed planning piece.');

  const p: SF.PieceParameters = {
    ...(shape.foldOverride ? { foldOverride: true } : {}),
    type: shape.type,
    widthMm: width(s),
    laneOffsetsMm: Array.from({ length: s.laneCount }, (_, i) => S.clearances(s).first + i * s.laneSpacingMm),
    routed: s,
  };
  if (shape.type === S.TYPE) {
    p.controlPointsMm = S.curve(shape.controlPointsMm);
    if (shape.squeeze !== undefined) p.squeeze = S.squeezeSettings(shape.squeeze, s);
    S.validate(p);
    return p;
  }
  if (shape.type === 'straight') p.lengthMm = shape.lengthMm;
  else {
    if (!Number.isFinite(shape.slotRadiusMm) || shape.slotRadiusMm <= S.clearances(s).first)
      throw Error(
        s.constructionMode === 'table'
          ? 'The innermost slot radius must leave room for its slot and conductor.'
          : 'The innermost slot radius must exceed the inner clearance.'
      );
    p.innerRadiusMm = shape.slotRadiusMm - S.clearances(s).first;
    p.angleDeg = shape.angleDeg;
  }
  G.derive(p);
  if ((p.lengthMm || p.innerRadiusMm)! > 10000 || p.widthMm > 10000)
    throw Error('Routed dimensions must not exceed 10,000 mm.');
  return p;
}
function validateParameters(p: SF.PieceParameters): SF.RoutedProfile {
  const s = settings(p.routed);
  if (p.squeeze !== undefined && p.type !== S.TYPE) throw Error('Squeeze requires a flowing routed section.');
  if (!['straight', 'curve', S.TYPE].includes(p.type) || p.laneChange || p.laneRoutes)
    throw Error('Routed sections support straight, circular and flowing through-slots.');
  const expected = parameters(
    s,
    p.type === S.TYPE
      ? {
          type: S.TYPE,
          controlPointsMm: p.controlPointsMm,
          ...(p.foldOverride ? { foldOverride: true } : {}),
          ...(p.squeeze !== undefined ? { squeeze: p.squeeze } : {}),
        }
      : p.type === 'straight'
        ? { type: 'straight', lengthMm: p.lengthMm }
        : { type: 'curve', slotRadiusMm: p.innerRadiusMm! + S.clearances(s).first, angleDeg: p.angleDeg }
  );
  const offsets = G.resolve(p).laneOffsetsMm!;
  if (
    Math.abs(expected.widthMm - p.widthMm) > 1e-6 ||
    offsets.length !== expected.laneOffsetsMm!.length ||
    offsets.some((v: number, i: number) => Math.abs(v - expected.laneOffsetsMm![i]) > 1e-6)
  )
    throw Error('Routed profile disagrees with the surface width or slot offsets.');
  return s;
}
function geometry(p: SF.PieceParameters): SF.PieceGeometry {
  if (p.type === S.TYPE) return S.geometry(p);
  const g = G.derive(p);
  for (const c of g.connectors) {
    const ps: number[][] = c.lanes.map((l: { position: number[] }) => l.position);
    c.position = [(ps[0][0] + ps.at(-1)![0]) / 2, (ps[0][1] + ps.at(-1)![1]) / 2];
  }
  return g;
}
/**
 * @param s routing profile
 * @param shape see parameters()



 */
// any: an untrusted profile and shape, checked by parameters()
function definition(s: any, shape: any, id: string = 'routed:section', name?: string): SF.PieceDefinition {
  const p = parameters(s, shape);
  return {
    id,
    name:
      name ||
      (p.type === S.TYPE
        ? 'Routed flowing curve'
        : p.type === 'straight'
          ? 'Routed straight · ' + p.lengthMm + ' mm'
          : 'Routed corner · R' + shape.slotRadiusMm + ' / ' + p.angleDeg + '°'),
    sku: '',
    pack: 'Routed wood',
    family: FAMILY,
    parameters: p,
    geometry: geometry(p),
    color: '#b59870',
    status: 'user-defined',
    mirror: true,
  };
}
// Building the pack shapes the flowing-curve templates (tens of milliseconds), and Circuit asks
// for it at start and whenever the routing profile is shown; the same profile gives the same pack.
let lastPack: { key: string; value: RoutedPack } | null = null;
// any: an untrusted saved routing profile, checked by settings()
function pack(s: any): RoutedPack {
  s = settings(s);
  const key = JSON.stringify(s);
  if (lastPack?.key !== key) lastPack = { key, value: buildPack(s) };
  return lastPack!.value;
}
function buildPack(s: SF.RoutedProfile): RoutedPack {
  const base = Math.max(300, s.innerClearanceMm + 50);
  return {
    id: ID,
    name: 'Routed wood',
    gallery: '#routed',
    pieces: [1000, 500, 250]
      .map(
        lengthMm =>
          ({
            ...definition(s, { type: 'straight', lengthMm }, 'routed:template-straight-' + lengthMm),
            catalogueFlip: true,
          }) as SF.PieceDefinition
      )
      .concat(
        [base, base + 150, base + 300].flatMap(slotRadiusMm =>
          [45, 90].map(angleDeg =>
            definition(
              s,
              { type: 'curve', slotRadiusMm, angleDeg },
              'routed:template-curve-' + slotRadiusMm + '-' + angleDeg
            )
          )
        )
      )
      .concat(
        ['bend', 's-bend', 'transition'].map(name => ({
          ...definition(
            s,
            startingShape(name, s).shape,
            'routed:template-' + name,
            name === 's-bend'
              ? 'Routed S-bend'
              : name === 'transition'
                ? 'Routed straight transition'
                : 'Routed sweeping corner'
          ),
          catalogueFlip: true,
        }))
      ),
    trackSystem: 'routed',
  };
}
function draw(d: SF.PieceDefinition, print = false, mode = 'surface'): string {
  const p = d.parameters,
    s = p.routed!,
    g = d.geometry;
  let body =
    (p.foldOverride ? G.path(g.outlineSvgPath, 'none', print ? '#555' : '#df8f26', 3, 'stroke-dasharray="12 8"') : '') +
    G.path(
      g.outlineSvgPath,
      s.constructionMode === 'table' ? 'transparent' : print ? '#f4f1e9' : mode === 'surface' ? d.color : 'transparent',
      s.constructionMode === 'table' ? 'none' : print ? '#777' : mode === 'surface' ? '#847052' : 'none',
      0.8
    );
  if (p.type === 'freeform') return FreeForm.draw(d, print, mode);
  if (p.type === S.TYPE) {
    for (const [i, lane] of g.lanePaths.entries()) {
      if (mode !== 'slots' || print)
        for (const d of g.conductors[i])
          body += G.path(
            d,
            'none',
            print ? '#a8a8a0' : s.conductor === 'braid' ? '#b8b9ad' : '#b77844',
            s.conductorWidthMm
          );
      body += G.path(lane.d, 'none', print ? '#262626' : '#272522', s.slotWidthMm);
    }
    return body;
  }
  const centerPath = (offset: number) =>
    p.type === 'straight'
      ? `M 0 ${offset} H ${p.lengthMm}`
      : `M 0 ${-(p.innerRadiusMm! + offset)} A ${p.innerRadiusMm! + offset} ${p.innerRadiusMm! + offset} 0 0 1 ${G.pt(p.innerRadiusMm! + offset, (p.angleDeg! * Math.PI) / 180)}`;
  for (const offset of p.laneOffsetsMm!) {
    if (mode !== 'slots' || print) {
      const delta = s.slotWidthMm / 2 + s.conductorGapMm + s.conductorWidthMm / 2;
      for (const sign of [-1, 1])
        body += G.path(
          centerPath(offset + sign * delta),
          'none',
          print ? '#a8a8a0' : s.conductor === 'braid' ? '#b8b9ad' : '#b77844',
          s.conductorWidthMm
        );
    }
    body += G.path(centerPath(offset), 'none', print ? '#262626' : '#272522', s.slotWidthMm);
  }
  return body;
}
function materials(items: SF.PlacedPiece[], defs: SF.Definitions) {
  const planningSections = items.filter(p => defs[p.definitionId].parameters.foldOverride).length,
    routed = items.filter(p => defs[p.definitionId].parameters.routed && !defs[p.definitionId].parameters.foldOverride),
    lanes = new Map<string, number>();
  let tableRoutingSections = 0,
    slotMm = 0,
    braidMm = 0,
    tapeMm = 0,
    orderBraidMm = 0,
    orderTapeMm = 0,
    areaMm2 = 0;
  for (const item of routed) {
    const d = defs[item.definitionId],
      p = d.parameters,
      s = p.routed!,
      total = d.geometry.lanePaths.reduce((n, l) => n + l.lengthMm, 0);
    slotMm += total;
    const metal = d.geometry.conductorLengthMm ?? 2 * total,
      order = metal * (1 + s.allowancePct / 100);
    if (s.conductor === 'braid') {
      braidMm += metal;
      orderBraidMm += order;
    } else {
      tapeMm += metal;
      orderTapeMm += order;
    }
    if (s.constructionMode === 'table') tableRoutingSections++;
    else
      areaMm2 +=
        p.type === S.TYPE
          ? d.geometry.surfaceAreaMm2
          : p.type === 'straight'
            ? p.lengthMm! * p.widthMm
            : ((Math.PI * p.angleDeg!) / 360) * ((p.innerRadiusMm! + p.widthMm) ** 2 - p.innerRadiusMm! ** 2);
    for (const [i, l] of d.geometry.lanePaths.entries()) {
      const k = 'Section lane ' + (i + 1);
      lanes.set(k, (lanes.get(k) || 0) + l.lengthMm);
    }
  }
  return {
    sections: routed.length,
    planningSections,
    tableRoutingSections,
    slotMm,
    braidMm,
    tapeMm,
    orderBraidMm,
    orderTapeMm,
    sectionAreaMm2: areaMm2,
    localLaneTotals: [...lanes].map(([label, lengthMm]) => ({ label, lengthMm })),
  };
}
function tableBounds(bounds: number[], g: SpaceGuide | null | undefined): number[] {
  if (!g || g.kind !== 'table') return bounds;
  const x = Math.min(bounds[0], g.x),
    y = Math.min(bounds[1], g.y);
  return [
    x,
    y,
    Math.max(bounds[0] + bounds[2], g.x + g.lengthMm) - x,
    Math.max(bounds[1] + bounds[3], g.y + g.widthMm) - y,
  ];
}
function drawTable(g: SpaceGuide | null | undefined, print = false): string {
  return g?.kind === 'table'
    ? `<g data-table="routed"><path d="${T.path(g)}" fill="${print ? '#fcfaf5' : '#dbc8a6'}" stroke="${print ? '#aaa' : '#a38c66'}" stroke-width="2"/>${g.shape?.type === 'boards' ? `<path d="${T.boardPath(g)}" fill="none" stroke="#a38c66" stroke-width="1" stroke-dasharray="8 5"/>` : ''}<text x="${g.x + 15}" y="${g.y + 32}" font-size="20" fill="#655945">Table · ${T.description(g)}</text></g>`
    : '';
}
/** The editable shape of a routed section: what parameters() takes back. */
export interface RoutedShape {
  type: string;
  lengthMm?: number;
  slotRadiusMm?: number;
  angleDeg?: number;
  controlPointsMm?: number[][];
  foldOverride?: boolean;
  squeeze?: SF.PieceParameters['squeeze'];
}
function shapeOf(p: SF.PieceParameters): RoutedShape {
  return p.type === S.TYPE
    ? {
        type: S.TYPE,
        controlPointsMm: p.controlPointsMm!.map(v => v.slice()),
        ...(p.foldOverride ? { foldOverride: true } : {}),
        ...(p.squeeze !== undefined ? { squeeze: structuredClone(p.squeeze) } : {}),
      }
    : p.type === 'straight'
      ? { type: 'straight', lengthMm: p.lengthMm }
      : { type: 'curve', slotRadiusMm: p.innerRadiusMm! + S.clearances(p.routed!).first, angleDeg: p.angleDeg };
}
/** The tightest slot radius of each lane; null for a straight lane. */
function minimumRadii(d: SF.PieceDefinition): (number | null)[] {
  return [S.TYPE, 'freeform'].includes(d.parameters.type)
    ? d.geometry.minRadiiMm
    : d.parameters.type === 'curve'
      ? d.geometry.lanePaths.map(l => (l.segments[0] as SF.ArcSegment).radiusMm)
      : d.geometry.lanePaths.map((): null => null);
}
// Circles number lanes from inside out. A negative reference turn plus the
// opposite placement reflection preserves those lane and edge assignments.
// any: an untrusted profile and corner shape, checked by settings() and parameters()
function flowingFromCurve(s: any, shape: any, flip = false) {
  s = settings(s);
  parameters(s, shape);
  const radius = shape.slotRadiusMm + ((s.laneCount - 1) * s.laneSpacingMm) / 2,
    a = (shape.angleDeg * Math.PI) / 180,
    k = (4 / 3) * Math.tan(a / 4),
    end = [radius * Math.sin(a), -radius * (1 - Math.cos(a))],
    next = {
      type: S.TYPE,
      controlPointsMm: [
        [0, 0],
        [radius * k, 0],
        [end[0] - radius * k * Math.cos(a), end[1] + radius * k * Math.sin(a)],
        end,
      ],
    };
  parameters(s, next);
  return { shape: next, flip: !flip };
}
// Authoring presets share the circular preview's lane/clearance order. Leave
// the low-level preset and all saved control points untouched.
function startingShape(name: string, s: SF.RoutedProfile) {
  return { shape: { type: S.TYPE, controlPointsMm: S.preset(name, s).map(([x, y]) => [x, -y]) }, flip: true };
}
export {
  T as Table,
  S as Spline,
  ID,
  FAMILY,
  defaults,
  limits,
  settings,
  workspace,
  width,
  parameters,
  validateParameters,
  geometry,
  definition,
  pack,
  draw,
  materials,
  tableBounds,
  drawTable,
  shapeOf,
  minimumRadii,
  flowingFromCurve,
  startingShape,
};
