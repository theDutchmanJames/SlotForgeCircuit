// The track in 3D: turns the pieces on the table into triangles (build(), plain data that tests can check) and
// draws them with WebGL (view()). Millimetres; x right and y down as in the builder, z up from the table.
import * as F from './core.ts';
import * as DesignTools from './design-tools.ts';
import type { SpaceGuide } from './table-shape.ts';

/** Triangles ready to draw: three corners each, with a normal, a colour and how far in front of its surface it lies. */
export interface Mesh {
  /** x, y, z, normal x, y, z, red, green, blue, layer. */
  data: Float32Array;
  corners: number;
  /** The piece each run of corners belongs to, in order; '' for the table. */
  runs: { id: string; from: number; to: number }[];
  /** [min x, min y, min z, max x, max y, max z] of the track and its table. */
  bounds: number[];
  /** The part to fit in view: without the plain floor around a track that has no table. */
  focus: number[];
  /** The slots of each piece, for putting cars on them. */
  lanes: Map<string, DesignTools.LanePoint[][]>;
}
/** A car of the live preview: where it is on the plan, on which piece, and its size and colour. */
export interface Car {
  pieceId: string;
  x: number;
  y: number;
  heading: number;
  lengthMm: number;
  widthMm: number;
  colour: string;
}
export interface BuildOptions {
  selected?: Set<string>;
  space?: SpaceGuide | null;
}
/** What an empty builder shows. */
const EMPTY = [0, 0, 0, 1000, 700, 0];
/** Numbers per corner in Mesh.data. */
export const STRIDE = 10;
type P3 = [number, number, number];
type Colour = [number, number, number];

const hex = (c: string): Colour => {
    const m = /^#([0-9a-f]{6})$/i.exec(c || '');
    const n = m ? parseInt(m[1], 16) : 0x2d3036;
    return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  },
  mix = (a: Colour, b: Colour, t: number) => a.map((v, i) => v + (b[i] - v) * t) as Colour;
const SLOT: Colour = [0.03, 0.03, 0.04],
  RAIL: Colour = [0.72, 0.74, 0.77],
  RED: Colour = [0.84, 0.19, 0.2],
  WHITE: Colour = [0.93, 0.92, 0.88],
  WOOD: Colour = [0.55, 0.43, 0.29],
  FLOOR: Colour = [0.33, 0.35, 0.39],
  PILLAR: Colour = [0.52, 0.55, 0.6];
/** How tall trackside items stand, in mm; anything else is low. */
const TALL: Record<string, number> = {
  tower: 220,
  lights: 120,
  gantry: 150,
  display: 90,
  loop: 250,
  wall: 40,
  mesh: 60,
};

/** Splits a simple polygon into triangles, as corner indices. */
export function triangulate(points: number[][]): number[][] {
  const cross = (a: number[], b: number[], c: number[]) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let area = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    area += p[0] * q[1] - q[0] * p[1];
  });
  const turn = Math.sign(area) || 1,
    left = points.map((_, i) => i),
    out: number[][] = [];
  let stuck = 0;
  while (left.length > 3 && stuck < left.length) {
    const [i, j, k] = [left.at(-1)!, left[0], left[1]],
      [a, b, c] = [points[i], points[j], points[k]],
      size = turn * cross(a, b, c),
      // An ear: it turns the right way and no other corner lies in it.
      ear =
        size > 1e-9 &&
        !left.some(
          m =>
            m !== i &&
            m !== j &&
            m !== k &&
            turn * cross(a, b, points[m]) > 1e-9 &&
            turn * cross(b, c, points[m]) > 1e-9 &&
            turn * cross(c, a, points[m]) > 1e-9
        );
    if (ear || Math.abs(size) <= 1e-9) {
      if (ear) out.push([i, j, k]);
      left.shift();
      stuck = 0;
    } else {
      left.push(left.shift()!);
      stuck++;
    }
  }
  if (left.length === 3) out.push(left);
  return out;
}
/** Points along an SVG path of moves, lines and cubic curves (the paths of lane changes and branches). */
export function pathPoints(d: string): number[][] {
  const out: number[][] = [];
  for (const [, cmd, rest] of d.matchAll(/([MLHVC])([^MLHVC]*)/g)) {
    const v = (rest.match(/-?\d*\.?\d+(?:e-?\d+)?/gi) || []).map(Number),
      last = out.at(-1) || [0, 0];
    if (cmd === 'H') out.push([v[0], last[1]]);
    else if (cmd === 'V') out.push([last[0], v[0]]);
    else if (cmd === 'C')
      for (let i = 1; i <= 24; i++) {
        const t = i / 24,
          at = (k: number) =>
            (1 - t) ** 3 * last[k] + 3 * (1 - t) ** 2 * t * v[k] + 3 * (1 - t) * t * t * v[2 + k] + t ** 3 * v[4 + k];
        out.push([at(0), at(1)]);
      }
    else for (let i = 0; i + 1 < v.length; i += 2) out.push([v[i], v[i + 1]]);
  }
  return out;
}
/** Cross-sections of a piece along its length: left edge, right edge and how far along; null for pieces with branches. */
function rows(d: SF.PieceDefinition): [number[], number[], number][] | null {
  const q = d.parameters,
    g = d.geometry,
    out: [number[], number[], number][] = [];
  if (q.type.startsWith('curve')) {
    const n = Math.max(2, Math.ceil(q.angleDeg! / 3));
    for (let i = 0; i <= n; i++) {
      const a = F.rad((q.angleDeg! * i) / n);
      out.push([F.G.pt(q.innerRadiusMm! + q.widthMm, a), F.G.pt(q.innerRadiusMm!, a), i / n]);
    }
  } else if (q.type === 'routed-spline' || (q.type === 'track' && q.roads!.length === 1 && !q.outline)) {
    const line = g.sampledOutline!,
      n = line.length / 2;
    for (let i = 0; i < n; i++)
      out.push([line[i], line[line.length - 1 - i], q.type === 'track' ? i / (n - 1) : g.parametersT![i]]);
  } else if (q.type === 'track' || q.type === 'freeform' || q.taper) return null;
  else for (let i = 0; i <= 1; i++) out.push([[q.lengthMm! * i, 0], [q.lengthMm! * i, q.widthMm], i]);
  return out;
}
const inside = ([x, y]: number[], polygon: number[][]) => {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [a, b] = [polygon[i], polygon[j]];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
};

/** The whole track as triangles. */
export function build(items: SF.PlacedPiece[], defs: SF.Definitions, options: BuildOptions = {}): Mesh {
  const out: number[] = [],
    runs: Mesh['runs'] = [],
    bounds = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  const tri = (a: P3, b: P3, c: P3, colour: Colour, layer = 0) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const size = Math.hypot(...n);
    if (size < 1e-9) return;
    n = n.map(k => k / size);
    for (const p of [a, b, c]) {
      out.push(...p, ...n, ...colour, layer);
      for (let k = 0; k < 3; k++) {
        bounds[k] = Math.min(bounds[k], p[k]);
        bounds[k + 3] = Math.max(bounds[k + 3], p[k]);
      }
    }
  };
  const quad = (a: P3, b: P3, c: P3, d: P3, colour: Colour, layer = 0) => {
    tri(a, b, c, colour, layer);
    tri(a, c, d, colour, layer);
  };
  const run = (id: string, draw: () => void) => {
    const from = out.length / STRIDE;
    draw();
    const to = out.length / STRIDE;
    if (to > from) runs.push({ id, from, to });
  };
  /** A flat shape with sides: top corners given, straight down by depth. */
  const slab = (top: P3[], depth: number, colour: Colour) => {
    const down = (p: P3): P3 => [p[0], p[1], p[2] - depth],
      side = mix(colour, [0, 0, 0], 0.25);
    for (const [i, j, k] of triangulate(top)) tri(top[i], top[j], top[k], colour);
    top.forEach((p, i) => {
      const q = top[(i + 1) % top.length];
      quad(p, q, down(q), down(p), side);
    });
  };
  /** A strip of road between cross-sections, with its sides and ends. */
  const strip = (sections: [P3, P3][], depth: number, colour: Colour) => {
    const down = (p: P3): P3 => [p[0], p[1], p[2] - depth],
      side = mix(colour, [0, 0, 0], 0.25);
    sections.forEach(([l, r], i) => {
      if (!i || i === sections.length - 1) quad(l, r, down(r), down(l), side);
      if (!i) return;
      const [pl, pr] = sections[i - 1];
      quad(pl, pr, r, l, colour);
      quad(down(pl), down(pr), down(r), down(l), side);
      quad(pl, l, down(l), down(pl), side);
      quad(pr, r, down(r), down(pr), side);
    });
  };
  /** A flat band along a line, `from` to `to` mm to its right. */
  const band = (line: P3[], from: number, to: number, colour: (i: number) => Colour, layer: number) => {
    const sides = line.map((p, i): [P3, P3] => {
      const a = line[Math.max(0, i - 1)],
        b = line[Math.min(line.length - 1, i + 1)],
        size = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        nx = -(b[1] - a[1]) / size,
        ny = (b[0] - a[0]) / size;
      return [
        [p[0] + nx * from, p[1] + ny * from, p[2]],
        [p[0] + nx * to, p[1] + ny * to, p[2]],
      ];
    });
    for (let i = 1; i < sides.length; i++)
      quad(sides[i - 1][0], sides[i - 1][1], sides[i][1], sides[i][0], colour(i), layer);
  };
  const slot = (line: P3[], layer = 2) => {
    if (line.length < 2) return;
    band(line, -4.5, 4.5, () => RAIL, layer);
    band(line, -1.6, 1.6, () => SLOT, layer + 1);
  };

  const heights = (p: SF.PlacedPiece) =>
      F.Elevation.settings(p.elevation, defs[p.definitionId].parameters.routed?.boardThicknessMm || 10),
    // Track routed into the table itself has no board of its own.
    depth = (p: SF.PlacedPiece) =>
      defs[p.definitionId].parameters.routed?.constructionMode === 'table' ? 1 : heights(p).thicknessMm,
    ends = items.flatMap(p => {
      const e = heights(p);
      return defs[p.definitionId].parameters.type === 'scenery' ? [] : [Math.min(e.startMm, e.endMm) - depth(p)];
    }),
    // The table lies under the lowest track.
    ground = Math.min(0, ...ends),
    footprints = items.map(p => {
      const line = defs[p.definitionId].parameters.type === 'freeform' ? [] : F.outline(defs[p.definitionId]);
      return { p, low: Math.min(heights(p).startMm, heights(p).endMm), polygon: line.map(v => F.point(v, p)) };
    });

  for (const p of items) {
    const d = defs[p.definitionId],
      q = d.parameters,
      g = d.geometry,
      e = heights(p),
      picked = options.selected?.has(p.id),
      paint = (c: Colour) => (picked ? mix(c, RED, 0.45) : c),
      base = paint(q.routed ? mix(WOOD, WHITE, 0.2) : mix(hex(q.tint || d.color), WHITE, 0.06)),
      at = (v: number[], t: number): P3 => {
        const [x, y] = F.point(v, p);
        return [x, y, F.Elevation.at(e, t)];
      },
      [bx, , bw] = g.boundsMm,
      along = (v: number[]) => Math.max(0, Math.min(1, (v[0] - bx) / (bw || 1)));
    run(p.id, () => {
      if (q.type === 'scenery') {
        const top = ground + Math.max(12, TALL[q.detail || ''] || 25) + Math.max(0, e.startMm);
        slab(
          F.outline(d).map((v): P3 => [...(F.point(v, p) as [number, number]), top]),
          top - ground - Math.max(0, e.startMm),
          base
        );
        return;
      }
      if (q.type === 'freeform') {
        if (!g.lanePaths.length) return;
        const zs = g.reference?.heightsMm as number[] | undefined,
          side = q.freeform!.side,
          a = F.FreeForm.edge(d, 0, -side * 45),
          b = F.FreeForm.edge(d, g.lanePaths.length - 1, side * 45),
          z = (i: number) => (zs?.length === a.length ? zs[i] : 0),
          put = (v: number[], i: number): P3 => [...(F.point(v, p) as [number, number]), z(i)];
        strip(
          a.map((v, i): [P3, P3] => [put(v, i), put(b[i], i)]),
          depth(p),
          base
        );
        return;
      }
      const sections = rows(d);
      if (sections)
        strip(
          sections.map(([l, r, t]): [P3, P3] => [at(l, t), at(r, t)]),
          depth(p),
          base
        );
      else
        slab(
          F.outline(d).map(v => at(v, along(v))),
          depth(p),
          base
        );
      // Kerb stripes on the road side of a border.
      if (q.type.endsWith('border') && sections) {
        const inner = q.side === 'inner',
          edge: 0 | 1 = (q.type === 'curve-border') === inner ? 0 : 1,
          other: 0 | 1 = edge ? 0 : 1,
          steps = q.type === 'curve-border' ? sections : straightSteps(sections),
          line = steps.map(s => at(s[edge], s[2])),
          // The band runs onto the border, whichever way the line goes.
          mid = at(steps[0][other], 0),
          [u, v] = line,
          right = (v[0] - u[0]) * (mid[1] - u[1]) - (v[1] - u[1]) * (mid[0] - u[0]) > 0;
        band(line, 0, right ? 14 : -14, i => paint(i % 2 ? RED : WHITE), 2);
      }
      const local = (path: string) => pathPoints(path).map(v => at(v, along(v)));
      for (const b of g.branches || []) slot(local(b.d));
      for (const c of g.alternateLanePaths || []) slot(local(c.switchSvgPath));
    });
  }
  const slots: Mesh['lanes'] = new Map();
  for (const lane of items.length ? DesignTools.sample(items, defs, 18) : [])
    slots.set(lane.pieceId, [...(slots.get(lane.pieceId) || []), lane.points]);
  for (const [id, list] of slots)
    run(id, () =>
      list.forEach(points =>
        slot(
          points.map((v): P3 => [v.x, v.y, v.heightMm]),
          4
        )
      )
    );

  // Legs under raised track, at the start and middle of each piece, unless other track is in the way.
  run('', () => {
    for (const p of items) {
      const d = defs[p.definitionId],
        e = heights(p),
        sections = rows(d);
      if (!sections || d.parameters.type === 'scenery' || d.parameters.type.endsWith('border')) continue;
      const steps = straightSteps(sections);
      for (const [l, r, t] of [steps[0], steps[Math.floor(steps.length / 2)]]) {
        const under = F.Elevation.at(e, t) - depth(p);
        if (under - ground < 15) continue;
        for (const [near, far] of [
          [l, r],
          [r, l],
        ]) {
          const [x, y] = F.point(
            [0, 1].map(k => near[k] + (far[k] - near[k]) * 0.08),
            p
          );
          if (footprints.some(o => o.p !== p && o.low < F.Elevation.at(e, t) - 5 && inside([x, y], o.polygon)))
            continue;
          slab(
            [
              [x - 5, y - 5, under],
              [x + 5, y - 5, under],
              [x + 5, y + 5, under],
              [x - 5, y + 5, under],
            ],
            under - ground,
            PILLAR
          );
        }
      }
    }
  });
  let focus: number[] | null = null;
  // The table or room, or a plain floor around the track.
  run('', () => {
    const space = options.space;
    if (!space && out.length) focus = [...bounds];
    if (space) {
      const table = space.kind === 'table';
      for (const polygon of F.Routed.Table.contours(space))
        slab(
          polygon.map(([x, y]): P3 => [x, y, ground]),
          table ? 18 : 2,
          table ? WOOD : FLOOR
        );
    } else if (items.length) {
      const [x, y, w, h] = F.bounds(items, defs),
        m = Math.max(200, Math.max(w, h) * 0.12);
      slab(
        [
          [x - m, y - m, ground],
          [x + w + m, y - m, ground],
          [x + w + m, y + h + m, ground],
          [x - m, y + h + m, ground],
        ],
        2,
        FLOOR
      );
    }
  });
  return {
    lanes: slots,
    data: Float32Array.from(out),
    corners: out.length / STRIDE,
    runs,
    bounds: out.length ? bounds : EMPTY,
    focus: focus || (out.length ? bounds : EMPTY),
  };
}
/** A straight's two cross-sections, cut into steps of about 30 mm; others stay as they are. */
function straightSteps(sections: [number[], number[], number][]): [number[], number[], number][] {
  if (sections.length !== 2) return sections;
  const [[a, b], [c, d]] = sections,
    n = Math.max(2, Math.round(Math.hypot(c[0] - a[0], c[1] - a[1]) / 30)),
    mid = (u: number[], v: number[], t: number) => u.map((k, i) => k + (v[i] - k) * t);
  return Array.from({ length: n + 1 }, (_, i) => [mid(a, c, i / n), mid(b, d, i / n), i / n]);
}

/** The camera: it looks at `target` from `distance` mm away, turned and tilted in degrees. */
export interface Camera {
  target: P3;
  distance: number;
  turnDeg: number;
  tiltDeg: number;
}
const FIELD = 35;
/** Where the camera stands, and its right, up and forward directions. World y points down the table. */
export function frame(c: Camera) {
  const a = F.rad(c.turnDeg),
    t = F.rad(c.tiltDeg),
    forward: P3 = [Math.sin(a) * Math.cos(t), -Math.cos(a) * Math.cos(t), -Math.sin(t)],
    right: P3 = [Math.cos(a), Math.sin(a), 0],
    up: P3 = [Math.sin(a) * Math.sin(t), -Math.cos(a) * Math.sin(t), Math.cos(t)],
    eye = c.target.map((v, i) => v - forward[i] * c.distance) as P3;
  return { eye, right, up, forward };
}
/** A camera that shows the whole mesh from the same side as before. */
export function fitted(bounds: number[], camera: Pick<Camera, 'turnDeg' | 'tiltDeg'>, aspect: number): Camera {
  const [x0, y0, z0, x1, y1, z1] = bounds,
    target: P3 = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2],
    f = frame({ ...camera, target, distance: 0 }),
    tan = Math.tan(F.rad(FIELD / 2));
  let distance = 100;
  for (const x of [x0, x1])
    for (const y of [y0, y1])
      for (const z of [z0, z1]) {
        const v = [x - target[0], y - target[1], z - target[2]],
          dot = (k: number[]) => v[0] * k[0] + v[1] * k[1] + v[2] * k[2],
          deep = -dot(f.forward);
        distance = Math.max(distance, deep + Math.abs(dot(f.right)) / (tan * aspect), deep + Math.abs(dot(f.up)) / tan);
      }
  return { ...camera, target, distance: distance * 1.06 };
}
/** The piece under a point of the picture (u right, v up, both -1 to 1), or null. */
export function pick(mesh: Mesh, camera: Camera, u: number, v: number, aspect: number): string | null {
  const f = frame(camera),
    tan = Math.tan(F.rad(FIELD / 2)),
    ray = f.forward.map((k, i) => k + f.right[i] * u * tan * aspect + f.up[i] * v * tan),
    at = (i: number) => [0, 1, 2].map(k => mesh.data[i * STRIDE + k]),
    cross = (a: number[], b: number[]) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ],
    dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  let best = Infinity,
    found: string | null = null;
  for (const run of mesh.runs)
    for (let i = run.from; i < run.to; i += 3) {
      const a = at(i),
        e1 = at(i + 1).map((k, j) => k - a[j]),
        e2 = at(i + 2).map((k, j) => k - a[j]),
        h = cross(ray, e2),
        den = dot(e1, h);
      if (Math.abs(den) < 1e-9) continue;
      const s = f.eye.map((k, j) => k - a[j]),
        b = dot(s, h) / den,
        q = cross(s, e1),
        c = dot(ray, q) / den,
        far = dot(e2, q) / den;
      if (b < 0 || c < 0 || b + c > 1 || far <= 0 || far >= best) continue;
      best = far;
      found = run.id || null;
    }
  return found;
}

const VERTEX = `
attribute vec3 place; attribute vec3 facing; attribute vec3 colour; attribute float layer;
uniform mat4 camera; uniform vec3 eye;
varying vec3 shade;
void main() {
  vec3 n = facing;
  if (dot(n, eye - place) < 0.0) n = -n;
  float light = 0.52 + 0.38 * max(0.0, dot(n, normalize(vec3(-0.35, 0.45, 0.82)))) + 0.14 * max(0.0, n.z);
  shade = colour * light;
  gl_Position = camera * vec4(place, 1.0);
  gl_Position.z -= layer * 0.00012 * gl_Position.w;
}`,
  FRAGMENT = `
precision mediump float; varying vec3 shade;
void main() { gl_FragColor = vec4(shade, 1.0); }`;

/** Projection times view, as WebGL wants it (by column). */
export function matrix(c: Camera, aspect: number, reach: number): Float32Array {
  const { eye, right, up, forward } = frame(c),
    near = Math.max(5, c.distance / 60, c.distance - reach),
    far = c.distance + reach,
    s = 1 / Math.tan(F.rad(FIELD / 2)),
    dot = (a: P3) => a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2],
    rows = [
      [...right.map(k => (k * s) / aspect), (-dot(right) * s) / aspect],
      [...up.map(k => k * s), -dot(up) * s],
      [
        ...forward.map(k => (k * (far + near)) / (far - near)),
        (-dot(forward) * (far + near) - 2 * far * near) / (far - near),
      ],
      [...forward, -dot(forward)],
    ];
  return Float32Array.from([0, 1, 2, 3].flatMap(col => rows.map(r => r[col])));
}

/** Cars as triangles, standing on their slots and tilted with the slope. */
export function carsMesh(cars: Car[], lanes: Mesh['lanes']): Float32Array {
  const out: number[] = [];
  for (const c of cars) {
    let best = Infinity,
      z = 0,
      slope = 0;
    for (const points of lanes.get(c.pieceId) || [])
      points.forEach((p, i) => {
        // A FreeForm slot can pass over itself: the one that runs the car's way is meant.
        const turn = Math.abs(F.wrap(p.heading - c.heading)),
          off = F.dist([p.x, p.y], [c.x, c.y]) + 2 * Math.min(turn, 180 - turn);
        if (off >= best) return;
        best = off;
        const a = points[Math.max(0, i - 1)],
          b = points[Math.min(points.length - 1, i + 1)],
          run = F.dist([a.x, a.y], [b.x, b.y]);
        slope = run ? ((b.heightMm - a.heightMm) / run) * (turn > 90 ? -1 : 1) : 0;
        const h = F.rad(c.heading);
        z = p.heightMm + slope * ((c.x - p.x) * Math.cos(h) + (c.y - p.y) * Math.sin(h));
      });
    const h = F.rad(c.heading),
      colour = hex(c.colour);
    // The body, and a lower, darker cabin on top.
    for (const [x0, x1, half, low, high, tint] of [
      [-0.5, 0.5, 0.5, 0.06, 0.2, colour],
      [-0.3, 0.12, 0.38, 0.2, 0.31, mix(colour, SLOT, 0.7)],
    ] as [number, number, number, number, number, Colour][]) {
      const at = (x: number, y: number, up: number): P3 => {
          const along = x * c.lengthMm,
            side = y * c.widthMm;
          return [
            c.x + Math.cos(h) * along - Math.sin(h) * side,
            c.y + Math.sin(h) * along + Math.cos(h) * side,
            z + slope * along + up * c.lengthMm,
          ];
        },
        ring = [at(x0, -half, 0), at(x1, -half, 0), at(x1, half, 0), at(x0, half, 0)],
        lift = (p: P3, up: number): P3 => [p[0], p[1], p[2] + up * c.lengthMm],
        faces = [
          ring.map(p => lift(p, high)),
          ...ring.map((p, i) => {
            const q = ring[(i + 1) % 4];
            return [lift(p, low), lift(q, low), lift(q, high), lift(p, high)];
          }),
        ];
      faces.forEach((f, i) => {
        const [a, b] = [ring[(i + 3) % 4], ring[i % 4]],
          size = F.dist([a[0], a[1]], [b[0], b[1]]) || 1,
          n = i ? [(b[1] - a[1]) / size, -(b[0] - a[0]) / size, 0] : [0, 0, 1];
        for (const k of [0, 1, 2, 0, 2, 3]) out.push(...f[k], ...n, ...tint, 0);
      });
    }
  }
  return Float32Array.from(out);
}

export interface View3DHost {
  /** A piece was clicked, or empty space (null). */
  pick(id: string | null, add: boolean): void;
}
/** Shows meshes on a canvas; drag turns, right or Shift drag moves, the wheel zooms. Null without WebGL. */
export function view(canvas: HTMLCanvasElement, host: View3DHost) {
  const start = canvas.getContext('webgl', { antialias: true, alpha: true });
  if (!start) return null;
  const gl = start;
  let mesh: Mesh | null = null,
    camera: Camera = { target: [0, 0, 0], distance: 3000, turnDeg: -25, tiltDeg: 42 },
    program: WebGLProgram | null = null,
    asked = 0,
    reach = 1,
    trackBuffer: WebGLBuffer | null = null,
    carBuffer: WebGLBuffer | null = null,
    carCorners = 0;
  const aspect = () => Math.max(0.1, (canvas.clientWidth || 1) / (canvas.clientHeight || 1));
  function prepare() {
    const shader = (type: number, source: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      return s;
    };
    program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost())
      throw Error('The 3D view could not start: ' + gl.getProgramInfoLog(program));
    gl.useProgram(program);
    trackBuffer = gl.createBuffer();
    carBuffer = gl.createBuffer();
    carCorners = 0;
    gl.enable(gl.DEPTH_TEST);
    gl.bindBuffer(gl.ARRAY_BUFFER, trackBuffer);
    if (mesh) gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
  }
  /** Draws the triangles in a buffer. */
  function paint(buffer: WebGLBuffer | null, corners: number) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    let at = 0;
    for (const [name, size] of [
      ['place', 3],
      ['facing', 3],
      ['colour', 3],
      ['layer', 1],
    ] as [string, number][]) {
      const where = gl.getAttribLocation(program!, name);
      gl.enableVertexAttribArray(where);
      gl.vertexAttribPointer(where, size, gl.FLOAT, false, STRIDE * 4, at * 4);
      at += size;
    }
    gl.drawArrays(gl.TRIANGLES, 0, corners);
  }
  prepare();
  function draw() {
    asked = 0;
    const w = Math.round(canvas.clientWidth * devicePixelRatio),
      h = Math.round(canvas.clientHeight * devicePixelRatio);
    if (!w || !h || gl.isContextLost()) return;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!mesh) return;
    gl.uniformMatrix4fv(gl.getUniformLocation(program!, 'camera'), false, matrix(camera, aspect(), reach));
    gl.uniform3fv(gl.getUniformLocation(program!, 'eye'), frame(camera).eye);
    paint(trackBuffer, mesh.corners);
    if (carCorners) paint(carBuffer, carCorners);
  }
  // Drawn only when something changed.
  const redraw = () => {
    if (!asked) asked = requestAnimationFrame(draw);
  };
  function measure() {
    if (!mesh) return;
    const [x0, y0, z0, x1, y1, z1] = mesh.bounds;
    // Far enough to reach every corner, wherever the camera was moved to.
    reach =
      Math.hypot(x1 - x0, y1 - y0, z1 - z0) +
      F.dist([camera.target[0], camera.target[1]], [(x0 + x1) / 2, (y0 + y1) / 2]);
  }
  function fit() {
    if (mesh) camera = fitted(mesh.focus, camera, aspect());
    measure();
    redraw();
  }
  function zoom(factor: number) {
    camera.distance = Math.max(150, Math.min(100000, camera.distance * factor));
    redraw();
  }
  function turn(dx: number, dy: number) {
    camera.turnDeg = F.wrap(camera.turnDeg + dx);
    camera.tiltDeg = Math.max(3, Math.min(90, camera.tiltDeg + dy));
    redraw();
  }
  function move(dx: number, dy: number) {
    const f = frame(camera),
      mm = (2 * camera.distance * Math.tan(F.rad(FIELD / 2))) / (canvas.clientHeight || 1),
      // Along the table: “up” on screen is away from you.
      away = [Math.sin(F.rad(camera.turnDeg)), -Math.cos(F.rad(camera.turnDeg))];
    camera.target = [
      camera.target[0] - f.right[0] * dx * mm + away[0] * dy * mm,
      camera.target[1] - f.right[1] * dx * mm + away[1] * dy * mm,
      camera.target[2],
    ];
    measure();
    redraw();
  }
  let last: { x: number; y: number; far: number } | null = null;
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId);
    last = { x: e.clientX, y: e.clientY, far: 0 };
  });
  canvas.addEventListener('pointermove', e => {
    if (!last) return;
    const dx = e.clientX - last.x,
      dy = e.clientY - last.y;
    last = { x: e.clientX, y: e.clientY, far: last.far + Math.hypot(dx, dy) };
    // A click with a shaky hand is still a click.
    if (last.far < 4) return;
    if (e.shiftKey || e.buttons & 6) move(dx, dy);
    else turn(-dx * 0.35, dy * 0.35);
  });
  canvas.addEventListener('pointerup', e => {
    const click = last && last.far < 4 && e.button === 0;
    last = null;
    if (!click || !mesh) return;
    const r = canvas.getBoundingClientRect();
    host.pick(
      pick(mesh, camera, ((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2, aspect()),
      e.shiftKey || e.ctrlKey || e.metaKey
    );
  });
  canvas.addEventListener('pointercancel', () => (last = null));
  canvas.addEventListener('dblclick', fit);
  canvas.addEventListener(
    'wheel',
    e => {
      e.preventDefault();
      zoom(Math.exp(Math.max(-300, Math.min(300, e.deltaY)) * 0.0012));
    },
    { passive: false }
  );
  canvas.addEventListener('keydown', e => {
    const step = { ArrowLeft: [6, 0], ArrowRight: [-6, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.shiftKey) move(step[0] * 5, step[1] * 5);
    else turn(step[0], step[1]);
  });
  canvas.addEventListener('webglcontextlost', e => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => {
    prepare();
    redraw();
  });
  new ResizeObserver(redraw).observe(canvas);
  return {
    show(next: Mesh) {
      mesh = next;
      gl.bindBuffer(gl.ARRAY_BUFFER, trackBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
      measure();
      redraw();
    },
    cars(list: Car[]) {
      if (!mesh || (!list.length && !carCorners)) return;
      const data = carsMesh(list, mesh.lanes);
      carCorners = data.length / STRIDE;
      gl.bindBuffer(gl.ARRAY_BUFFER, carBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      redraw();
    },
    fit,
    zoom,
    camera: () => camera,
  };
}
