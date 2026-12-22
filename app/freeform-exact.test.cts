const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  F: typeof import('./core.ts') = require('./core.ts'),
  E: typeof import('./freeform-exact.ts') = require('./freeform-exact.ts'),
  D: typeof import('./dxf.ts') = require('./dxf.ts'),
  FF = F.FreeForm;
const profile = (lanes = 2, spacing = 100) =>
  F.Routed.settings({ laneCount: lanes, laneSpacingMm: spacing, constructionMode: 'table' });
const near = (a: number, b: number, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, a + ' ≠ ' + b);
/** Oval of two straights and two half circles, drawn by size and closed. */
function oval(length = 1000, radius = 500) {
  let m = FF.empty(2);
  m = E.addStraight(m, length, { p: [500, 600], headingDeg: 0 });
  m = E.addCorner(m, radius, 180, 'right');
  m = E.addStraight(m, length);
  m = E.addCorner(m, radius, 180, 'right');
  return FF.close(m);
}
test('pieces drawn by size close exactly and read back as straights and corners', () => {
  const m = oval(),
    list = E.pieces(m);
  assert.equal(m.closed, true);
  assert.deepEqual(
    list.map(p => p.kind),
    ['straight', 'corner', 'straight', 'corner']
  );
  near(list[0].lengthMm, 1000);
  near(list[1].radiusMm, 500);
  near(list[1].sweepDeg, 180);
  const d = FF.definition(m, profile());
  assert.ok(d.geometry.valid, JSON.stringify(d.geometry.issues));
  const drawn = d.geometry.lanePaths[m.referenceLane - 1];
  near(drawn.lengthMm, 2000 + Math.PI * 1000, 0.5);
});
test('a corner bends to the side asked for', () => {
  let m = E.addStraight(FF.empty(1), 500, { p: [0, 0], headingDeg: 0 });
  m = E.addCorner(m, 300, 90, 'left');
  near(m.nodes.at(-1)!.p[0], 800);
  near(m.nodes.at(-1)!.p[1], -300);
  m = E.addCorner(m, 300, 90, 'right');
  near(m.nodes.at(-1)!.p[0], 1100);
  near(m.nodes.at(-1)!.p[1], -600);
  const end = E.end(m)!;
  near(end.dir![0], 1);
});
test('lengthening one straight of a loop lengthens the parallel one to keep it closed', () => {
  const m = oval(),
    out = E.setLength(m, 0, 1200),
    list = E.pieces(out.model);
  near(list[0].lengthMm, 1200);
  near(list[2].lengthMm, 1200);
  near(list[1].radiusMm, 500);
  assert.equal(out.notes.length, 1);
  assert.match(out.notes[0], /1200 mm \(was 1000\)/);
  assert.ok(FF.definition(out.model, profile()).geometry.valid);
});
test('a corner between parallel straights cannot change alone, but can on an open drawing', () => {
  assert.throws(() => E.setRadius(oval(), 1, 600), /Nothing else can change/);
  let m = E.addStraight(FF.empty(1), 500, { p: [0, 0], headingDeg: 0 });
  m = E.addCorner(m, 300, 90, 'right');
  m = E.addStraight(m, 400);
  const out = E.setRadius(m, 1, 450),
    list = E.pieces(out.model);
  near(list[1].radiusMm, 450);
  near(list[2].lengthMm, 400);
  near(out.model.nodes.at(-1)!.p[0], 950);
  near(out.model.nodes.at(-1)!.p[1], 850);
});
test('a corner of a loop with straights two ways round changes, both straights taking it up', () => {
  // A rounded rectangle: four straights and four quarter corners.
  let m = E.addStraight(FF.empty(1), 1000, { p: [0, 0], headingDeg: 0 });
  for (const length of [600, 1000, 600]) {
    m = E.addCorner(m, 300, 90, 'right');
    m = E.addStraight(m, length);
  }
  m = FF.close(E.addCorner(m, 300, 90, 'right'));
  const out = E.setRadius(m, 1, 400),
    list = E.pieces(out.model);
  assert.equal(out.model.closed, true);
  near(list[1].radiusMm, 400);
  assert.equal(out.notes.length, 2);
  assert.ok(FF.definition(out.model, F.Routed.settings({ laneCount: 1, constructionMode: 'table' })).geometry.valid);
});

/** A DXF (Y up, millimetres) of a 4-lane oval 100 mm apart inside a border rectangle. */
function dxf() {
  const out = [
      '0',
      'SECTION',
      '2',
      'HEADER',
      '9',
      '$INSUNITS',
      '70',
      '4',
      '0',
      'ENDSEC',
      '0',
      'SECTION',
      '2',
      'ENTITIES',
    ],
    line = (a: number[], b: number[]) =>
      out.push(
        '0',
        'LINE',
        '8',
        '0',
        '10',
        String(a[0]),
        '20',
        String(a[1]),
        '30',
        '0',
        '11',
        String(b[0]),
        '21',
        String(b[1]),
        '31',
        '0'
      ),
    arc = (c: number[], r: number, a0: number, a1: number) =>
      out.push(
        '0',
        'ARC',
        '8',
        '0',
        '10',
        String(c[0]),
        '20',
        String(c[1]),
        '30',
        '0',
        '40',
        String(r),
        '50',
        String(a0),
        '51',
        String(a1)
      );
  for (let k = 0; k < 4; k++) {
    const r = 400 + k * 100;
    line([0, r], [1000, r]);
    arc([1000, 0], r, 270, 90);
    line([1000, -r], [0, -r]);
    arc([0, 0], r, 90, 270);
  }
  line([-900, -900], [1900, -900]);
  line([1900, -900], [1900, 900]);
  line([1900, 900], [-900, 900]);
  line([-900, 900], [-900, -900]);
  out.push('0', 'ENDSEC', '0', 'EOF');
  return out.join('\n');
}
test('a DXF track is found, its lanes and spacing read, and drawn exactly', () => {
  const drawing = D.parse(dxf()),
    paths = D.chain(drawing.segments);
  assert.equal(drawing.unitMm, 1);
  assert.equal(paths.length, 5);
  assert.ok(paths.every(p => p.closed));
  const track = D.track(paths)!;
  assert.equal(track.lanes.length, 4);
  near(track.spacingMm, 100, 0.05);
  const lanes = E.lanesFor(paths, track.lanes, track.lanes[0]);
  assert.equal(lanes.laneCount, 4);
  const m = E.fromPath(paths[track.lanes[0]], lanes),
    d = FF.definition(m, profile(4, 100));
  assert.ok(d.geometry.valid, JSON.stringify(d.geometry.issues));
  const lengths = d.geometry.lanePaths.map(l => l.lengthMm).sort((a, b) => a - b);
  // Each lane: two 1,000 mm straights and a full circle.
  for (const [k, l] of lengths.entries()) near(l, 2000 + 2 * Math.PI * (400 + 100 * k), 1);
  const list = E.pieces(m);
  assert.deepEqual(
    list.map(p => p.kind),
    ['straight', 'corner', 'straight', 'corner']
  );
  // The lanes generated lie on the other DXF paths.
  const radii = list.filter(p => p.kind === 'corner').map(p => Math.round(p.radiusMm));
  assert.ok(
    radii.every(r => [400, 700].includes(r)),
    String(radii)
  );
});
test('DXF polylines with bulges become arcs, and units are read', () => {
  const text = [
    '0',
    'SECTION',
    '2',
    'HEADER',
    '9',
    '$INSUNITS',
    '70',
    '5',
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'ENTITIES',
    '0',
    'LWPOLYLINE',
    '90',
    '4',
    '70',
    '1',
    '10',
    '0',
    '20',
    '0',
    '42',
    '0',
    '10',
    '100',
    '20',
    '0',
    '42',
    '1',
    '10',
    '100',
    '20',
    '50',
    '42',
    '0',
    '10',
    '0',
    '20',
    '50',
    '42',
    '1',
    '0',
    'ENDSEC',
    '0',
    'EOF',
  ].join('\r\n');
  const drawing = D.parse(text),
    paths = D.chain(drawing.segments.map(s => D.scale(s, drawing.unitMm)));
  assert.equal(drawing.unitMm, 10);
  assert.equal(paths.length, 1);
  assert.equal(paths[0].closed, true);
  near(paths[0].lengthMm, 2000 + Math.PI * 500, 0.01);
  const m = E.fromPath(paths[0], { laneCount: 1, referenceLane: 1, side: 1 });
  assert.deepEqual(
    E.pieces(m).map(p => p.kind),
    ['straight', 'corner', 'straight', 'corner']
  );
});
test('a binary or foreign file is refused with a clear message', () => {
  assert.throws(() => D.parse('hello'), /not a DXF/);
});

/** A figure eight of diagonal straights crossing at the middle and two 270° loops. */
function eight() {
  const r = 500 * Math.SQRT2,
    l = 1000 * Math.SQRT2;
  let m = E.addStraight(FF.empty(2), l, { p: [1500, 1000], headingDeg: 45 });
  m = E.addCorner(m, r, 270, 'left');
  m = E.addStraight(m, l);
  m = E.addCorner(m, r, 270, 'right');
  return FF.close(m);
}
test('raising a section over a crossing builds ramps no steeper than asked and clears the bridge', () => {
  const m = eight(),
    p = profile(2, 100);
  assert.equal(m.closed, true);
  const before = FF.definition(m, p);
  assert.ok(before.geometry.issues.some(i => i.code === 'crossing'));
  const list = E.pieces(m),
    second = list[2],
    startId = m.nodes[second.first].id,
    endId = m.nodes[(second.first + second.count) % m.nodes.length].id,
    out = E.lift(m, startId, endId, 140, 6);
  assert.ok(out.steepestPct <= 6.3, String(out.steepestPct));
  near(out.rampsMm[0], (1.5 * 140) / 0.06, 1);
  const d = FF.definition(out.model, p);
  assert.ok(d.geometry.valid, JSON.stringify(d.geometry.issues));
  assert.ok(d.geometry.warnings.some(w => w.code === 'overpass'));
  assert.equal(out.model.nodes.find(n => n.id === startId)!.heightMm, 140);
  // The exact pieces are still exact after the ramps added points.
  assert.deepEqual(
    E.pieces(out.model).map(x => x.kind),
    ['straight', 'corner', 'straight', 'corner']
  );
});
test('a ramp that cannot fit says how much track it needs', () => {
  const m = eight(),
    list = E.pieces(m),
    s = list[2];
  assert.throws(
    () => E.lift(m, m.nodes[s.first].id, m.nodes[(s.first + s.count) % m.nodes.length].id, 400, 2),
    /ramps need/
  );
});
