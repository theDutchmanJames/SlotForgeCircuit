const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  F: typeof import('./core.ts') = require('./core.ts'),
  I: typeof import('./integration.ts') = require('./integration.ts'),
  X: typeof import('./track-exports.ts') = require('./track-exports.ts'),
  P: typeof import('./pack-tools.ts') = require('./pack-tools.ts'),
  DL: typeof import('./design-library.ts') = require('./design-library.ts');
// Two-lane track 3 inches wide, as AFX: the curves nest in steps of one track width.
const make = (id: string, parameters: object) =>
  F.validateDefinition({
    id,
    name: id,
    pack: 'Test',
    family: 'test',
    mirror: true,
    parameters: { widthMm: 76.2, laneCount: 2, laneSpacingMm: 34.925, ...parameters },
  } as never);
const defs: SF.Definitions = Object.fromEntries(
  [
    make('custom:s', { type: 'straight', lengthMm: 381 }),
    make('custom:short', { type: 'straight', lengthMm: 359 }),
    make('custom:in', { type: 'curve', innerRadiusMm: 152.4, angleDeg: 90 }),
    make('custom:out', { type: 'curve', innerRadiusMm: 228.6, angleDeg: 90 }),
  ].map(d => [d.id, d])
);
/** An oval that ends 22 mm from where it started: one straight is shorter than the one across from it. */
function oval(curve: string, prefix: string, y = 0, last = 'custom:short') {
  const list = ['custom:s', curve, curve, last, curve, curve],
    items: SF.PlacedPiece[] = [];
  for (const [i, id] of list.entries()) {
    let p = { ...F.pose(defs[id]), id: prefix + i, x: 0, y };
    if (i) p = { ...F.join(p, defs[id], 0, F.ports(items[i - 1], defs)[1]), id: prefix + i };
    items.push(p);
  }
  return items;
}
const layout = (pieces: SF.PlacedPiece[]) => ({
  format: 'slotforge.layout',
  version: 1,
  title: 'Slack',
  units: 'mm',
  pieces,
  definitions: Object.values(defs), // prettier-ignore
});
const near = (a: number, b: number, by = 0.01) => assert.ok(Math.abs(a - b) <= by, `${a} for ${b}`);
const lap = (r: number) => 381 + 359 + 2 * Math.PI * r;
const offsets = [76.2 / 2 - 34.925 / 2, 76.2 / 2 + 34.925 / 2];

test('A loop that nearly meets is offered as a joint, and closing it by hand gives lap lengths', () => {
  const items = oval('custom:in', 'a'),
    open = I.laps(items, defs);
  assert.equal(open.closed, false);
  const [joint, ...more] = F.nearJoints(items, defs);
  assert.equal(more.length, 0);
  near(joint.gapMm, 22);
  near(joint.turnDeg, 0);
  const closed = F.withJoints(items, [joint]),
    net = I.laps(closed, defs);
  assert.equal(net.closed, true);
  assert.equal(net.loops, 1);
  // Each lane is the sum of its own pieces: no lane is swapped at the joint.
  net.routes.map(r => r.lengthMm).sort((a, b) => a - b).forEach((v, i) => near(v, lap(152.4 + offsets[i]))); // prettier-ignore
  near(F.slackJoints(closed, defs)[0].gapMm, 22);
  // The original is unchanged, and opening the joint again gives it back.
  assert.equal(
    items.some(p => p.joins),
    false
  );
  assert.deepEqual(F.withJoints(closed, []), items);
});
test('Four lanes from two loops side by side: all four laps, the longer loop first', () => {
  const items = [...oval('custom:in', 'a'), ...oval('custom:out', 'b', -76.2)],
    joints = F.nearJoints(items, defs);
  assert.equal(joints.length, 2);
  // Ends of one loop are never matched with those of the loop beside it.
  for (const j of joints) assert.equal(j.a.pieceId[0], j.b.pieceId[0]);
  const net = I.laps(F.withJoints(items, joints), defs);
  assert.equal(net.closed, true);
  assert.equal(net.loops, 2);
  assert.equal(net.routes.length, 4);
  assert.equal(new Set(net.routes.map(r => r.id)).size, 4);
  const expected = [228.6, 152.4].flatMap(r => offsets.map(o => lap(r + o)));
  for (const [k, half] of [net.routes.slice(0, 2), net.routes.slice(2)].entries())
    half.map(r => r.lengthMm).sort((a, b) => a - b).forEach((v, i) => near(v, expected[k * 2 + i])); // prettier-ignore
  // Loops that meet exactly need no help at all.
  const exact = I.laps([...oval('custom:in', 'a', 0, 'custom:s'), ...oval('custom:out', 'b', -76.2, 'custom:s')], defs);
  assert.equal(exact.loops, 2);
  assert.equal(exact.routes.length, 4);
});
test('Ends too far apart, turned too much or at another height are not joints', () => {
  const items = oval('custom:in', 'a'),
    shift = (x: number, angle = 0) => items.map((p, i) => (i ? p : { ...p, x: p.x - x, angle: p.angle + angle }));
  assert.equal(F.nearJoints(shift(80), defs).filter(j => j.gapMm > 60).length, 0);
  assert.ok(F.nearJoints(shift(0, 13), defs).every(j => j.turnDeg <= 12));
  const raised = items.map((p, i) =>
    i ? p : { ...p, elevation: { version: 1 as const, startMm: 40, endMm: 40, thicknessMm: 10, clearanceMm: 50 } }
  );
  assert.equal(F.nearJoints(raised, defs).length, 0);
});
test('A joint closed by hand lets go when the piece is moved away, and gives way to a real joint', () => {
  const items = oval('custom:in', 'a'),
    closed = F.withJoints(items, F.nearJoints(items, defs)),
    away = closed.map((p, i) => (i ? p : { ...p, x: p.x + 500 }));
  assert.equal(F.slackJoints(away, defs).length, 0);
  assert.equal(I.laps(away, defs).closed, false);
  const free = F.connections(items, defs).open[0],
    extra = { ...F.join(F.pose(defs['custom:s']), defs['custom:s'], 0, free), id: 'extra' };
  assert.equal(F.slackJoints([...closed, extra], defs).length, 0);
});
test('Joints survive saving; the pieces and Timing data in the file stay exactly as without them', () => {
  const items = oval('custom:in', 'a'),
    closed = F.withJoints(items, F.nearJoints(items, defs)),
    plain = I.prepare(layout(items)),
    file = I.prepare({ ...layout(closed), design: plain.design });
  assert.deepEqual(file.pieces, plain.pieces);
  assert.equal(file.design.revision, plain.design.revision);
  assert.deepEqual(file.track, plain.track);
  assert.deepEqual(file.compatibility, plain.compatibility);
  assert.deepEqual(file.preparedGeometry, plain.preparedGeometry);
  assert.equal(file.track.lanes.length, 0);
  assert.equal(X.lapsOf(file).length, 2);
  // Through a file and back, twice.
  const back = I.importLayout(JSON.parse(JSON.stringify(file)));
  assert.equal(I.laps(back.pieces, back.definitions).closed, true);
  assert.deepEqual(I.prepare(JSON.parse(JSON.stringify(file))), file);
  // Reports and the library card use the laps.
  assert.equal(X.build(file).network.closed, true);
  const card = DL.summarize({ id: 'x', layout: file });
  assert.equal(card.laneCount, 2);
  assert.ok(card.lapMm > 1500);
});
test('Broken joint data in a file is ignored, never an error', () => {
  const items = oval('custom:in', 'a');
  for (const joints of [
    'x',
    [null, 5],
    [{ from: 'a0', index: 0, to: 'nobody', toIndex: 1 }],
    [{ from: 'a0', index: 7, to: 'a5', toIndex: 1 }],
    [{ from: 'a0', index: 0, to: 'a0', toIndex: 1 }],
  ])
    assert.equal(
      I.laps(F.validateLayout({ ...layout(items), workspace: { joints } }).pieces, defs).closed,
      false,
      JSON.stringify(joints)
    );
});
test('Editing a piece does not pull the track together at a joint closed by hand', () => {
  const items = oval('custom:in', 'a'),
    closed = F.withJoints(items, F.nearJoints(items, defs)),
    next = { ...defs, 'custom:s': make('custom:s', { type: 'straight', lengthMm: 380 }) },
    a = P.reflow(items, defs, next, new Set(['custom:s'])),
    b = P.reflow(closed, defs, next, new Set(['custom:s']));
  assert.deepEqual(F.withJoints(b.items, []), a.items);
});
