const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  F: typeof import('./core.ts') = require('./core.ts'),
  P: typeof import('./pack-tools.ts') = require('./pack-tools.ts');

const custom = (id: string, parameters: SF.PieceParameters) =>
  F.validateDefinition({ id, name: id, family: 'custom', parameters, status: 'user-defined' });
const road = { widthMm: 140, laneCount: 2, laneSpacingMm: 70 };

test('the road of every piece changes at once; borders keep theirs', () => {
  const straight = custom('custom:s', { type: 'straight', lengthMm: 300, ...road }),
    curve = custom('custom:c', { type: 'curve', innerRadiusMm: 200, angleDeg: 45, ...road }),
    border = custom('custom:b', { type: 'straight-border', side: 'outer', lengthMm: 300, widthMm: 40 });
  assert.deepEqual(P.packRoad([straight, curve, border]), road);
  const wider = { widthMm: 150, laneCount: 2, laneSpacingMm: 75 },
    s = P.withRoad(straight, wider),
    c = P.withRoad(curve, wider);
  assert.equal(s.parameters.widthMm, 150);
  assert.equal(s.parameters.lengthMm, 300);
  assert.equal(c.parameters.laneSpacingMm, 75);
  assert.equal(c.parameters.innerRadiusMm, 200);
  assert.equal(P.withRoad(border, wider), border);
});

test('standard pieces are suggested from a few measurements, marking those the pack has', () => {
  const have = custom('custom:s', { type: 'straight', lengthMm: 300, ...road }),
    list = P.suggestions(
      { ...road, straightMm: 300, fractions: [1, 0.5, 1 / 3], innerRadiusMm: 200, radii: 3, angleDeg: 45 },
      [have]
    );
  assert.deepEqual(
    list.map(s => s.name),
    [
      'Standard straight · 300 mm',
      'Half straight · 150 mm',
      'One-third straight · 100 mm',
      'R1 / 45° curve',
      'R2 / 45° curve',
      'R3 / 45° curve',
    ]
  );
  assert.deepEqual(
    list.map(s => s.already),
    [true, false, false, false, false, false]
  );
  assert.equal(list[5].parameters.innerRadiusMm, 200 + 2 * 140);
  // Every suggestion builds.
  for (const s of list) assert.ok(custom('custom:x', s.parameters).geometry);
});

test('pieces on the track stay joined when their measurements change', () => {
  const s = custom('custom:s', { type: 'straight', lengthMm: 300, ...road }),
    c = custom('custom:c', { type: 'curve', innerRadiusMm: 200, angleDeg: 90, ...road }),
    defs: SF.Definitions = { [s.id]: s, [c.id]: c };
  // A chain: straight, curve, straight, laid out joined.
  const a = F.pose(s),
    b = F.join(F.pose(c), c, 0, F.ports(a, defs)[1]),
    d = F.join(F.pose(s), s, 0, F.ports(b, defs)[1]),
    items = [a, b, d];
  assert.equal(F.connections(items, defs).open.length, 2);
  // The straight gets longer: without reflow the chain breaks, with it the pieces stay joined.
  const longer = custom('custom:s', { type: 'straight', lengthMm: 345, ...road }),
    next = { ...defs, [s.id]: longer };
  assert.equal(F.connections(items, next).open.length, 4);
  const out = P.reflow(items, defs, next, new Set([s.id]));
  assert.equal(F.connections(out.items, next).open.length, 2);
  assert.ok(out.moved >= 1);
  assert.deepEqual(out.gaps, []);
  // The first piece that changed is still the anchor only when every piece changed; here the
  // curve did not change, so it stays where it was.
  assert.deepEqual([out.items[1].x, out.items[1].y, out.items[1].angle], [b.x, b.y, b.angle]);
});

test('a loop that can no longer close reports its gap', () => {
  const c = custom('custom:c', { type: 'curve', innerRadiusMm: 200, angleDeg: 90, ...road }),
    defs: SF.Definitions = { [c.id]: c },
    items: SF.PlacedPiece[] = [F.pose(c)];
  for (let i = 1; i < 4; i++) items.push(F.join(F.pose(c), c, 0, F.ports(items[i - 1], defs)[1]));
  assert.equal(F.connections(items, defs).open.length, 0);
  const tighter = custom('custom:c', { type: 'curve', innerRadiusMm: 200, angleDeg: 80, ...road }),
    out = P.reflow(items, defs, { [c.id]: tighter }, new Set([c.id]));
  assert.equal(out.gaps.length, 1);
  assert.ok(out.gaps[0] > 1);
});
