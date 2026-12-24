import * as Car from './car-envelope.ts';
import * as F from './core.ts';
import * as Gap from './gap-search.ts';
import * as RC from './routed-checks.ts';
import * as Space from './space.ts';
// worldSegments() falls back to each lane's own length when a section has none.
import type { Port, RouteSection } from './core.ts';
import type { FreeformNode } from './freeform.ts';
import type { Vec } from './routed-spline.ts';
import type { SpaceGuide } from './table-shape.ts';

/** A design review finding (issues(), clearance()), with the pieces it concerns and where. */
export interface DesignIssue {
  code: string;
  message: string;
  pieceIds?: string[];
  point?: Vec;
  nodeId?: string;
  paths?: number[];
  gapMm?: number;
  requiredMm?: number;
}
/** A row of the piece inventory (inventory()). */
export interface InventoryRow {
  key: string;
  name: string;
  pack: string;
  sku: string;
  used: number;
  owned: number;
  pieceIds: string[];
  missing: number;
}
/** A way to fill a gap between two open ends (gapSuggestions()). */
export interface GapSuggestion {
  items: SF.PlacedPiece[];
  gapMm: number;
  angleDeg: number;
  definitions: SF.Definitions;
  /** The pieces would lie on top of the track that is there. */
  overlaps: boolean;
}
/** A piece of a connected stretch in driving order, entered at connector `entry` (chain()). */
export interface ChainEntry {
  p: SF.PlacedPiece;
  entry: number;
  d: SF.PieceDefinition;
}
/** A sampled position along a lane (sample()): world position, heading in degrees, curvature per mm. */
export interface LanePoint {
  x: number;
  y: number;
  heading: number;
  curvature: number;
  heightMm: number;
}
export interface LaneSample {
  pieceId: string;
  lane: number;
  points: LanePoint[];
}

const distance = F.dist,
  sub = (a: Vec, b: Vec) => a.map((v, i) => v - b[i]);
function expanded(items: SF.PlacedPiece[], ids: string[]): string[] {
  const chosen = new Set(ids),
    groups = new Set(items.filter(p => chosen.has(p.id) && p.groupId).map(p => p.groupId));
  return items.filter(p => chosen.has(p.id) || groups.has(p.groupId)).map(p => p.id);
}
function editable(items: SF.PlacedPiece[], ids: string[]) {
  if (items.some(p => ids.includes(p.id) && p.locked)) throw Error('Unlock the selected pieces before editing them.');
}
function group(items: SF.PlacedPiece[], ids: string[], remove = false): SF.PlacedPiece[] {
  editable(items, ids);
  if (!remove && ids.length < 2) throw Error('Select at least two pieces to group.');
  const groupId = F.uid();
  return items.map(p => {
    if (!ids.includes(p.id)) return p;
    const q = { ...p };
    if (remove) delete q.groupId;
    else q.groupId = groupId;
    return q;
  });
}
/** Order numbers sold as a set of different pieces, by plain key: the name of each kind (useCatalogue()). */
const sharedNumbers = new Map<string, string[]>();
/** Tells which order numbers stand for more than one kind of piece, so each kind is counted apart. */
function useCatalogue(packs: { pieces: Pick<SF.PieceDefinition, 'family' | 'sku' | 'name'>[] }[]) {
  sharedNumbers.clear();
  const names = new Map<string, Set<string>>();
  for (const d of packs.flatMap(p => p.pieces))
    if (d.sku) {
      const key = d.family + '|sku:' + d.sku;
      names.set(key, (names.get(key) || new Set()).add(d.name));
    }
  for (const [key, kinds] of names) if (kinds.size > 1) sharedNumbers.set(key, [...kinds]);
}
/** What a piece is counted under: its order number, with its name when that number covers several kinds. */
const inventoryKey = (d: Pick<SF.PieceDefinition, 'id' | 'family' | 'sku' | 'name'>) => {
  if (!d.sku) return d.id;
  const key = d.family + '|sku:' + d.sku;
  return sharedNumbers.has(key) ? key + '|' + d.name : key;
};
/**
 * Owned counts saved before the kinds of a shared order number were counted apart, divided evenly over those
 * kinds: such sets hold as many of each. Once a kind has its own count, the old one is left out.
 */
function splitShared(owned: Record<string, number> = {}): Record<string, number> {
  const out: Record<string, number> = { ...owned };
  for (const [key, kinds] of sharedNumbers) {
    if (!(key in out)) continue;
    const total = out[key],
      keys = kinds.map(name => key + '|' + name);
    delete out[key];
    if (keys.some(k => k in out)) continue;
    keys.forEach((k, i) => {
      const n = Math.floor(total / keys.length) + (i < total % keys.length ? 1 : 0);
      if (n) out[k] = n;
    });
  }
  return out;
}
/**
 * The ids of the pieces you still have to buy: of each kind, the ones placed after your own ran out.
 * Routed sections are made, not bought.
 */
function toBuy(items: SF.PlacedPiece[], defs: SF.Definitions, owned: Record<string, number> = {}): Set<string> {
  return new Set(
    inventory(
      items.filter(p => !defs[p.definitionId].parameters.routed),
      defs,
      owned
    ).flatMap(r => r.pieceIds.slice(r.owned))
  );
}
/** The owned counts to raise so that you own at least these pieces; never lowers a count. */
function markOwned(
  group: SF.PlacedPiece[],
  defs: SF.Definitions,
  owned: Record<string, number> = {}
): Record<string, number> {
  return Object.fromEntries(
    inventory(
      group.filter(p => !defs[p.definitionId].parameters.routed),
      defs,
      owned
    )
      .filter(r => r.missing)
      .map(r => [r.key, r.used])
  );
}
function inventory(items: SF.PlacedPiece[], defs: SF.Definitions, owned: Record<string, number> = {}): InventoryRow[] {
  const map = new Map<string, Omit<InventoryRow, 'missing'>>();
  for (const p of items) {
    const d = defs[p.definitionId],
      key = inventoryKey(d);
    if (!map.has(key))
      map.set(key, {
        key,
        name: d.name,
        pack: d.pack,
        sku: d.sku || '',
        used: 0,
        owned: owned[key] ?? 0,
        pieceIds: [],
      });
    const row = map.get(key)!;
    row.used++;
    row.pieceIds.push(p.id);
  }
  return [...map.values()].map(r => ({ ...r, missing: Math.max(0, r.used - r.owned) }));
}
function shoppingCSV(rows: InventoryRow[]) {
  const q = (s: unknown) =>
    '"' +
    String(s)
      .replace(/^(\s*[=+@-])/, "'$1")
      .replaceAll('"', '""') +
    '"';
  return (
    '\uFEFF' +
    [
      ['Piece', 'Pack', 'Product code', 'Used', 'Owned', 'Missing'],
      ...rows.filter(r => r.missing).map(r => [r.name, r.pack, r.sku, r.used, r.owned, r.missing]),
    ]
      .map(r => r.map(q).join(','))
      .join('\r\n')
  );
}
function catalogueDefinition(d: SF.PieceDefinition, defs: SF.Definitions): SF.PieceDefinition {
  const merged = F.mergeDefinitions({ [d.id]: d }, [F.pose(d)], defs);
  Object.assign(defs, merged.definitions);
  return defs[merged.pieces[0].definitionId];
}
function replace(
  items: SF.PlacedPiece[],
  defs: SF.Definitions,
  id: string,
  replacement: SF.PieceDefinition | null | undefined,
  end = 0
) {
  const old = items.find(p => p.id === id);
  if (!old) throw Error('Select a piece to replace.');
  editable(items, [id]);
  const target = F.ports(old, defs)[end];
  if (!target || !replacement || replacement.geometry?.connectors.length !== 2)
    throw Error('Replacement needs two road connectors.');
  const nd = { ...defs },
    d = catalogueDefinition(F.validateDefinition(replacement), nd),
    pose = F.join({ ...old, definitionId: d.id }, d, end, { ...target, angle: F.wrap(target.angle + 180) }),
    port = F.ports(pose, nd)[end];
  if (!F.compatible(port, target) || !F.slotsMatch(port, target, 0.15))
    throw Error('The replacement has different connectors or lane spacing.');
  const next = items.map(p => (p.id === id ? pose : p)),
    other = F.ports(old, defs)[1 - end],
    newOther = F.ports(pose, nd)[1 - end];
  return {
    items: next,
    definitions: nd,
    gapMm: distance(other.position, newOther.position),
    angleDeg: Math.abs(F.wrap(other.angle - newOther.angle)),
  };
}
function gapSuggestions(
  items: SF.PlacedPiece[],
  defs: SF.Definitions,
  start: Port,
  end: Port,
  candidates: SF.PieceDefinition[],
  { depth = 8, budget = 300000 } = {}
) {
  if (!start || !end || (start.pieceId === end.pieceId && start.index === end.index))
    throw Error('Choose two different open ends.');
  if (Math.abs(start.heightMm - end.heightMm) > 0.15)
    throw Error('Match the open-end heights before searching for a flat connection.');
  const nd = { ...defs },
    moves: (Gap.Move & { d: SF.PieceDefinition; flip: boolean })[] = [],
    known = new Set<string>();
  const place = (d: SF.PieceDefinition, flip: boolean, port: Port) => {
    const p = F.pose(d);
    if (start.heightMm)
      p.elevation = { ...F.Elevation.settings(undefined), startMm: start.heightMm, endMm: start.heightMm };
    p.flip = flip;
    return F.join(p, d, 0, port);
  };
  // What each piece that fits the start does: how far it brings you and how much it turns.
  for (const raw of candidates) {
    if (
      !['straight', 'curve'].includes(raw.parameters?.type) ||
      raw.parameters.routed ||
      raw.parameters.laneChange ||
      raw.geometry?.connectors.length !== 2 ||
      !F.compatible(F.ports(F.pose(raw), { [raw.id]: raw })[0], start)
    )
      continue;
    const d = catalogueDefinition(raw, nd);
    for (const flip of d.mirror ? [false, true] : [false]) {
      const [a, b] = F.ports(place(d, flip, start), nd);
      if (!F.compatible(a, start) || !F.slotsMatch(a, start, 0.15)) continue;
      const x = b.position[0] - start.position[0],
        y = b.position[1] - start.position[1],
        c = Math.cos(F.rad(start.angle)),
        n = Math.sin(F.rad(start.angle)),
        move = { dx: x * c + y * n, dy: y * c - x * n, turn: F.wrap(b.angle - start.angle) },
        // A copy of a piece in another pack brings nothing new.
        key = [move.dx, move.dy, move.turn].map(v => Math.round(v * 1000) || 0).join(',');
      if (known.has(key)) continue;
      known.add(key);
      moves.push({ ...move, d, flip });
    }
  }
  const { routes, visited, limited } = Gap.searchGap(
      { x: start.position[0], y: start.position[1], heading: start.angle },
      { x: end.position[0], y: end.position[1], heading: F.wrap(end.angle + 180) },
      moves,
      { depth, budget }
    ),
    found: GapSuggestion[] = [];
  for (const route of routes) {
    // Place the pieces for real: only what truly joins at both ends counts.
    const placed: SF.PlacedPiece[] = [];
    let port = start,
      fits = true;
    for (const i of route) {
      const { d, flip } = moves[i],
        p = place(d, flip, port),
        [a, b] = F.ports(p, nd);
      fits &&= F.compatible(a, port) && F.slotsMatch(a, port, 0.15);
      placed.push(p);
      port = b;
    }
    const gapMm = distance(port.position, end.position),
      angleDeg = Math.abs(Math.abs(F.wrap(port.angle - end.angle)) - 180);
    if (
      !fits ||
      gapMm >= 0.15 ||
      angleDeg >= 0.1 ||
      !F.compatible(port, end) ||
      !F.slotsMatch(port, end, 0.15) ||
      Math.abs(port.heightMm - end.heightMm) >= 0.15
    )
      continue;
    const fresh = new Set(placed.map(p => p.id)),
      overlaps = (F.Overlaps.find([...items, ...placed], nd, F) || []).some(o => o.pieceIds.some(id => fresh.has(id)));
    found.push({ items: placed, gapMm, angleDeg, definitions: nd, overlaps });
  }
  // Ways that keep clear of the track first; the search itself gives the shortest first.
  found.sort((a, b) => Number(a.overlaps) - Number(b.overlaps) || a.items.length - b.items.length);
  return { found: found.slice(0, 8), visited, limited: limited || found.length > 8 };
}
function chain(items: SF.PlacedPiece[], defs: SF.Definitions, ids: string[]) {
  const subset = items.filter(p => ids.includes(p.id));
  if (!subset.length) throw Error('Select a connected stretch.');
  const net = F.connections(subset, defs);
  if (net.ambiguous.size || ![0, 2].includes(net.open.length)) throw Error('Select one unbranched connected stretch.');
  const first = net.open[0] || F.ports(subset[0], defs)[0],
    order: ChainEntry[] = [],
    seen = new Set<string>();
  let id = first.pieceId,
    entry = first.index;
  while (!seen.has(id)) {
    seen.add(id);
    // Every id in the walk is a piece of the subset (its first open end or a link between its pieces).
    const p = subset.find(p => p.id === id)!;
    order.push({ p, entry, d: defs[p.definitionId] });
    const link = net.links.get(id + ':' + (1 - entry));
    if (!link) break;
    id = link.pieceId;
    entry = link.index;
  }
  if (order.length !== subset.length) throw Error('The selection contains separate stretches.');
  return { order, closed: net.open.length === 0 };
}
function ramp(items: SF.PlacedPiece[], defs: SF.Definitions, ids: string[], start: number, end: number) {
  editable(items, ids);
  if (![start, end].every(v => Number.isFinite(v) && v >= -5000 && v <= 5000))
    throw Error('Heights must be within ±5,000 mm.');
  const { order, closed } = chain(items, defs, ids);
  if (closed && start !== end) throw Error('Choose an open stretch for a ramp.');
  // A missing length makes the total NaN, which the check below rejects.
  const lengths = order.map(q => q.d.geometry.centrelineLengthMm!),
    total = lengths.reduce((a, b) => a + b, 0);
  if (!total) throw Error('This selection has no calculated road length.');
  let pos = 0;
  const next = new Map<string, SF.PlacedPiece>(),
    smooth = (t: number) => t * t * (3 - 2 * t);
  for (const [i, { p, entry, d }] of order.entries()) {
    const a = start + (end - start) * smooth(pos / total);
    pos += lengths[i];
    const b = start + (end - start) * smooth(pos / total);
    next.set(p.id, {
      ...p,
      elevation: {
        ...F.Elevation.settings(p.elevation, d.parameters.routed?.boardThicknessMm || 10),
        startMm: entry ? b : a,
        endMm: entry ? a : b,
      },
    });
  }
  return {
    items: items.map(p => next.get(p.id) || p),
    maxGradientPct: Math.max(
      ...order.map(({ p, d }) => {
        const e = next.get(p.id)!.elevation!;
        return (Math.abs(e.endMm - e.startMm) / d.geometry.centrelineLengthMm!) * 100;
      })
    ),
    lengthMm: total,
  };
}
function issues(
  items: SF.PlacedPiece[],
  defs: SF.Definitions,
  table: SpaceGuide | null,
  car: { widthMm: number; lengthMm: number } | null = null
): DesignIssue[] {
  const out: DesignIssue[] = [];
  const over = table && items.length ? Space.sticksOut(items, defs, table) : null;
  if (over?.length)
    out.push({
      code: 'space',
      pieceIds: over.map(o => o.pieceId),
      point: over[0].point,
      message:
        (over.length === 1
          ? defs[items.find(p => p.id === over[0].pieceId)!.definitionId].name + ' sticks out'
          : over.length + ' pieces stick out') +
        (table!.kind === 'table' ? ' over the edge of the table' : ' of your space') +
        `, by up to ${Math.max(1, Math.round(over[0].overMm))} mm.`,
    });
  if (car) out.push(...carIssues(items, defs, table, car));
  for (const p of F.connections(items, defs).open)
    out.push({
      code: 'open-end',
      message:
        'Open end ' +
        (p.index ? 'B' : 'A') +
        ' — ' +
        defs[p.pieceId ? items.find(i => i.id === p.pieceId)!.definitionId : ''].name,
      point: p.position,
      pieceIds: [p.pieceId],
    });
  out.push(...F.Elevation.checks(items, defs, F));
  out.push(...F.Overlaps.issues(items, defs, F));
  if (items.some(p => defs[p.definitionId].parameters.routed && defs[p.definitionId].parameters.type !== 'freeform'))
    // With the library loaded the table's edge is checked above, with the distance.
    out.push(...RC.checks(items, defs, table).filter(i => !(over && i.code === 'table')));
  for (const p of items) {
    const d = defs[p.definitionId];
    if (d.parameters.type === 'freeform')
      out.push(
        ...F.FreeForm.check(d, table, p)
          .filter(i => !(over && i.code === 'table'))
          .map(i => {
            const node = d.parameters.freeform!.nodes.find((n: FreeformNode) => n.id === i.nodeId);
            return { ...i, ...(!i.point && node ? { point: F.point(node.p, p) } : {}), pieceIds: [p.id] };
          })
      );
  }
  return out;
}
function sample(items: SF.PlacedPiece[], defs: SF.Definitions, step = 25): LaneSample[] {
  const total = items.reduce(
    (sum, p) =>
      sum +
      (defs[p.definitionId].geometry.lanePaths.length
        ? defs[p.definitionId].geometry.lanePaths
        : defs[p.definitionId].geometry.previewLanes || []
      ).reduce((n: number, l: SF.LanePath) => n + l.lengthMm, 0),
    0
  );
  step = Math.max(step, total / 12000);
  const out: LaneSample[] = [];
  for (const p of items) {
    const d = defs[p.definitionId],
      paths: SF.LanePath[] = d.geometry.lanePaths.length ? d.geometry.lanePaths : d.geometry.previewLanes || [];
    for (let i = 0; i < paths.length; i++) {
      const lane = paths[i],
        segments = F.worldSegments(
          { sections: [{ pieceId: p.id, laneIndex: i, reverse: false } as RouteSection] },
          [p],
          {
            [d.id]: { ...d, geometry: { ...d.geometry, lanePaths: paths } },
          }
        );
      for (const s of segments) {
        const len = s.lengthMm ?? lane.lengthMm,
          n = Math.min(800, Math.max(2, Math.ceil(len / step))),
          pts: LanePoint[] = [];
        for (let j = 0; j <= n; j++) {
          const t = j / n;
          let q: Omit<LanePoint, 'heightMm'> | undefined;
          if (s.type === 'polyline') q = F.Routed.Spline.at(s, len * t);
          else if (s.type === 'line')
            q = {
              x: s.from[0] + (s.to[0] - s.from[0]) * t,
              y: s.from[1] + (s.to[1] - s.from[1]) * t,
              heading: (Math.atan2(s.to[1] - s.from[1], s.to[0] - s.from[0]) * 180) / Math.PI,
              curvature: 0,
            };
          else if (s.type === 'arc') {
            const a = F.rad(s.startAngleDeg + s.sweepDeg * t);
            q = {
              x: s.center[0] + s.radiusMm * Math.cos(a),
              y: s.center[1] + s.radiusMm * Math.sin(a),
              heading: F.deg(a) + Math.sign(s.sweepDeg) * 90,
              curvature: Math.sign(s.sweepDeg) / s.radiusMm,
            };
          }
          if (q) {
            let z = F.Elevation.at(F.Elevation.settings(p.elevation, d.parameters.routed?.boardThicknessMm || 10), t);
            if (s.type === 'polyline') {
              const ds = s.distancesMm;
              let lo = 0,
                hi = ds.length - 1;
              while (hi - lo > 1) {
                const mid = (lo + hi) >> 1;
                if (ds[mid] <= len * t) lo = mid;
                else hi = mid;
              }
              const f = (len * t - ds[lo]) / (ds[hi] - ds[lo] || 1);
              if (d.geometry.reference?.heightsMm?.length === ds.length) {
                const zs = d.geometry.reference.heightsMm;
                z = zs[lo] + (zs[hi] - zs[lo]) * f;
              } else if (d.geometry.parametersT?.length === ds.length) {
                const ts = d.geometry.parametersT;
                z = F.Elevation.at(
                  F.Elevation.settings(p.elevation, d.parameters.routed?.boardThicknessMm || 10),
                  ts[lo] + (ts[hi] - ts[lo]) * f
                );
              }
            }
            pts.push({ ...q, heightMm: z });
          }
        }
        out.push({ pieceId: p.id, lane: i, points: pts });
      }
    }
  }
  return out;
}
function overlay(
  items: SF.PlacedPiece[],
  defs: SF.Definitions,
  { curvature = false, envelope = false, widthMm = 56, lengthMm = 141, driftMm = 0 } = {}
) {
  if (!curvature && !envelope) return '';
  let out = '';
  const exact = envelope ? Car.draw(items, defs, { widthMm, lengthMm, driftMm }, sample) : null;
  if (exact !== null) {
    out = exact;
    envelope = false;
  }
  for (const lane of curvature || envelope ? sample(items, defs) : []) {
    for (let i = 1; i < lane.points.length; i++) {
      const a = lane.points[i - 1],
        b = lane.points[i],
        r = Math.abs(b.curvature) > 1e-9 ? 1 / Math.abs(b.curvature) : Infinity,
        color = r < 150 ? '#e5484d' : r < 300 ? '#ef963d' : r < 600 ? '#cfbf44' : r < 1200 ? '#4ab891' : '#579bd4';
      if (curvature)
        out += `<path d="M ${a.x} ${a.y} L ${b.x} ${b.y}" stroke="${color}" stroke-width="9" fill="none"/>`;
      if (envelope && i % 3 === 0)
        out += `<rect x="${-lengthMm / 2}" y="${-widthMm / 2 - driftMm}" width="${lengthMm}" height="${widthMm + 2 * driftMm}" transform="translate(${b.x} ${b.y}) rotate(${b.heading})" fill="#bd81ed" fill-opacity=".08" stroke="#bd81ed" stroke-opacity=".5" stroke-width="1"/>`;
    }
  }
  return out;
}
/** Cars that would touch each other or stick out over the table, for the checks: only when the library is loaded. */
function carIssues(
  items: SF.PlacedPiece[],
  defs: SF.Definitions,
  table: SpaceGuide | null,
  car: { widthMm: number; lengthMm: number }
): DesignIssue[] {
  // A car wider than the lanes are apart touches everywhere: most likely the car's scale is not that of the track.
  let spacing = Infinity;
  for (const p of items) {
    const q = defs[p.definitionId].parameters;
    if ((q.laneCount ?? 0) > 1 && q.laneSpacingMm && !q.squeeze && !q.laneAdjustment)
      spacing = Math.min(spacing, q.laneSpacingMm);
  }
  if (car.widthMm > spacing)
    return [
      {
        code: 'car-scale',
        pieceIds: [],
        message: `The preview car is ${Math.round(car.widthMm)} mm wide and the lanes are ${Math.round(spacing)} mm apart. Set the scale of your cars under Preview car to check if they touch.`,
      },
    ];
  return Car.issues(items, defs, table, { ...car, driftMm: 0 }, sample) || [];
}
/** One sampled car position in clearance(). */
interface CarSample {
  /** Id of the lane route this sample lies on, if the circuit is closed. */
  route: string | undefined;
  lane: number;
  pieceId: string;
  p: number[];
  z: number;
  corners: number[][];
  e: SF.Elevation;
  heading?: number;
}
function clearance(
  items: SF.PlacedPiece[],
  defs: SF.Definitions,
  table: SpaceGuide | null,
  size: { widthMm: number; lengthMm: number },
  drift = 0
): DesignIssue[] {
  if (
    ![size.widthMm, size.lengthMm].every(v => Number.isFinite(v) && v > 0 && v <= 5000) ||
    !Number.isFinite(drift) ||
    drift < 0 ||
    drift > 300
  )
    throw Error('Use valid car dimensions and a drift allowance from 0 to 300 mm.');
  const exact = Car.issues(items, defs, table, { ...size, driftMm: drift }, sample);
  if (exact) return exact;
  const lanes = sample(items, defs, Math.max(10, size.lengthMm / 6)),
    issues: DesignIssue[] = [],
    reported = new Set<string>(),
    grid = new Map<string, CarSample[]>(),
    cell = Math.hypot(size.lengthMm, size.widthMm + 2 * drift),
    routes = new Map<string, string>(),
    net = F.routes(items, defs);
  let comparisons = 0,
    count = 0;
  for (const route of net.routes) for (const s of route.sections) routes.set(s.pieceId + ':' + s.laneIndex, route.id);
  for (const lane of lanes) {
    // Lanes are sampled from these items.
    const p = items.find(p => p.id === lane.pieceId)!,
      d = defs[p.definitionId],
      e = F.Elevation.settings(
        d.parameters.freeform?.elevation || p.elevation,
        d.parameters.routed?.boardThicknessMm || 10
      );
    for (let i = 0; i < lane.points.length; i += 2) {
      if (++count > 20000)
        return [
          ...issues,
          {
            code: 'car-budget',
            message: 'Car envelope review reached its sampling budget. Review a smaller selection.',
          },
        ];
      const q = lane.points[i],
        a = F.rad(q.heading),
        c = Math.cos(a),
        s = Math.sin(a),
        w = size.widthMm / 2 + drift,
        l = size.lengthMm / 2,
        corners = [
          [-l, -w],
          [l, -w],
          [l, w],
          [-l, w],
        ].map(([x, y]) => [q.x + x * c - y * s, q.y + x * s + y * c]);
      if (table?.kind === 'table' && !F.Routed.Table.fits(table, corners, true) && !reported.has('table:' + p.id)) {
        reported.add('table:' + p.id);
        issues.push({
          code: 'car-table',
          pieceIds: [p.id],
          point: [q.x, q.y],
          message: 'Approximate car body envelope reaches outside the table.',
        });
      }
      const rec: CarSample = {
          route: routes.get(p.id + ':' + lane.lane),
          lane: lane.lane,
          pieceId: p.id,
          p: [q.x, q.y],
          z: q.heightMm,
          corners,
          e,
        },
        x = Math.floor(q.x / cell),
        y = Math.floor(q.y / cell);
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (const other of grid.get(x + dx + ',' + (y + dy)) || []) {
            if (++comparisons > 300000)
              return [
                ...issues,
                {
                  code: 'car-budget',
                  message: 'Car envelope review reached its sampling budget. Review a smaller selection.',
                },
              ];
            if (
              (rec.route && rec.route === other.route) ||
              (!rec.route && rec.pieceId === other.pieceId && rec.lane === other.lane)
            )
              continue;
            if (distance(rec.p, other.p) > cell) continue;
            // A joined continuation is not a neighbouring lane, including on open layouts.
            if (
              !rec.route &&
              rec.pieceId !== other.pieceId &&
              // Set on every sample before it goes in the grid.
              Math.abs(F.wrap(q.heading - other.heading!)) < 30 &&
              distance(rec.p, other.p) < size.lengthMm
            ) {
              const cross = Math.abs((other.p[0] - q.x) * s - (other.p[1] - q.y) * c);
              if (cross < 1) continue;
            }
            const gap = Math.abs(rec.z - other.z) - (rec.z >= other.z ? rec.e.thicknessMm : other.e.thicknessMm);
            if (gap >= Math.max(rec.e.clearanceMm, other.e.clearanceMm)) continue;
            const key = [rec.pieceId, other.pieceId].sort().join(':');
            if (!reported.has(key) && polyOverlap(rec.corners, other.corners)) {
              reported.add(key);
              issues.push({
                code: 'car-lanes',
                pieceIds: [...new Set([rec.pieceId, other.pieceId])],
                point: rec.p,
                message: 'Sampled car envelopes overlap. Check neighbouring lanes and crossings here.',
              });
            }
          }
      rec.heading = q.heading;
      const key = x + ',' + y;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key)!.push(rec);
    }
  }
  return issues;
}
function polyOverlap(a: Vec[], b: Vec[]) {
  for (const polygon of [a, b])
    for (let i = 0; i < polygon.length; i++) {
      const q = sub(polygon[(i + 1) % polygon.length], polygon[i]),
        n = [-q[1], q[0]],
        pa = a.map(p => p[0] * n[0] + p[1] * n[1]),
        pb = b.map(p => p[0] * n[0] + p[1] * n[1]);
      if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false;
    }
  return true;
}
/** The closest pair of ends of two placed pieces, measured between the centres of the ends.
 *  turnDeg is how far the ends are from facing each other: 0 means they line up to join. */
function closestEnds(a: SF.PlacedPiece, b: SF.PlacedPiece, defs: SF.Definitions) {
  let best: { a: SF.Point; b: SF.Point; lengthMm: number; turnDeg: number } | null = null;
  for (const pa of F.ports(a, defs))
    for (const pb of F.ports(b, defs)) {
      const lengthMm = Math.hypot(pb.position[0] - pa.position[0], pb.position[1] - pa.position[1]);
      if (!best || lengthMm < best.lengthMm - 1e-9)
        best = {
          a: [pa.position[0], pa.position[1]],
          b: [pb.position[0], pb.position[1]],
          lengthMm,
          turnDeg: F.wrap(pb.angle - pa.angle - 180),
        };
    }
  return best;
}
export {
  closestEnds,
  expanded,
  editable,
  group,
  inventoryKey,
  splitShared,
  useCatalogue,
  inventory,
  toBuy,
  markOwned,
  shoppingCSV,
  replace,
  gapSuggestions,
  chain,
  ramp,
  issues,
  sample,
  overlay,
  clearance,
};
