import type * as Forge from './core.ts';

const finite = (n: number, min: number, max: number) => Number.isFinite(n) && n >= min && n <= max;
function height(n: number): number {
  if (!finite(n, -5000, 5000)) throw Error('Track height must be between -5000 and 5000 mm.');
  return n;
}
/**
 * Checks a piece's heights; missing settings mean a flat piece.


 */
// any: untrusted elevation settings from a saved or imported layout, checked field by field here
function settings(raw?: any, thickness = 10): SF.Elevation {
  if (raw === undefined) return { version: 1, startMm: 0, endMm: 0, thicknessMm: thickness, clearanceMm: 50 };
  if (
    !raw ||
    Array.isArray(raw) ||
    Object.keys(raw).some(k => !['version', 'startMm', 'endMm', 'thicknessMm', 'clearanceMm'].includes(k)) ||
    raw.version !== 1
  )
    throw Error('Unsupported elevation settings.');
  height(raw.startMm);
  height(raw.endMm);
  if (!finite(raw.thicknessMm, 0.1, 500) || !finite(raw.clearanceMm, 0, 1000))
    throw Error('Enter a deck thickness of 0.1–500 mm and required clearance of 0–1000 mm.');
  return {
    version: 1,
    startMm: raw.startMm,
    endMm: raw.endMm,
    thicknessMm: raw.thicknessMm,
    clearanceMm: raw.clearanceMm,
  };
}
/** The height a fraction t (0–1) of the way along a piece. */
const at = (s: Pick<SF.Elevation, 'startMm' | 'endMm'>, t: number): number => s.startMm + (s.endMm - s.startMm) * t;
const active = (pieces: SF.PlacedPiece[], defs: SF.Definitions): boolean =>
  pieces.some(
    p =>
      p.elevation !== undefined ||
      defs[p.definitionId].parameters.freeform?.elevation !== undefined ||
      defs[p.definitionId].parameters.freeform?.nodes.some(n => n.heightMm !== undefined)
  );
/** Three corners, each [x, y, …]. */
type Triangle = [number[], number[], number[]];
const cross = (a: number[], b: number[], c: number[]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
/** The part of polygon a (2D) inside triangle b, or [] when they barely touch. */
function overlap(a: number[][], b: Triangle): number[][] {
  let polygon = a.map(p => p.slice(0, 2));
  const sign = Math.sign(cross(...b));
  if (!sign) return [];
  for (let i = 0; i < 3 && polygon.length; i++) {
    const u = b[i],
      v = b[(i + 1) % 3],
      next: number[][] = [];
    for (let j = 0; j < polygon.length; j++) {
      const p = polygon[j],
        q = polygon[(j + 1) % polygon.length],
        d = sign * cross(u, v, p),
        e = sign * cross(u, v, q);
      if (d >= 0) next.push(p);
      if (d >= 0 !== e >= 0) {
        const t = d / (d - e);
        next.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
      }
    }
    polygon = next;
  }
  let area = 0;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i],
      b = polygon[(i + 1) % polygon.length];
    area += a[0] * b[1] - a[1] * b[0];
  }
  return Math.abs(area) > 0.02 ? polygon : [];
}
function z(triangle: Triangle, p: number[]) {
  const [a, b, c] = triangle,
    den = cross(a, b, c);
  return a[2] + (cross(a, p, c) / den) * (b[2] - a[2]) + (cross(a, b, p) / den) * (c[2] - a[2]);
}
function clearance(a: Triangle, b: Triangle, polygon: number[][], sa: SF.Elevation, sb: SF.Elevation): number {
  const ds = polygon.map(p => z(a, p) - z(b, p)),
    lo = Math.min(...ds),
    hi = Math.max(...ds);
  return lo >= 0 ? lo - sa.thicknessMm : hi <= 0 ? -hi - sb.thicknessMm : -Math.max(sa.thicknessMm, sb.thicknessMm);
}
/** One triangle of a piece's surface in 3D, with the piece and its heights. */
interface Strip {
  p: SF.PlacedPiece;
  triangle: Triangle;
  s: SF.Elevation;
}
/** A height problem or note (checks()); pieceIds and point say where. */
export interface ElevationIssue {
  code: string;
  message: string;
  pieceIds?: string[];
  point?: number[];
  gapMm?: number;
  requiredMm?: number;
}
type Row = [number[], number[], number];
function strips(p: SF.PlacedPiece, d: SF.PieceDefinition, F: typeof Forge): Strip[] {
  const q = d.parameters,
    s = settings(p.elevation, q.routed?.boardThicknessMm || 10),
    rows: Row[] = [];
  const put = (a: number[], b: number[], t: number) => rows.push([a, b, t]);
  if (q.type === 'freeform') return [];
  if (q.type === 'routed-spline') {
    const outline = d.geometry.sampledOutline!,
      n = outline.length / 2;
    for (let i = 0; i < n; i++) put(outline[i], outline[outline.length - 1 - i], d.geometry.parametersT[i]);
  } else if (q.type.startsWith('curve')) {
    const n = Math.max(2, Math.ceil(q.angleDeg! / 2));
    for (let i = 0; i <= n; i++) {
      const a = F.rad((q.angleDeg! * i) / n);
      put(F.G.pt(q.innerRadiusMm!, a), F.G.pt(q.innerRadiusMm! + q.widthMm, a), i / n);
    }
  } else if (q.type === 'scenery') return [];
  else if (q.type === 'track' && q.roads!.length === 1 && !q.outline) {
    // One shaped road: its outline is the left edge, then the right edge back.
    const outline = d.geometry.sampledOutline!,
      n = outline.length / 2;
    for (let i = 0; i < n; i++) put(outline[i], outline[outline.length - 1 - i], i / (n - 1));
  } else if (q.type === 'track' || q.taper) {
    // Branches and crossings: their footprint, rising from one end to the other.
    const b = d.geometry.boundsMm;
    put([b[0], b[1]], [b[0], b[1] + b[3]], 0);
    put([b[0] + b[2], b[1]], [b[0] + b[2], b[1] + b[3]], 1);
  } else {
    put([0, 0], [0, q.widthMm], 0);
    put([q.lengthMm!, 0], [q.lengthMm!, q.widthMm], 1);
  }
  const tris: Strip[] = [];
  for (let i = 1; i < rows.length; i++) {
    const prev = rows[i - 1],
      next = rows[i],
      pt = (r: Row, j: 0 | 1) => [...F.point(r[j], p), at(s, r[2])],
      a = pt(prev, 0),
      b = pt(prev, 1),
      c = pt(next, 0),
      e = pt(next, 1);
    for (const triangle of [
      [a, b, c],
      [b, e, c],
    ] satisfies Triangle[])
      if (Math.abs(cross(...triangle)) > 0.01) tris.push({ p, triangle, s });
  }
  return tris;
}
const cache = new Map<string, ElevationIssue[]>();
/** Bridge clearance and joined-height checks for a layout. */
function checks(pieces: SF.PlacedPiece[], defs: SF.Definitions, F: typeof Forge): ElevationIssue[] {
  if (!active(pieces, defs)) return [];
  const key = JSON.stringify(pieces.map(p => [p, defs[p.definitionId].parameters]));
  if (cache.has(key)) return structuredClone(cache.get(key)!);
  const issues: ElevationIssue[] = [],
    pairs = new Map<string, { pieceIds: string[]; gapMm: number; requiredMm: number; point: number[] }>(),
    grid = new Map<string, Strip[]>(),
    cell = 300;
  let comparisons = 0,
    incomplete = false;
  // With the geometry library loaded, pieces are only compared when their footprints really overlap,
  // so a big layout no longer runs out of comparisons.
  const exact = F.Overlaps.find(pieces, defs, F, F.Overlaps.solid),
    known = new Set(exact ? pieces.filter(p => F.Overlaps.solid(defs[p.definitionId])).map(p => p.id) : []),
    overlapping = new Set((exact || []).map(o => [...o.pieceIds].sort().join(':')));
  for (const p of pieces) {
    const d = defs[p.definitionId];
    if (d.parameters.type === 'freeform') {
      for (const issue of d.geometry.warnings || [])
        if (issue.code === 'overpass')
          issues.push({ ...issue, pieceIds: [p.id], ...(issue.point ? { point: F.point(issue.point, p) } : {}) });
      continue;
    }
    for (const rec of strips(p, d, F)) {
      const t = rec.triangle,
        x0 = Math.floor(Math.min(...t.map(p => p[0])) / cell),
        x1 = Math.floor(Math.max(...t.map(p => p[0])) / cell),
        y0 = Math.floor(Math.min(...t.map(p => p[1])) / cell),
        y1 = Math.floor(Math.max(...t.map(p => p[1])) / cell),
        seen = new Set<Strip>();
      if ((x1 - x0 + 1) * (y1 - y0 + 1) > 10000) {
        incomplete = true;
        continue;
      }
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++) {
          const k = x + ',' + y;
          for (const other of grid.get(k) || []) {
            if (other.p.id === p.id || seen.has(other)) continue;
            seen.add(other);
            if (known.has(p.id) && known.has(other.p.id) && !overlapping.has([p.id, other.p.id].sort().join(':')))
              continue;
            if (++comparisons > 1000000) {
              incomplete = true;
              break;
            }
            const polygon = overlap(t, other.triangle);
            if (!polygon.length) continue;
            const gap = clearance(t, other.triangle, polygon, rec.s, other.s),
              required = Math.max(rec.s.clearanceMm, other.s.clearanceMm),
              id = [p.id, other.p.id].sort().join(':');
            if (!pairs.has(id) || gap < pairs.get(id)!.gapMm)
              pairs.set(id, { pieceIds: [p.id, other.p.id], gapMm: gap, requiredMm: required, point: polygon[0] });
          }
          if (comparisons > 1000000) break;
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k)!.push(rec);
        }
      if (comparisons > 1000000) break;
    }
    if (comparisons > 1000000) break;
  }
  for (const pair of pairs.values()) {
    const good = pair.gapMm >= pair.requiredMm - 0.05;
    issues.push({
      ...pair,
      code: good ? 'overpass' : 'height-clearance',
      message:
        pair.gapMm < 0
          ? 'Pieces overlap at nearly the same height: raise one by at least ' +
            Math.ceil(pair.requiredMm - pair.gapMm) +
            ' mm for a bridge, or move it.'
          : (good ? 'Bridge clearance' : 'Insufficient bridge clearance') +
            ': ' +
            pair.gapMm.toFixed(1) +
            ' mm below the upper deck; ' +
            pair.requiredMm +
            ' mm required.',
    });
  }
  const ports = pieces.flatMap(p => F.ports(p, defs));
  for (let i = 0; i < ports.length; i++)
    for (let j = 0; j < i; j++) {
      const a = ports[i],
        b = ports[j];
      if (
        a.pieceId !== b.pieceId &&
        F.dist(a.position, b.position) < 0.15 &&
        Math.abs(Math.abs(F.wrap(a.angle - b.angle)) - 180) < 0.1 &&
        F.compatible(a, b) &&
        F.slotsMatch(a, b) &&
        Math.abs(a.heightMm - b.heightMm) > 0.15
      )
        issues.push({
          code: 'height-join',
          pieceIds: [a.pieceId, b.pieceId],
          point: a.position,
          message:
            'Joined ends differ in height by ' +
            Math.abs(a.heightMm - b.heightMm).toFixed(1) +
            ' mm. Match their surface heights.',
        });
    }
  if (incomplete)
    issues.push({
      code: 'height-budget',
      message: 'Elevation checks are incomplete: this layout exceeds the overlap-check budget.',
    });
  if (cache.size >= 8) cache.delete(cache.keys().next().value!);
  cache.set(key, issues);
  // Keep only the last few layouts (undo and redo hit these); older ones are dropped.
  while (cache.size > 6) cache.delete(cache.keys().next().value!);
  return structuredClone(issues);
}
export { height, settings, at, active, checks, overlap, clearance };
