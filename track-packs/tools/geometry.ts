// Geometry authoring utilities, not an application/editor.
// Coordinates are mm; +x right, +y down. Curves turn clockwise for positive angles.
import * as S from './shaped.ts';
import * as D from './details.ts';
// validate() checks the dimensions each template uses (lengthMm on straights, innerRadiusMm and angleDeg on
// curves, laneOffsetsMm once resolved, the switch on lane changers), so they are asserted (!) where read.
const n = (v: number) => Number(v.toFixed(6));
const pt = (r: number, t: number): SF.Point => [n(r * Math.sin(t)), n(-r * Math.cos(t))];
const attrs = (s: unknown) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
function positive(v: number | undefined, name: string) {
  if (!Number.isFinite(v) || v! <= 0) throw Error(`${name} must be a positive finite number`);
}
/** The parameters with explicit lane offsets (from laneCount and laneSpacingMm). */
function resolve(input: SF.PieceParameters): SF.PieceParameters {
  const p = structuredClone(input);
  if (typeof p.type !== 'string') throw Error('A dimension template type is required');
  if (p.type === 'scenery') return p;
  if (p.type === 'track') {
    p.roads = p.roads!.map(road => {
      const { type: _t, lengthMm: _l, ...resolved } = resolve({ ...road, type: 'straight', lengthMm: 1 });
      return resolved as unknown as S.ShapedRoadInput;
    });
    return p;
  }
  if (p.laneOffsetsMm !== undefined) {
    if (p.laneCount !== undefined && p.laneCount !== p.laneOffsetsMm.length)
      throw Error('laneCount disagrees with explicit offsets');
    if (p.laneSpacingMm !== undefined) throw Error('Use either explicit lane offsets or uniform lane spacing');
  }
  if (!p.type.endsWith('border') && p.laneOffsetsMm === undefined) {
    if (!Number.isInteger(p.laneCount) || p.laneCount! < 1 || p.laneCount! > 16)
      throw Error('laneCount must be an integer from 1 to 16');
    if (p.laneCount! > 1) positive(p.laneSpacingMm, 'laneSpacingMm');
    const span = (p.laneCount! - 1) * (p.laneSpacingMm || 0),
      margin = p.edgeMarginMm ?? (p.widthMm - span) / 2;
    p.laneOffsetsMm = Array.from({ length: p.laneCount! }, (_, i) => margin + i * (p.laneSpacingMm || 0));
    delete p.laneSpacingMm;
  }
  return p;
}
function validate(p: SF.PieceParameters): SF.PieceParameters {
  if (p.type === 'scenery') {
    positive(p.widthMm, 'widthMm');
    positive(p.lengthMm, 'lengthMm');
    return p;
  }
  if (p.type === 'track') {
    // Roads arrive resolved (resolve()): every one has its slot offsets.
    const roads = p.roads as unknown as (S.ShapedRoad & Record<string, unknown>)[];
    if (!Array.isArray(roads) || !roads.length || roads.length > 4) throw Error('A track piece needs 1 to 4 roads');
    for (const road of roads) {
      for (const k of ['x', 'y', 'angleDeg'])
        if (!Number.isFinite(road[k] as number)) throw Error('Invalid road start');
      positive(road.widthMm, 'road width');
      if (!Array.isArray(road.parts) || !road.parts.length || road.parts.length > 12)
        throw Error('A road needs 1 to 12 parts');
      for (const q of road.parts) {
        if (!Array.isArray(q) || ![1, 2].includes(q.length)) throw Error('Invalid road part');
        positive(q[0], 'part length or radius');
        if (q.length === 2 && (!Number.isFinite(q[1]) || !q[1] || Math.abs(q[1]) > 360))
          throw Error('Bend angles must be between -360 and 360 degrees');
        if (q.length === 2 && q[0] <= road.widthMm / 2) throw Error('A bend must be wider than half its road');
      }
      lanes(road.laneOffsetsMm, road.widthMm, road.laneRoutes, road.slotless === true);
      for (const c of road.changes || [])
        if (
          !Array.isArray(c) ||
          (c.length !== 4 && !(c.length === 5 && c[4] >= 0.05 && c[4] <= 0.5)) ||
          ![c[0], c[1]].every(i => Number.isInteger(i) && i >= 0 && i < road.laneOffsetsMm.length) ||
          c[0] === c[1] ||
          !(c[2] >= 0 && c[3] <= 1 && c[3] - c[2] > 0.01)
        )
          throw Error('Invalid lane change on a road');
    }
    for (const spur of p.spurs || [])
      if (
        !Number.isInteger(spur.road) ||
        !roads[spur.road] ||
        !Number.isInteger(spur.lane) ||
        !(spur.lane >= 0 && spur.lane < roads[spur.road].laneOffsetsMm.length) ||
        !(spur.at >= 0 && spur.at <= 1) ||
        !Array.isArray(spur.end) ||
        spur.end.length !== 3 ||
        !spur.end.every(Number.isFinite) ||
        !(spur.widthMm > 0)
      )
        throw Error('Invalid branch');
    if ((roads.length > 1 || p.spurs?.length) && !p.outline) throw Error('Give the outline of a piece with branches');
    if (
      p.outline !== undefined &&
      (!Array.isArray(p.outline) ||
        p.outline.length < 3 ||
        p.outline.length > 128 ||
        !p.outline.every((q: number[]) => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite)))
    )
      throw Error('Invalid outline');
    return p;
  }
  if (!['straight', 'curve', 'straight-border', 'curve-border'].includes(p.type))
    throw Error('Unsupported dimension template');
  positive(p.widthMm, 'widthMm');
  if (p.type.startsWith('straight')) positive(p.lengthMm, 'lengthMm');
  if (p.type.startsWith('curve')) {
    positive(p.innerRadiusMm, 'innerRadiusMm');
    positive(p.angleDeg, 'angleDeg');
    if (p.angleDeg! > 180) throw Error('Use multiple segments for angles above 180 degrees');
  }
  if (!p.type.endsWith('border')) lanes(p.laneOffsetsMm, p.widthMm, p.laneRoutes, p.slotless);
  else if (p.taper !== undefined && (p.type !== 'straight-border' || !['in', 'out'].includes(p.taper)))
    throw Error('Only straight borders taper, in or out');
  if (p.narrowMm !== undefined && (!p.taper || !(p.narrowMm >= 0 && p.narrowMm < p.widthMm)))
    throw Error('A tapered border narrows to less than its width');
  if ((p.endFamily !== undefined || p.endWidthMm !== undefined) && (p.type !== 'straight' || !(p.endWidthMm! > 0)))
    throw Error('Only straights change track system at their far end');
  if (p.type.endsWith('border') && !(['inner', 'outer'] as (string | undefined)[]).includes(p.side))
    throw Error('Border side must be inner or outer');
  if (p.laneChange !== undefined) {
    if (p.type !== 'straight' || !['left', 'right', 'both'].includes(p.laneChange) || p.laneOffsetsMm!.length !== 2)
      throw Error('Lane changers need a straight surface and exactly two lanes');
    if (
      !Number.isFinite(p.switchStartMm) ||
      !Number.isFinite(p.switchEndMm) ||
      p.switchStartMm! < 0 ||
      p.switchEndMm! > p.lengthMm! ||
      p.switchEndMm! - p.switchStartMm! < 0.01
    )
      throw Error('Switch start must be before switch end, both within the piece length');
    if (
      p.switchEaseMm !== undefined &&
      !(p.switchEaseMm > 0 && p.switchEaseMm <= (p.switchEndMm! - p.switchStartMm!) / 2)
    )
      throw Error('The bends of a lane change must fit between its start and end');
  }
  return p;
}
/** Checks slot offsets, and slots that move along the piece (laneRoutes: per lane, [fraction, offset] knots). */
function lanes(offsets: number[] | undefined, width: number, routes?: number[][][], slotless = false) {
  if (!Array.isArray(offsets) || !offsets.length) throw Error('Provide explicit lane offsets from the inner/top edge');
  let prev = 0;
  for (const y of offsets) {
    positive(y, 'lane offset');
    if (y <= prev || y >= width) throw Error('Lane offsets must be ordered, distinct and inside the surface');
    prev = y;
  }
  if (slotless && offsets.length !== 1) throw Error('A slotless road has one driving line');
  if (routes === undefined) return;
  if (!Array.isArray(routes) || routes.length !== offsets.length) throw Error('Give a route for every lane');
  routes.forEach((knots, i) => {
    if (!Array.isArray(knots) || knots.length < 2 || knots.length > 16) throw Error('A lane route needs 2 to 16 knots');
    knots.forEach((k, j) => {
      if (!Array.isArray(k) || k.length !== 2 || !k.every(Number.isFinite) || k[1] <= 0 || k[1] >= width)
        throw Error('Lane route knots must lie on the road');
      if (j ? k[0] <= knots[j - 1][0] : k[0] !== 0) throw Error('Lane route knots run from 0 to 1 in order');
    });
    if (knots.at(-1)![0] !== 1) throw Error('Lane route knots run from 0 to 1 in order');
    if (Math.abs(knots[0][1] - offsets[i]) > 1e-6) throw Error('A lane route starts at its lane offset');
  });
}
function switchingPaths(p: SF.PieceParameters): SF.AlternateLanePath[] {
  if (!p.laneChange) return [];
  const pairs: [number, number][] =
    p.laneChange === 'both'
      ? [
          [0, 1],
          [1, 0],
        ]
      : p.laneChange === 'left'
        ? [[1, 0]]
        : [[0, 1]];
  return pairs.map(([fromLaneIndex, toLaneIndex]) => {
    const y0 = p.laneOffsetsMm![fromLaneIndex],
      y1 = p.laneOffsetsMm![toLaneIndex],
      x0 = p.switchStartMm!,
      x1 = p.switchEndMm!,
      // A slot crosses in one long S, or along a straight diagonal with a short bend at each end.
      bend = p.switchEaseMm ?? (x1 - x0) / 2,
      m0 = x0 + bend,
      m1 = x1 - bend;
    const from: SF.Point = [x0, y0],
      control1: SF.Point = [m0, y0],
      control2: SF.Point = [m1, y1],
      to: SF.Point = [x1, y1];
    // Adaptive Simpson integration of the cubic derivative gives the route
    // length without substituting the straight-line distance between slots.
    const speed = (t: number) =>
      Math.hypot(3 * (1 - t) ** 2 * bend + 6 * (1 - t) * t * (m1 - m0) + 3 * t * t * bend, 6 * (1 - t) * t * (y1 - y0));
    const integrate = (
      a: number,
      b: number,
      fa: number,
      fm: number,
      fb: number,
      whole: number,
      epsilon: number,
      depth: number
    ): number => {
      const m = (a + b) / 2,
        l = speed((a + m) / 2),
        r = speed((m + b) / 2),
        left = ((m - a) * (fa + 4 * l + fm)) / 6,
        right = ((b - m) * (fm + 4 * r + fb)) / 6,
        delta = left + right - whole;
      return depth === 0 || Math.abs(delta) < 15 * epsilon
        ? left + right + delta / 15
        : integrate(a, m, fa, l, fm, left, epsilon / 2, depth - 1) +
            integrate(m, b, fm, r, fb, right, epsilon / 2, depth - 1);
    };
    const fa = speed(0),
      fm = speed(0.5),
      fb = speed(1),
      switchLength = integrate(0, 1, fa, fm, fb, (fa + 4 * fm + fb) / 6, 1e-6, 14);
    const switchSvgPath = `M ${from} C ${control1} ${control2} ${to}`;
    return {
      id: `change-${fromLaneIndex + 1}-to-${toLaneIndex + 1}`,
      fromLaneIndex,
      toLaneIndex,
      start: [0, y0],
      end: [p.lengthMm!, y1],
      switchSvgPath,
      d: `M 0 ${y0} L ${from} C ${control1} ${control2} ${to} L ${p.lengthMm!} ${y1}`,
      lengthMm: x0 + switchLength + p.lengthMm! - x1,
      segments: (
        [
          { type: 'line', from: [0, y0], to: from, lengthMm: x0 },
          { type: 'cubic', from, control1, control2, to, lengthMm: switchLength },
          { type: 'line', from: to, to: [p.lengthMm!, y1], lengthMm: p.lengthMm! - x1 },
        ] satisfies SF.SwitchSegment[]
      ).filter(s => s.lengthMm > 0),
    };
  });
}
function derive(input: SF.PieceParameters): SF.PieceGeometry {
  const g = shape(input);
  // A housing beside the road (a power base, a Control Unit) widens the drawing, not the road.
  if (input.box) {
    const [x, y, w, h] = input.box,
      [bx, by, bw, bh] = g.boundsMm,
      x0 = Math.min(bx, x),
      y0 = Math.min(by, y);
    g.boundsMm = [x0, y0, Math.max(bx + bw, x + w) - x0, Math.max(by + bh, y + h) - y0];
  }
  return g;
}
function shape(input: SF.PieceParameters): SF.PieceGeometry {
  const p = validate(resolve(input));
  if (p.type === 'scenery') return S.scenery(p);
  if (p.type === 'track') return S.track(p);
  if (p.laneRoutes) return S.movingLanes(p, derive({ ...p, laneRoutes: undefined }));
  if (p.endFamily !== undefined || p.endWidthMm !== undefined) {
    // An adapter: its far end belongs to another track system, of its own width.
    const g = derive({ ...p, endFamily: undefined, endWidthMm: undefined });
    const b = g.connectors[1];
    b.widthMm = p.endWidthMm;
    if (p.endFamily) b.family = p.endFamily;
    return g;
  }
  if (p.taper) {
    const outline = S.taperOutline(p);
    return {
      outlineSvgPath: 'M ' + outline.map(q => q.join(' ')).join(' L ') + ' Z',
      boundsMm: [0, 0, p.lengthMm!, p.widthMm],
      sampledOutline: outline,
      lanePaths: [],
      connectors: [],
      centrelineLengthMm: 0,
    };
  }
  const isCurve = p.type.startsWith('curve'),
    isBorder = p.type.endsWith('border');
  let outline: string,
    paths: SF.LanePath[] = [],
    bounds: number[],
    connectors: SF.Connector[] = [];
  const w = p.widthMm;
  if (!isCurve) {
    outline = `M 0 0 H ${p.lengthMm!} V ${w} H 0 Z`;
    bounds = [0, 0, p.lengthMm!, w];
    if (!isBorder) {
      paths = p.laneOffsetsMm!.map((y, i) => ({
        id: `lane-${i + 1}`,
        start: [0, y],
        end: [p.lengthMm!, y],
        segments: [{ type: 'line', from: [0, y], to: [p.lengthMm!, y] }],
        lengthMm: p.lengthMm!,
        d: `M 0 ${y} H ${p.lengthMm!}`,
      }));
      connectors = [
        { id: 'a', position: [0, w / 2], outwardAngleDeg: 180 },
        { id: 'b', position: [p.lengthMm, w / 2], outwardAngleDeg: 0 },
      ] as SF.Connector[];
    }
  } else {
    const r = p.innerRadiusMm!,
      ro = r + w,
      a = (p.angleDeg! * Math.PI) / 180;
    const [ox, oy] = pt(ro, a),
      [ix, iy] = pt(r, a);
    outline = `M 0 ${-ro} A ${ro} ${ro} 0 0 1 ${ox} ${oy} L ${ix} ${iy} A ${r} ${r} 0 0 0 0 ${-r} Z`;
    const xs = [0, ox, ix];
    if (p.angleDeg! >= 90) xs.push(ro);
    const ys = [-ro, -r, oy, iy];
    bounds = [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
    if (!isBorder) {
      paths = p.laneOffsetsMm!.map((y, i) => {
        const lr = r + y;
        return {
          id: `lane-${i + 1}`,
          start: pt(lr, 0),
          end: pt(lr, a),
          segments: [{ type: 'arc', center: [0, 0], radiusMm: lr, startAngleDeg: -90, sweepDeg: p.angleDeg! }],
          lengthMm: lr * a,
          d: `M 0 ${-lr} A ${lr} ${lr} 0 0 1 ${pt(lr, a)}`,
        };
      });
      connectors = [
        { id: 'a', position: pt(r + w / 2, 0), outwardAngleDeg: 180 },
        { id: 'b', position: pt(r + w / 2, a), outwardAngleDeg: p.angleDeg! },
      ] as SF.Connector[];
    }
  }
  for (const c of connectors) c.lanes = paths.map(l => ({ pathId: l.id, position: c.id === 'a' ? l.start : l.end }));
  return {
    outlineSvgPath: outline,
    boundsMm: bounds,
    lanePaths: paths,
    connectors,
    centrelineLengthMm: isBorder
      ? 0
      : isCurve
        ? ((p.innerRadiusMm! + w / 2) * p.angleDeg! * Math.PI) / 180
        : p.lengthMm!,
    ...(p.laneChange ? { alternateLanePaths: switchingPaths(p), previewRouting: 'straight-through-only' } : {}),
  };
}
const defs =
  '<defs><pattern id="grain" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#242425"/><circle cx="1" cy="2" r=".5" fill="#363638"/><circle cx="5" cy="6" r=".45" fill="#171719"/></pattern></defs>';
const path = (d: string, fill = 'none', stroke = 'none', width = 1, extra = '') =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" ${extra}/>`;
const rail = (d: string) =>
  path(d, 'none', '#858b90', 10) + path(d, 'none', '#d9dbdc', 7) + path(d, 'none', '#0b0c0e', 2.8);
/** The piece's geometry and its SVG drawing (body). */
/** How a pack draws its pieces: road and border fill, red and white kerbs on borders, dashes between slots. */
export interface RenderStyle {
  road?: string;
  border?: string;
  kerb?: boolean;
  dashes?: boolean;
}
function render(input: SF.PieceParameters, style: RenderStyle = {}): SF.PieceGeometry & { body: string } {
  const p = resolve(input),
    g = derive(p),
    border = p.type.endsWith('border'),
    slotless = p.slotless || p.roads?.some(r => r.slotless);
  if (p.type === 'scenery') return { ...g, body: D.details(p, false, g) };
  let body = path(g.outlineSvgPath, (border ? style.border : style.road) || 'url(#grain)', '#676a6e');
  if (!border) {
    for (const lane of g.lanePaths)
      body += slotless ? path(lane.d, 'none', '#e8e6e1', 3, 'stroke-dasharray="30 22"') : rail(lane.d);
    for (const b of g.branches || []) body += rail(b.d);
    // Dashed lines between slots, on plain straights and curves.
    const plain = ['straight', 'curve'].includes(p.type) && !p.laneRoutes && !slotless && style.dashes !== false;
    for (let i = 0; plain && i < p.laneOffsetsMm!.length - 1; i++) {
      const y = (p.laneOffsetsMm![i] + p.laneOffsetsMm![i + 1]) / 2;
      const d =
        p.type === 'straight'
          ? `M 0 ${y} H ${p.lengthMm!}`
          : `M 0 ${-(p.innerRadiusMm! + y)} A ${p.innerRadiusMm! + y} ${p.innerRadiusMm! + y} 0 0 1 ${pt(p.innerRadiusMm! + y, (p.angleDeg! * Math.PI) / 180)}`;
      body += path(d, 'none', '#e8e6e1', 2.5, 'stroke-dasharray="26 20"');
    }
    if (g.centreDashSvgPath && !slotless && style.dashes !== false)
      body += path(g.centreDashSvgPath, 'none', '#e8e6e1', 2.5);
  } else if (style.kerb !== false) {
    const k = Math.min(23, p.widthMm);
    if (p.type === 'straight-border') {
      const y = p.side === 'outer' ? 0 : p.widthMm - k;
      for (let x = 0, i = 0; x < p.lengthMm!; x += 28, i++)
        body += `<rect x="${x}" y="${y}" width="${Math.min(28, p.lengthMm! - x)}" height="${k}" fill="${i % 2 ? '#eeeae4' : '#d52b32'}"/>`;
    } else {
      const kr = p.side === 'outer' ? p.innerRadiusMm! : p.innerRadiusMm! + p.widthMm - k;
      const angle = (p.angleDeg! * Math.PI) / 180,
        N = Math.max(2, Math.ceil(((kr + k / 2) * angle) / 28));
      for (let i = 0; i < N; i++) {
        const a = (i * angle) / N,
          b = ((i + 1) * angle) / N;
        body += path(
          `M ${pt(kr + k, a)} A ${kr + k} ${kr + k} 0 0 1 ${pt(kr + k, b)} L ${pt(kr, b)} A ${kr} ${kr} 0 0 0 ${pt(kr, a)} Z`,
          i % 2 ? '#eeeae4' : '#d52b32'
        );
      }
    }
  }
  for (const route of g.alternateLanePaths || []) body += rail(route.switchSvgPath);
  return { ...g, body: body + D.details(p, false, g) };
}
function svg(body: string, bounds: number[], title: string, description = '', extraDefs = ''): string {
  const [x, y, w, h] = bounds;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x - 6} ${y - 6} ${w + 12} ${h + 12}" role="img"><title>${attrs(title)}</title><desc>${attrs(description)}</desc>${defs}${extraDefs}${body}</svg>`;
}
export { validate, resolve, derive, render, svg, path, rail, pt, defs, attrs };
// Run as a command (node geometry.ts definition.json output-directory); never in the page, where the
// bundler sets import.meta.main to false. getBuiltinModule keeps this module synchronous for require().
if (import.meta.main) {
  const fs = process.getBuiltinModule('node:fs'),
    path = process.getBuiltinModule('node:path');
  const [input, output] = process.argv.slice(2);
  if (!input || !output) throw Error('Usage: node geometry.ts definition.json output-directory');
  const p = JSON.parse(fs.readFileSync(input, 'utf8'));
  const g = render(p);
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(
    path.join(output, 'piece.svg'),
    svg(
      g.body,
      g.boundsMm,
      p.name || 'Custom track piece',
      'Generated from user-supplied dimensions; physical accuracy depends on those inputs.'
    )
  );
  const { body, ...data } = g;
  fs.writeFileSync(path.join(output, 'geometry.json'), JSON.stringify({ definition: p, geometry: data }, null, 2));
  console.log('Generated piece.svg and geometry.json');
}
