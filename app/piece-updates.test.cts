const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  F: typeof import('./core.ts') = require('./core.ts'),
  U: typeof import('./piece-updates.ts') = require('./piece-updates.ts');

// The built-in packs, as the app loads them.
const w = globalThis as unknown as { window: { TRACK_PACKS?: { id: string; pieces: SF.PieceDefinition[] }[] } };
w.window = {};
require('./catalogue.js');
const full = (d: SF.PieceDefinition) => ({ ...d, geometry: F.G.derive(d.parameters) }),
  carrera = w.window.TRACK_PACKS!.find(p => p.id === 'slotforge.carrera-evolution-digital')!.pieces.map(full),
  known = U.index(carrera),
  now = (id: string) => carrera.find(d => d.id === 'carrera:' + id)!;
/** A piece as Circuit 0.13.1 and older saved it, on the 200 mm grid. */
const old = (id: string, parameters: SF.PieceParameters, extra: Partial<SF.PieceDefinition> = {}) =>
  full({ ...now(id), id: 'import:' + id, parameters, ...extra });
const road = { widthMm: 200, laneCount: 2, laneSpacingMm: 100 },
  straight = old('20509', { type: 'straight', lengthMm: 345, ...road }),
  curve = old('20571', { type: 'curve', innerRadiusMm: 200, angleDeg: 60, ...road }),
  wide = old('20572', { type: 'curve', innerRadiusMm: 400, angleDeg: 30, ...road }),
  sideStraight = old('20560', { type: 'straight-border', lengthMm: 345, widthMm: 100, side: 'outer' }),
  sideCurve = old('20561', { type: 'curve-border', innerRadiusMm: 400, angleDeg: 60, widthMm: 100, side: 'outer' }),
  defs: SF.Definitions = Object.fromEntries(
    [straight, curve, wide, sideStraight, sideCurve, ...carrera].map(d => [d.id, d])
  );
function chain(kinds: SF.PieceDefinition[], name = 'p', start = { x: 0, y: 0 }) {
  const items: SF.PlacedPiece[] = [];
  kinds.forEach((d, i) => {
    const p = { ...F.pose(d), ...start, id: name + i };
    items.push(i ? F.join(p, d, 0, F.ports(items[i - 1], defs)[1]) : p);
  });
  return items;
}
const oval = (bend: SF.PieceDefinition[], name = 'p', start = { x: 0, y: 0 }) =>
  chain([straight, ...bend, straight, ...bend], name, start);

test('pieces of older versions are found by code and name; current, own and unsure ones are not', () => {
  const items = [...oval([curve, curve, curve]), F.pose(now('20509'))],
    found = U.find(items, defs, known);
  assert.deepEqual(
    found.map(u => [u.from.id, u.to.id, u.count]),
    [
      ['import:20571', 'carrera:20571', 6],
      ['import:20509', 'carrera:20509', 2],
    ]
  );
  const mm = (n: number) => n + ' mm';
  assert.equal(U.change(found[1], mm), 'width 198 mm, was 200 mm');
  assert.equal(U.change(found[0], mm), 'width 198 mm, was 200 mm · inner radius 198 mm, was 200 mm');
  assert.equal(U.newer({ ...straight, status: 'user-defined' }, known), null, 'your own copy keeps its size');
  assert.equal(U.newer({ ...straight, sku: '1', name: 'Something else' }, known), null);
  assert.equal(U.newer({ ...now('20509'), id: 'import:same' }, known), null, 'the same measurements');
  // A code for a left and a right piece needs the name as well.
  const cap = now('20598-left');
  assert.equal(U.newer(old('20598-left', { ...cap.parameters, widthMm: 100 }), known)?.id, cap.id);
  assert.equal(U.newer(old('20598-left', { ...cap.parameters, widthMm: 100 }, { name: 'Cap' }), known), null);
});
test('a closed oval stays closed, and its borders stay against the road', () => {
  const track = oval([curve, curve, curve]),
    // A border against the outside of the first straight and of the first curve.
    items: SF.PlacedPiece[] = [
      ...track,
      { ...F.pose(sideStraight), id: 'b0', x: track[0].x, y: track[0].y - 100 },
      { ...F.pose(sideCurve), id: 'b1', x: track[1].x, y: track[1].y, angle: track[1].angle },
    ];
  assert.equal(F.connections(items, defs).open.length, 0);
  const updates = U.find(items, defs, known),
    out = U.plan(items, defs, updates);
  assert.equal(updates.length, 4);
  assert.deepEqual([out.opened, out.gapMm], [0, 0]);
  assert.equal(F.connections(out.pieces, defs).open.length, 0);
  assert.ok(out.pieces.every(p => !p.definitionId.startsWith('import:')));
  assert.deepEqual(
    out.pieces.map(p => p.id),
    items.map(p => p.id)
  );
  // The first piece is the one that stays.
  assert.deepEqual([out.pieces[0].x, out.pieces[0].y], [0, 0]);
  const [b0, b1] = out.pieces.slice(-2);
  assert.ok(F.dist([b0.x, b0.y], [0, -99]) < 1e-6, JSON.stringify(b0));
  assert.ok(F.dist([b1.x, b1.y], [out.pieces[1].x, out.pieces[1].y]) < 1e-6);
  assert.equal(items[0].definitionId, 'import:20509', 'the track itself is left alone');
});
test('two roads side by side stay side by side, turned and mirrored too', () => {
  const inner = oval([curve, curve, curve], 'i'),
    outer = oval([wide, wide, wide, wide, wide, wide], 'o', { x: 0, y: -200 });
  for (const [angle, flip] of [
    [0, false],
    [37, true],
  ] as [number, boolean][]) {
    const turn = (p: SF.PlacedPiece): SF.PlacedPiece => {
        const [x, y] = F.point([p.x, p.y], { x: 500, y: 90, angle, flip });
        return { ...p, x, y, angle: F.wrap(flip ? angle - p.angle : angle + p.angle), flip: flip !== !!p.flip };
      },
      items = [...inner, ...outer].map(turn);
    assert.equal(F.connections(items, defs).open.length, 0);
    const out = U.plan(items, defs, U.find(items, defs, known));
    assert.equal(out.opened, 0);
    // Curves of both roads share their centre, on both ends of the track.
    const centre = (id: string) => out.pieces.find(p => p.id === id)!;
    for (const [a, b] of [
      ['i1', 'o1'],
      ['i5', 'o8'],
    ])
      assert.ok(F.dist([centre(a).x, centre(a).y], [centre(b).x, centre(b).y]) < 0.01, a + b + angle);
  }
});
test('a joint that no longer meets is counted, with its gap', () => {
  // The bend became 30°: the loop of six cannot close any more.
  const sharp = old('20572', { type: 'curve', innerRadiusMm: 400, angleDeg: 60, ...road }),
    all = { ...defs, [sharp.id]: sharp },
    items: SF.PlacedPiece[] = [{ ...F.pose(sharp), id: 'c0' }];
  for (let i = 1; i < 6; i++)
    items.push(F.join({ ...F.pose(sharp), id: 'c' + i }, sharp, 0, F.ports(items[i - 1], all)[1]));
  assert.equal(F.connections(items, all).open.length, 0);
  const out = U.plan(items, all, U.find(items, all, known));
  assert.equal(out.opened, 1);
  assert.ok(out.gapMm > 500);
});
