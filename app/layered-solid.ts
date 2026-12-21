// A solid made of flat layers, each lying within the one below: a board with grooves of different depths. Built
// straight from the 2D shapes, which is many times faster than cutting in 3D. The geometry library then checks
// that the surface is closed; when it is not, the caller cuts in 3D instead.
import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';

/** Points closer than this are one point, in mm. */
const SAME = 0.0005;

/** Shared points, found back by place. */
class Points {
  readonly at: number[][] = [];
  private readonly cells = new Map<string, number[]>();
  private readonly cell = 20;
  private key = (x: number, y: number) => Math.floor(x / this.cell) + ',' + Math.floor(y / this.cell);
  id(p: number[]): number {
    for (const x of new Set([p[0] - SAME, p[0] + SAME]))
      for (const y of new Set([p[1] - SAME, p[1] + SAME]))
        for (const i of this.cells.get(this.key(x, y)) || [])
          if (Math.abs(this.at[i][0] - p[0]) < SAME && Math.abs(this.at[i][1] - p[1]) < SAME) return i;
    const i = this.at.push([p[0], p[1]]) - 1,
      key = this.key(p[0], p[1]),
      list = this.cells.get(key);
    if (list) list.push(i);
    else this.cells.set(key, [i]);
    return i;
  }
  /** The points that lie on the way from a to b, in order. */
  between(a: number, b: number): number[] {
    const [p, q] = [this.at[a], this.at[b]],
      dx = q[0] - p[0],
      dy = q[1] - p[1],
      length = Math.hypot(dx, dy),
      found: [number, number][] = [],
      // Long edges are walked in steps of half a cell; the cells round each step hold every point near the edge.
      steps = Math.ceil(length / (this.cell / 2)),
      seen = new Set<string>();
    for (let k = 0; k <= steps; k++) {
      const x = p[0] + (dx * k) / (steps || 1),
        y = p[1] + (dy * k) / (steps || 1);
      for (const ox of [-1, 0, 1])
        for (const oy of [-1, 0, 1]) {
          const key = this.key(x + (ox * this.cell) / 2, y + (oy * this.cell) / 2);
          if (seen.has(key)) continue;
          seen.add(key);
          for (const i of this.cells.get(key) || []) {
            if (i === a || i === b) continue;
            const u = this.at[i][0] - p[0],
              v = this.at[i][1] - p[1],
              along = (u * dx + v * dy) / length;
            if (along > 0 && along < length && Math.abs(u * dy - v * dx) / length < SAME) found.push([along, i]);
          }
        }
    }
    return found.sort((m, n) => m[0] - n[0]).map(f => f[1]);
  }
}

/** The solid, or null when the layers do not make a closed one. `tops[i]` is the height layer i reaches. */
export function layered(m: ManifoldToplevel, layers: CrossSection[], tops: number[]): Manifold | null {
  const points = new Points(),
    loopsOf = (cs: CrossSection) =>
      cs
        .toPolygons()
        .map(polygon => polygon.map(p => points.id(p)).filter((id, i, all) => id !== all[(i + 1) % all.length]))
        .filter(loop => loop.length > 2),
    rings = layers.map(loopsOf),
    // The ledge a layer leaves uncovered on the one below it.
    ledges = layers.slice(1).map((cs, i) => {
      const ledge = layers[i].subtract(cs),
        loops = loopsOf(ledge);
      ledge.delete();
      return loops;
    }),
    // Every edge gets all the points that lie on it, so neighbouring faces share their corners.
    split = (loops: number[][]) =>
      loops.map(loop => loop.flatMap((a, i) => [a, ...points.between(a, loop[(i + 1) % loop.length])])),
    walls = rings.map(split),
    steps = ledges.map(split),
    n = points.at.length,
    levels = [0, ...tops],
    vertices = new Float32Array(n * levels.length * 3),
    triangles: number[] = [];
  levels.forEach((z, k) => points.at.forEach((p, i) => vertices.set([p[0], p[1], z], (k * n + i) * 3)));
  const cover = (loops: number[][], level: number, down = false) => {
    if (!loops.length) return;
    const flat = loops.flat(),
      faces = m.triangulate(loops.map(loop => loop.map(i => points.at[i] as [number, number])));
    for (const [a, b, c] of faces) {
      const [x, y, z] = [a, b, c].map(i => flat[i] + level * n);
      triangles.push(...(down ? [x, z, y] : [x, y, z]));
    }
  };
  walls.forEach((loops, k) => {
    for (const loop of loops)
      loop.forEach((a, i) => {
        const b = loop[(i + 1) % loop.length],
          low = k * n,
          high = (k + 1) * n;
        triangles.push(a + low, b + low, b + high, a + low, b + high, a + high);
      });
  });
  cover(walls[0], 0, true);
  steps.forEach((loops, k) => cover(loops, k + 1));
  cover(walls.at(-1)!, levels.length - 1);
  // Leave out the points a level does not use.
  const used = new Map<number, number>(),
    index = Uint32Array.from(triangles, i => {
      if (!used.has(i)) used.set(i, used.size);
      return used.get(i)!;
    }),
    kept = new Float32Array(used.size * 3);
  for (const [i, k] of used) kept.set(vertices.subarray(i * 3, i * 3 + 3), k * 3);
  try {
    const solid = new m.Manifold(new m.Mesh({ numProp: 3, vertProperties: kept, triVerts: index }));
    if (solid.status() === 'NoError' && !solid.isEmpty()) return solid;
    solid.delete();
  } catch {
    // Not closed: the caller has another way.
  }
  return null;
}
