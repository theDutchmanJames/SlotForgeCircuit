const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  F: typeof import('./core.ts') = require('./core.ts'),
  T: typeof import('./track-3d.ts') = require('./track-3d.ts');

const w = globalThis as unknown as { window: { TRACK_PACKS?: { id: string; pieces: SF.PieceDefinition[] }[] } };
w.window = {};
require('./catalogue.js');
const road = { widthMm: 198, laneCount: 2, laneSpacingMm: 99 },
  define = (id: string, parameters: SF.PieceParameters) =>
    F.validateDefinition({ id, name: id, family: 'x', parameters }),
  straight = define('s', { type: 'straight', lengthMm: 345, ...road }),
  curve = define('c', { type: 'curve', innerRadiusMm: 198, angleDeg: 60, ...road }),
  defs: SF.Definitions = { s: straight, c: curve },
  raised = (startMm: number, endMm: number) =>
    ({ version: 1, startMm, endMm, thicknessMm: 6, clearanceMm: 50 }) as const,
  corners = (m: ReturnType<typeof T.build>, id: string) =>
    m.runs
      .filter(r => r.id === id)
      .flatMap(r => Array.from({ length: r.to - r.from }, (_, i) => m.data.subarray((r.from + i) * T.STRIDE)))
      .map(d => [d[0], d[1], d[2]]);

test('A raised piece is drawn at its heights, with legs down to the table', () => {
  const flat = { ...F.pose(straight), id: 'low' },
    high = { ...F.pose(straight), id: 'high', x: 0, y: 400, elevation: raised(0, 90) },
    m = T.build([flat, high], defs),
    top = (id: string, x: number) =>
      Math.max(
        ...corners(m, id)
          .filter(p => Math.abs(p[0] - x) < 0.01)
          .map(p => p[2])
      );
  assert.equal(top('high', 0), 0);
  assert.equal(top('high', 345), 90);
  assert.equal(top('low', 345), 0);
  // The legs belong to no piece, so a click on one selects nothing.
  assert.ok(corners(m, '').some(p => p[2] > 20 && p[1] > 400));
  assert.ok(!corners(m, '').some(p => p[2] > 0 && p[1] < 390));
});
test('No leg stands on the track that runs underneath', () => {
  const under = { ...F.pose(straight), id: 'under' },
    // Both pieces cover the same place, one 90 mm above the other.
    over = { ...F.pose(straight), id: 'over', elevation: raised(90, 90) },
    legs = (items: SF.PlacedPiece[]) => corners(T.build(items, defs), '').filter(p => p[2] > 1).length;
  assert.ok(legs([over]) > 0);
  assert.equal(legs([under, over]), 0);
});
test('Clicking picks the nearest piece, and the table picks nothing', () => {
  const items = [
      { ...F.pose(straight), id: 'under' },
      { ...F.pose(straight), id: 'over', elevation: raised(90, 90) },
    ],
    m = T.build(items, defs),
    camera = T.fitted(m.focus, { turnDeg: 0, tiltDeg: 90 }, 1.5);
  assert.equal(T.pick(m, camera, 0, 0, 1.5), 'over');
  assert.equal(T.pick(m, camera, 0, 0.95, 1.5), null);
  // Looking straight down, right on screen is right on the plan and up is away from you.
  const f = T.frame(camera);
  assert.ok(f.right[0] > 0.999 && f.up[1] < -0.999);
});
test('Fit shows the whole track from any side', () => {
  const m = T.build([{ ...F.pose(straight), id: 'a', elevation: raised(0, 200) }], defs);
  for (const turnDeg of [0, 70, 200])
    for (const tiltDeg of [5, 45, 90]) {
      const c = T.fitted(m.focus, { turnDeg, tiltDeg }, 1.4),
        k = T.matrix(c, 1.4, 3000);
      for (const p of corners(m, 'a')) {
        const at = (r: number) => k[r] * p[0] + k[4 + r] * p[1] + k[8 + r] * p[2] + k[12 + r],
          depth = at(3);
        assert.ok(Math.abs(at(0) / depth) <= 1 && Math.abs(at(1) / depth) <= 1 && Math.abs(at(2) / depth) <= 1);
      }
    }
});
test('Every piece of every pack becomes 3D, and stays inside its own outline', () => {
  for (const pack of w.window.TRACK_PACKS!)
    for (const raw of pack.pieces) {
      const d = { ...raw, geometry: F.G.derive(raw.parameters) },
        m = T.build([{ ...F.pose(d), id: 'p' }], { [d.id]: d }),
        points = corners(m, 'p'),
        [x, y, width, height] = F.bounds([{ ...F.pose(d), id: 'p' }], { [d.id]: d });
      assert.ok(points.length > 0, raw.id + ' has no 3D shape');
      assert.ok(
        m.data.every(v => Number.isFinite(v)),
        raw.id
      );
      for (const p of points)
        assert.ok(p[0] > x - 8 && p[0] < x + width + 8 && p[1] > y - 8 && p[1] < y + height + 8, raw.id + ' ' + p);
    }
});
test('The surface of a piece covers exactly its outline', () => {
  const area = (ps: number[][]) =>
    Math.abs(ps.reduce((s, a, i) => s + a[0] * ps[(i + 1) % ps.length][1] - ps[(i + 1) % ps.length][0] * a[1], 0) / 2);
  for (const id of [
    'carrera-go:61618',
    'scalextric:C8210',
    'scx:E10403X200-left',
    'scalextric:C7014-entry',
    'scalextric:C7015-exit',
  ]) {
    const raw = w.window.TRACK_PACKS!.flatMap(p => p.pieces).find(p => p.id === id)!,
      line = F.outline({ ...raw, geometry: F.G.derive(raw.parameters) }),
      covered = T.triangulate(line).reduce((s, t) => s + area(t.map(i => line[i])), 0);
    assert.ok(Math.abs(covered - area(line)) < area(line) * 0.001, id + ': ' + covered + ' of ' + area(line));
  }
});
test('Cars stand on their slot and follow the slope', () => {
  const m = T.build([{ ...F.pose(straight), id: 'a', elevation: raised(0, 90) }], defs),
    car = { pieceId: 'a', x: 172.5, y: 49.5, heading: 0, lengthMm: 140, widthMm: 60, colour: '#ff0000' },
    low = (c: typeof car) => {
      const data = T.carsMesh([c], m.lanes),
        zs = (ahead: boolean) =>
          Array.from({ length: data.length / T.STRIDE }, (_, i) => data.subarray(i * T.STRIDE))
            .filter(d => d[0] > c.x === ahead)
            .map(d => d[2]);
      return [Math.min(...zs(false)), Math.min(...zs(true))];
    },
    [rear, front] = low(car);
  assert.ok(front > rear + 30, `front ${front}, rear ${rear}`);
  // Driving the other way the car still leans with the road.
  const [left, right] = low({ ...car, heading: 180 });
  assert.ok(right > left + 30);
});
test('A FreeForm figure eight rises over its own crossing', () => {
  const profile = F.Routed.settings({ ...F.Routed.defaults, laneCount: 2 }),
    d = F.validateDefinition(F.FreeForm.definition(F.FreeForm.figureEight(profile), profile, 'freeform:test')),
    m = T.build([{ ...F.pose(d), id: 'eight' }], { [d.id]: d }),
    points = corners(m, 'eight'),
    [x, y, width, height] = F.bounds([{ ...F.pose(d), id: 'eight' }], { [d.id]: d });
  assert.ok(Math.abs(Math.max(...points.map(p => p[2])) - 130) < 1, 'the top of the bridge');
  // The road closes: its surface reaches every side of the plan.
  for (const [k, low, size] of [
    [0, x, width],
    [1, y, height],
  ]) {
    const v = points.map(p => p[k]);
    assert.ok(Math.abs(Math.min(...v) - low) < 60 && Math.abs(Math.max(...v) - low - size) < 60);
  }
});
