// 3D files (STL) from a layout, with the Manifold geometry library: the routed board with its slots and braid
// recesses cut in, and supports for the raised pieces of a bridge. Both come out as closed solids, so a slicer
// or CAM program takes them as they are. Millimetres; the board lies on z = 0 with its face up.
import type { CrossSection, Manifold } from 'manifold-3d';
import * as C from './cad-export.ts';
import * as O from './cad-outlines.ts';
import * as F from './core.ts';
import * as X from './track-exports.ts';
import { layered } from './layered-solid.ts';
import type { Vec } from './routed-spline.ts';
import type { TrackExportModel } from './track-exports.ts';

/** A finished solid: three corners per triangle, and what it is. */
export interface Solid {
  name: string;
  /** How many of it the layout needs. */
  count: number;
  /** What it is, for the list. */
  note: string;
  points: Float32Array;
  triangles: Uint32Array;
  sizeMm: number[];
  volumeMm3: number;
}
export interface Solids {
  solids: Solid[];
  messages: string[];
}
export interface SupportOptions {
  /** How long a support is along the track. */
  depthMm: number;
  /** How far apart supports may be along the track. */
  everyMm: number;
}
/** Where one support stands: the middle of its top, and the direction of the track there. */
export interface Support {
  x: number;
  y: number;
  angle: number;
  /** Underside of the road at that place. */
  heightMm: number;
  slopePct: number;
  widthMm: number;
  pieceId: string;
  /** Which of the solids it is, from 1. */
  kind: number;
}
export const SUPPORT_DEFAULTS: SupportOptions = { depthMm: 25, everyMm: 350 };
/** Lower than this a support is no use. */
const LOWEST = 4;
/** Curves may stray this far from the drawing, in mm. */
const FINE = 0.03;
/** Cuts reach this far past a face, so nothing is left of a paper-thin skin. */
const PAST = 0.5;

function engine() {
  const m = F.Overlaps.engine();
  if (!m) throw Error('3D files need the geometry library, which has not loaded. Restart Circuit.');
  return m;
}
/** Hands a solid over as plain arrays and frees it. */
function finish(solid: Manifold, name: string, count: number, note: string): Solid {
  const status = solid.status();
  if (status !== 'NoError' || solid.isEmpty()) {
    solid.delete();
    throw Error('Could not make a closed 3D shape of ' + name + '.');
  }
  const mesh = solid.getMesh(),
    b = solid.boundingBox(),
    points = new Float32Array(mesh.numVert * 3);
  for (let i = 0; i < mesh.numVert; i++)
    for (let k = 0; k < 3; k++) points[i * 3 + k] = mesh.vertProperties[i * mesh.numProp + k];
  const out = {
    name,
    count,
    note,
    points,
    triangles: Uint32Array.from(mesh.triVerts),
    sizeMm: [0, 1, 2].map(k => b.max[k] - b.min[k]),
    volumeMm3: solid.volume(),
  };
  solid.delete();
  return out;
}

// ---------------------------------------------------------------- the routed board

/** The board of a routed layout, or one solid per panel when the table is made of boards. */
export function board(raw: unknown): Solids {
  const m = engine(),
    model = X.build(raw),
    { definitions: defs } = model,
    roads = model.pieces.filter(p => defs[p.definitionId].parameters.routed),
    messages: string[] = [];
  if (!roads.length) throw Error('A 3D board needs at least one routed section.');
  if (roads.some(p => defs[p.definitionId].parameters.foldOverride))
    throw Error('Repair planning-only fold overrides and turn them off before making a 3D board.');
  if (F.Elevation.active(roads, defs)) {
    const high = roads.some(p => {
      const e = p.elevation;
      return (
        (e?.startMm || 0) !== 0 ||
        (e?.endMm || 0) !== 0 ||
        defs[p.definitionId].parameters.freeform?.nodes.some((n: { heightMm?: number }) => n.heightMm)
      );
    });
    if (high) throw Error('This track has heights. A 3D board is one flat plate, so set every height to 0 first.');
  }
  const table = model.layout.workspace?.spaceGuide,
    isTable = table?.kind === 'table',
    footprints: Vec[][] = [],
    slots: Vec[][] = [],
    recesses: Vec[][] = [];
  let thickness = 0,
    slotDepth = 0,
    recessDepth = 0;
  const profiles = new Set<string>();
  for (const p of roads) {
    const d = defs[p.definitionId],
      q = d.parameters,
      s = q.routed!,
      place = (points: Vec[]) => points.map(v => F.point(v, p)),
      delta = s.slotWidthMm / 2 + s.conductorGapMm + s.conductorWidthMm / 2;
    thickness = Math.max(thickness, s.boardThicknessMm);
    slotDepth = Math.max(slotDepth, s.slotDepthMm);
    if (s.conductor === 'braid') recessDepth = Math.max(recessDepth, s.recessDepthMm);
    profiles.add([s.boardThicknessMm, s.slotDepthMm, s.conductor === 'braid' ? s.recessDepthMm : 0].join());
    // A groove is the strip between its two sides.
    const groove = (lane: number, offset: number, middle: number, width: number): Vec[] => {
      if (q.type !== 'freeform')
        return O.footprint(C.edge(d, offset + middle - width / 2), C.edge(d, offset + middle + width / 2));
      const a = F.FreeForm.edge(d, lane, middle - width / 2),
        b = F.FreeForm.edge(d, lane, middle + width / 2);
      return [...a, ...b.reverse()];
    };
    const offsets = q.type === 'freeform' ? d.geometry.lanePaths.map(() => 0) : q.laneOffsetsMm!;
    if (q.type === 'freeform' && !d.geometry.valid)
      throw Error('Repair the FreeForm drawing before making a 3D board.');
    offsets.forEach((offset, lane) => {
      slots.push(place(groove(lane, offset, 0, s.slotWidthMm)));
      if (s.conductor === 'braid' && s.recessDepthMm > 0)
        for (const side of [-1, 1]) recesses.push(place(groove(lane, offset, side * delta, s.conductorWidthMm)));
    });
    if (s.constructionMode !== 'table') footprints.push(place(O.footprint(C.edge(d, 0), C.edge(d, q.widthMm))));
  }
  if (profiles.size > 1)
    messages.push('The sections have different depths or boards. The 3D board uses the deepest and thickest of them.');
  if (!footprints.length && !isTable)
    throw Error('Tabletop routing needs a table. Add one with Table… in Routed Wood or Space guide in the builder.');
  // Sections that meet are one board; hairline gaps between them would leave walls across a slot.
  const merge = (polygons: Vec[][]) => {
    const a = F.Overlaps.section(polygons),
      b = a.offset(O.CLOSE_GAP / 2, 'Miter', 4),
      c = b.offset(-O.CLOSE_GAP / 2, 'Miter', 4),
      // Flowing curves come in far finer steps than a cutter or printer can follow.
      out = c.simplify(FINE);
    for (const cs of [a, b, c]) cs.delete();
    return out;
  };
  const boards = isTable && table.shape?.type === 'boards' ? table.shape.boards! : null,
    onTable = isTable && footprints.length < roads.length;
  let plate: CrossSection;
  if (onTable) {
    plate = F.Overlaps.section(F.Routed.Table.contours(table), 'EvenOdd');
    if (footprints.length) {
      const extra = merge(footprints),
        both = plate.add(extra);
      extra.delete();
      plate.delete();
      plate = both;
    }
  } else plate = merge(footprints);
  const slot = merge(slots),
    recess = recesses.length ? merge(recesses) : null,
    // From the deepest cut up: what is left of the board above each depth.
    cuts = [{ cs: slot, depth: slotDepth }, ...(recess ? [{ cs: recess, depth: recessDepth }] : [])].sort(
      (x, y) => y.depth - x.depth
    );
  const routed = (shape: CrossSection, origin: number[]) => {
    const layers = [shape];
    for (const c of cuts) layers.push(layers.at(-1)!.subtract(c.cs));
    let done = layered(m, layers, [...cuts.map(c => thickness - c.depth), thickness]);
    if (!done) {
      // Cut it out of a block instead.
      const block = shape.extrude(thickness),
        tools = cuts.map(c => {
          const tool = c.cs.extrude(c.depth + PAST),
            at = tool.translate([0, 0, thickness - c.depth]);
          tool.delete();
          return at;
        });
      done = m.Manifold.difference([block, ...tools]);
      for (const solid of [block, ...tools]) solid.delete();
    }
    for (const cs of layers.slice(1)) cs.delete();
    // Builder y points down the screen; turned over, the face stays up and nothing is mirrored.
    const up = done.transform([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, -origin[0], origin[1], 0, 1]);
    done.delete();
    return up;
  };
  const b = plate.bounds(),
    solids: Solid[] = [],
    note = `${thickness} mm thick · slots ${slotDepth} mm deep${recesses.length ? ` · braid recesses ${recessDepth} mm` : ''}`;
  if (boards && onTable)
    boards.forEach((panel, i) => {
      const x = table!.x + panel.x,
        y = table!.y + panel.y,
        rectangle = F.Overlaps.section([
          [
            [x, y],
            [x + panel.lengthMm, y],
            [x + panel.lengthMm, y + panel.widthMm],
            [x, y + panel.widthMm],
          ],
        ]);
      solids.push(finish(routed(rectangle, [x, y + panel.widthMm]), `panel-${i + 1}`, 1, panel.name + ' · ' + note));
      rectangle.delete();
    });
  else solids.push(finish(routed(plate, [b.min[0], b.max[1]]), 'board', 1, note));
  plate.delete();
  for (const c of cuts) c.cs.delete();
  const left = model.pieces.length - roads.length;
  if (left) messages.push(left + (left === 1 ? ' piece that is' : ' pieces that are') + ' not routed left out.');
  return { solids, messages };
}

// ---------------------------------------------------------------- bridge supports

/** Where a piece's middle line is a fraction t along it: place, direction and slope. */
function along(p: SF.PlacedPiece, d: SF.PieceDefinition, t: number) {
  const q = d.parameters,
    w = q.widthMm / 2;
  let local: Vec, turn: number, length: number;
  if (q.type.startsWith('curve')) {
    const r = q.innerRadiusMm! + w;
    local = F.G.pt(r, F.rad(q.angleDeg! * t));
    turn = q.angleDeg! * t;
    length = r * F.rad(q.angleDeg!);
  } else if (q.type === 'routed-spline') {
    const outline = d.geometry.sampledOutline!,
      n = outline.length / 2,
      at = d.geometry.parametersT!.findIndex((v: number) => v >= t),
      i = Math.max(0, Math.min(n - 2, at)),
      middle = (k: number) => [0, 1].map(a => (outline[k][a] + outline[outline.length - 1 - k][a]) / 2);
    local = middle(i);
    const next = middle(i + 1);
    turn = F.deg(Math.atan2(next[1] - local[1], next[0] - local[0]));
    length = d.geometry.centrelineLengthMm;
  } else if (q.type === 'track' && q.roads!.length === 1 && !q.outline) {
    // One shaped road: its outline is the left edge, then the right edge back.
    const outline = d.geometry.sampledOutline!,
      n = outline.length / 2,
      i = Math.max(0, Math.min(n - 2, Math.floor(t * (n - 1)))),
      middle = (k: number) => [0, 1].map(a => (outline[k][a] + outline[outline.length - 1 - k][a]) / 2);
    local = middle(i);
    const next = middle(i + 1);
    turn = F.deg(Math.atan2(next[1] - local[1], next[0] - local[0]));
    length = d.geometry.centrelineLengthMm;
  } else if (q.type === 'track') {
    // Branches and crossings: along the middle of their footprint.
    const [bx, by, bw, bh] = d.geometry.boundsMm;
    local = [bx + bw * t, by + bh / 2];
    turn = 0;
    length = bw;
  } else {
    local = [q.lengthMm! * t, w];
    turn = 0;
    length = q.lengthMm!;
  }
  const e = F.Elevation.settings(p.elevation, q.routed?.boardThicknessMm || 10),
    [x, y] = F.point(local, p);
  return {
    x,
    y,
    angle: F.wrap(p.angle + (p.flip ? -turn : turn)),
    heightMm: F.Elevation.at(e, t) - e.thicknessMm,
    slopePct: ((e.endMm - e.startMm) / length) * 100,
    lengthMm: length,
  };
}
/** The ground a support takes up. */
function stand(s: Pick<Support, 'x' | 'y' | 'angle' | 'widthMm'>, depthMm: number): Vec[] {
  const c = Math.cos(F.rad(s.angle)),
    n = Math.sin(F.rad(s.angle)),
    d = depthMm / 2,
    w = s.widthMm / 2;
  return [
    [-d, -w],
    [d, -w],
    [d, w],
    [-d, w],
  ].map(([a, b]) => [s.x + a * c - b * n, s.y + a * n + b * c]);
}
/**
 * Places for supports under the raised pieces: at the joints, and between them where a piece is long. A place with
 * other track under it moves along the piece until it is clear.
 */
export function plan(items: SF.PlacedPiece[], defs: SF.Definitions, options: SupportOptions = SUPPORT_DEFAULTS) {
  engine();
  const { depthMm, everyMm } = options;
  if (!(depthMm >= 8 && depthMm <= 200)) throw Error('Enter a support length of 8–200 mm.');
  if (!(everyMm >= 50 && everyMm <= 2000)) throw Error('Enter a distance between supports of 50–2,000 mm.');
  const roads = items.filter(
      p => defs[p.definitionId].geometry.connectors.length === 2 && F.Overlaps.solid(defs[p.definitionId])
    ),
    raised = roads.filter(p => (p.elevation?.startMm || 0) > 0 || (p.elevation?.endMm || 0) > 0),
    // What stands in the way: every other piece, borders too, that is not above the support.
    ground = items
      .filter(p => F.Overlaps.solid(defs[p.definitionId]))
      .map(p => ({ p, polygon: F.outline(defs[p.definitionId]).map(v => F.point(v, p)) }));
  const supports: Omit<Support, 'kind'>[] = [],
    blocked: { pieceId: string; point: number[] }[] = [];
  const clear = (s: Omit<Support, 'kind'>, own: string) => {
    const foot = F.Overlaps.section([stand(s, depthMm)]);
    let free = true;
    for (const g of ground) {
      if (g.p.id === own) continue;
      const e = F.Elevation.settings(g.p.elevation, defs[g.p.definitionId].parameters.routed?.boardThicknessMm || 10);
      // A neighbour at about the same height rests on the support as well.
      if (Math.max(e.startMm, e.endMm) - e.thicknessMm > s.heightMm - LOWEST) continue;
      if (Math.min(...g.polygon.map(v => F.dist(v, [s.x, s.y]))) > 3000) continue;
      const other = F.Overlaps.section([g.polygon]),
        both = foot.intersect(other);
      if (both.area() > 1) free = false;
      other.delete();
      both.delete();
      if (!free) break;
    }
    foot.delete();
    return free;
  };
  for (const p of raised) {
    const d = defs[p.definitionId],
      length = along(p, d, 0).lengthMm,
      n = Math.max(1, Math.ceil(length / everyMm));
    for (let i = 0; i <= n; i++) {
      const wanted = i / n,
        room = 0.5 / n;
      let found: Omit<Support, 'kind'> | null = null;
      const first = along(p, d, wanted);
      if (first.heightMm < LOWEST) continue;
      for (let step = 0; step <= 1 && !found; step += 0.1)
        for (const side of [1, -1]) {
          const t = wanted + side * step * room;
          if (t < 0 || t > 1) continue;
          const at = along(p, d, t),
            s = { ...at, widthMm: d.parameters.widthMm, pieceId: p.id };
          if (s.heightMm >= LOWEST && clear(s, p.id)) {
            found = s;
            break;
          }
        }
      if (!found) blocked.push({ pieceId: p.id, point: [first.x, first.y] });
      // Two pieces share the support at their joint.
      else if (!supports.some(s => F.dist([s.x, s.y], [found!.x, found!.y]) < Math.max(depthMm, everyMm / 4)))
        supports.push(found);
    }
  }
  return { supports, blocked, raised: raised.length };
}
/** One support: a portal with a level foot and a top that follows the slope of the track. */
function portal(heightMm: number, slopePct: number, widthMm: number, depthMm: number) {
  const rise = (slopePct / 100) * (depthMm / 2),
    top = heightMm + Math.abs(rise),
    leg = Math.max(8, Math.min(20, widthMm * 0.12)),
    beam = Math.max(4, Math.min(12, heightMm * 0.25)),
    foot = 3;
  // Seen along the track: a frame, solid when it is too low for an opening.
  const frame: Vec[][] = [
    [
      [-widthMm / 2, 0],
      [widthMm / 2, 0],
      [widthMm / 2, top],
      [-widthMm / 2, top],
    ],
  ];
  if (heightMm - Math.abs(rise) - beam - foot > 10) {
    // The opening ends in a point at 45°, so it prints without support material.
    const inner = widthMm / 2 - leg,
      high = heightMm - Math.abs(rise) - beam,
      shoulder = Math.max(foot + 2, high - inner);
    frame.push([
      [-inner, foot],
      [inner, foot],
      [inner, shoulder],
      [inner - (high - shoulder), high],
      [-inner + (high - shoulder), high],
      [-inner, shoulder],
    ]);
  }
  const flat = F.Overlaps.section(frame, 'EvenOdd'),
    // Extruded along z, then stood up: across the track is y, along it is x.
    slab = flat.extrude(depthMm),
    upright = slab.transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, -depthMm / 2, 0, 0, 1]);
  flat.delete();
  slab.delete();
  if (Math.abs(rise) < 0.02) return upright;
  // Cut the top along the slope.
  const s = slopePct / 100,
    size = Math.hypot(s, 1),
    sloped = upright.trimByPlane([s / size, 0, -1 / size], -heightMm / size);
  upright.delete();
  return sloped;
}
/** The supports for a layout: one solid per different support, and where each one goes. */
export function supports(raw: unknown, options: SupportOptions = SUPPORT_DEFAULTS) {
  const model = X.build(raw),
    { definitions: defs, pieces } = model;
  if (pieces.some(p => defs[p.definitionId].parameters.type === 'freeform'))
    throw Error('Supports are for track pieces. A FreeForm drawing has no separate pieces to hold up.');
  const { supports: places, blocked, raised } = plan(pieces, defs, options);
  if (!raised) throw Error('No piece is raised. Set heights first: select a piece and open Heights & bridges.');
  // Supports within a quarter of a millimetre are the same print. Turned round, a slope goes the other way.
  const kinds = new Map<string, { s: (typeof places)[number]; list: Support[] }>();
  for (const s of places) {
    const up = s.slopePct < 0 ? { ...s, slopePct: -s.slopePct, angle: F.wrap(s.angle + 180) } : s,
      key = [Math.round(up.heightMm * 2) / 2, Math.round(up.slopePct * 5) / 5, Math.round(up.widthMm)].join();
    if (!kinds.has(key)) kinds.set(key, { s: up, list: [] });
    kinds.get(key)!.list.push({ ...up, kind: 0 });
  }
  const sorted = [...kinds.values()].sort((a, b) => a.s.heightMm - b.s.heightMm || a.s.slopePct - b.s.slopePct),
    solids = sorted.map(({ s, list }, i) => {
      for (const one of list) one.kind = i + 1;
      const height = Math.round(s.heightMm * 2) / 2,
        slope = Math.round(s.slopePct * 5) / 5;
      return finish(
        portal(height, slope, Math.round(s.widthMm), options.depthMm),
        `support-${i + 1}-${height}mm`,
        list.length,
        `${height} mm high${slope ? ` · top slopes ${slope}%` : ''} · print ${list.length}`
      );
    }),
    messages: string[] = [];
  if (blocked.length)
    messages.push(
      `${blocked.length} ${blocked.length === 1 ? 'place has' : 'places have'} other track underneath, so there is no support there. Check that the bridge holds between its neighbours.`
    );
  messages.push(
    'Supports hold the underside of the track, worked out from the deck thickness you entered. Print one first and try it.'
  );
  return { solids, messages, places: sorted.flatMap(k => k.list), blocked };
}

// ---------------------------------------------------------------- files and pictures

/** A binary STL file. */
export function stl(solid: Solid): Uint8Array {
  const n = solid.triangles.length / 3,
    out = new Uint8Array(84 + n * 50),
    view = new DataView(out.buffer),
    p = solid.points;
  new TextEncoder().encodeInto('SlotForge Circuit ' + solid.name + ' (mm)', out.subarray(0, 80));
  view.setUint32(80, n, true);
  for (let i = 0; i < n; i++) {
    const [a, b, c] = [0, 1, 2].map(k => solid.triangles[i * 3 + k] * 3),
      u = [0, 1, 2].map(k => p[b + k] - p[a + k]),
      v = [0, 1, 2].map(k => p[c + k] - p[a + k]),
      normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
      size = Math.hypot(...normal) || 1,
      at = 84 + i * 50;
    for (let k = 0; k < 3; k++) {
      view.setFloat32(at + k * 4, normal[k] / size, true);
      view.setFloat32(at + 12 + k * 4, p[a + k], true);
      view.setFloat32(at + 24 + k * 4, p[b + k], true);
      view.setFloat32(at + 36 + k * 4, p[c + k], true);
    }
  }
  return out;
}
/** Draws a solid seen from above at an angle, lit from the left. */
export function paint(canvas: HTMLCanvasElement, solid: Solid, color = [201, 164, 108], turnDeg = -32, tiltDeg = 42) {
  const g = canvas.getContext('2d')!,
    p = solid.points,
    ct = Math.cos(F.rad(turnDeg)),
    st = Math.sin(F.rad(turnDeg)),
    ce = Math.cos(F.rad(tiltDeg)),
    se = Math.sin(F.rad(tiltDeg)),
    n = p.length / 3,
    seen = new Float32Array(n * 3);
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = p[i * 3] * ct - p[i * 3 + 1] * st,
      y = p[i * 3] * st + p[i * 3 + 1] * ct,
      z = p[i * 3 + 2],
      down = -(y * se + z * ce);
    seen.set([x, down, z * se - y * ce], i * 3);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, down);
    y1 = Math.max(y1, down);
  }
  const scale = Math.min((canvas.width - 40) / (x1 - x0 || 1), (canvas.height - 40) / (y1 - y0 || 1)),
    ox = canvas.width / 2 - ((x0 + x1) / 2) * scale,
    oy = canvas.height / 2 - ((y0 + y1) / 2) * scale,
    faces: { depth: number; light: number; at: number }[] = [];
  for (let i = 0; i < solid.triangles.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => solid.triangles[i + k] * 3),
      ux = seen[b] - seen[a],
      uy = seen[b + 1] - seen[a + 1],
      vx = seen[c] - seen[a],
      vy = seen[c + 1] - seen[a + 1];
    // Seen from behind: hidden.
    if (ux * vy - uy * vx >= 0) continue;
    const e = [0, 1, 2].map(k => p[b + k] - p[a + k]),
      f = [0, 1, 2].map(k => p[c + k] - p[a + k]),
      nx = e[1] * f[2] - e[2] * f[1],
      ny = e[2] * f[0] - e[0] * f[2],
      nz = e[0] * f[1] - e[1] * f[0],
      size = Math.hypot(nx, ny, nz) || 1;
    faces.push({
      depth: seen[a + 2] + seen[b + 2] + seen[c + 2],
      light: 0.55 + 0.4 * Math.max(0, (-0.35 * nx - 0.45 * ny + 0.82 * nz) / size),
      at: i,
    });
  }
  faces.sort((a, b) => a.depth - b.depth);
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.lineWidth = 0.6;
  for (const { light, at } of faces) {
    g.beginPath();
    for (let k = 0; k < 3; k++) {
      const v = solid.triangles[at + k] * 3;
      g.lineTo(ox + seen[v] * scale, oy + seen[v + 1] * scale);
    }
    g.closePath();
    g.fillStyle = g.strokeStyle = `rgb(${color.map(c => Math.round(c * light)).join(' ')})`;
    g.fill();
    g.stroke();
  }
}
/** The track from above with a number at every support, as SVG. */
export function supportMap(model: Pick<TrackExportModel, 'pieces' | 'definitions'>, places: Support[]): string {
  const b = F.bounds(model.pieces, model.definitions),
    size = Math.max(b[2], b[3]) / 45;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b[0] - 60} ${b[1] - 60} ${b[2] + 120} ${b[3] + 120}">` +
    model.pieces
      .map(
        p =>
          `<g transform="translate(${p.x} ${p.y}) rotate(${p.angle}) scale(1 ${p.flip ? -1 : 1})">${F.drawBody(model.definitions[p.definitionId], true)}</g>`
      )
      .join('') +
    places
      .map(
        s =>
          `<circle cx="${s.x.toFixed(1)}" cy="${s.y.toFixed(1)}" r="${(size * 0.9).toFixed(1)}" fill="#fff" stroke="#c02727" stroke-width="${(size / 8).toFixed(1)}"/><text x="${s.x.toFixed(1)}" y="${(s.y + size * 0.38).toFixed(1)}" font-family="sans-serif" font-size="${size.toFixed(1)}" text-anchor="middle" fill="#111">${s.kind}</text>`
      )
      .join('') +
    '</svg>'
  );
}
