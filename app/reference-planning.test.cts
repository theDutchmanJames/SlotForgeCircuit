const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  fs: typeof import('node:fs') = require('node:fs'),
  path: typeof import('node:path') = require('node:path'),
  F: typeof import('./core.ts') = require('./core.ts'),
  I: typeof import('./integration.ts') = require('./integration.ts'),
  X: typeof import('./track-exports.ts') = require('./track-exports.ts'),
  C: typeof import('./custom-packs.ts') = require('./custom-packs.ts');
const hybrid = JSON.parse(fs.readFileSync(path.join(__dirname, '../track-packs/carrera-hybrid/pack.json'), 'utf8'));
const image =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
function definition(code: string) {
  const source = hybrid.pieces.find((p: { id: string }) => p.id === 'carrera-hybrid:' + code),
    planning = F.validatePlanning(source.referencePlan);
  return F.validateDefinition({
    id: source.id,
    name: source.name,
    sku: source.manufacturerSku,
    family: hybrid.id,
    pack: hybrid.title,
    mirror: false,
    referenceImage: image,
    parameters: { type: 'reference', ...F.planningSize(planning), planning },
  });
}
function oval(hand = 'D') {
  const straight = definition('B'),
    curve = definition(hand),
    defs = { [straight.id]: straight, [curve.id]: curve },
    pieces = [];
  for (const d of [straight, straight, curve, curve, curve, straight, straight, curve, curve, curve]) {
    let p = F.pose(d);
    if (pieces.length) p = F.join(p, d, 0, F.ports(pieces.at(-1)!, defs)[1]);
    pieces.push(p);
  }
  return {
    defs,
    pieces,
    raw: {
      format: 'slotforge.layout',
      version: 1,
      title: 'Hybrid visual oval',
      definitions: Object.values(defs),
      pieces,
    },
  };
}
test('Every Hybrid road has explicit planning dimensions and two approximate ports without guide slots', () => {
  assert.equal(hybrid.pieces.length, 11);
  for (const source of hybrid.pieces) {
    const d = definition(source.id.split(':')[1]),
      g = d.geometry,
      ports = F.ports(F.pose(d), { [d.id]: d });
    assert.equal(ports.length, 2);
    assert.equal(g.connectors.length, 0);
    assert.equal(g.lanePaths.length, 0);
    assert.equal(g.centrelineLengthMm, 0);
    assert.ok(ports.every(p => p.planning && p.lanes.length === 0 && Math.abs(p.width - 250) < 1e-6));
    assert.equal(d.mirror, false);
    assert.equal(source.geometry, null);
  }
});
test('Left and right Hybrid ovals align all ends and remain drawing-only exports', () => {
  for (const hand of ['C', 'D']) {
    const { pieces, defs, raw } = oval(hand),
      connections = F.connections(pieces, defs);
    assert.equal(connections.open.length, 0);
    assert.equal(connections.links.size, 20);
    assert.equal(I.network(pieces, defs).closed, false);
    const out = I.prepare(raw);
    assert.equal(out.track.laneCount, null);
    assert.equal(out.track.validClosedRouteCount, 0);
    assert.deepEqual(out.track.lanes, []);
    assert.equal(out.preparedGeometry.closed, false);
    assert.ok(out.compatibility.issues.some(x => x.code === 'reference-artwork'));
    assert.deepEqual(I.prepare(JSON.parse(JSON.stringify(out))), out);
  }
});
test('Real end snapping works after rotation and reflection, and can align with the same family without inventing slots', () => {
  const d = definition('B'),
    a = { ...F.pose(d, 200, 300), angle: 37 },
    defs = { [d.id]: d },
    ideal = F.join(F.pose(d), d, 0, F.ports(a, defs)[1]),
    near = { ...ideal, x: ideal.x + 12, y: ideal.y - 5 },
    snapped = F.snap(near, [a], defs, 50);
  assert.ok(snapped);
  assert.equal(snapped.kind, 'end');
  assert.ok(F.dist(F.ports(snapped.pose, defs)[0].position, F.ports(a, defs)[1].position) < 1e-6);
  const other = F.validateDefinition({ ...d, id: 'other:visual', family: 'other' });
  assert.equal(F.snap({ ...near, definitionId: other.id }, [a], { ...defs, [other.id]: other }, 50), null);
  const road = F.validateDefinition({
    id: 'slotted:road',
    name: 'Slotted',
    family: d.family,
    parameters: { type: 'straight', lengthMm: 433, widthMm: 250, laneCount: 2, laneSpacingMm: 100 },
  });
  assert.equal(F.compatible(F.ports(a, defs)[1], F.ports(F.pose(road), { [road.id]: road })[0]), true);
  const joinedRoad = F.join(F.pose(road), road, 0, F.ports(a, defs)[1]);
  assert.equal(F.connections([a, joinedRoad], { ...defs, [road.id]: road }).links.size, 2);
  assert.equal(I.network([a, joinedRoad], { ...defs, [road.id]: road }).closed, false);
  const mirrored = F.validateDefinition({ ...d, id: 'custom:mirror', mirror: true }),
    base = { ...F.pose(mirrored), flip: true };
  const mdefs = { [mirrored.id]: mirrored },
    next = F.join({ ...F.pose(mirrored), flip: true }, mirrored, 0, F.ports(base, mdefs)[1]);
  assert.equal(F.connections([base, next], mdefs).links.size, 2);
});
test('Planning metadata survives library/pack/layout snapshots and inventories retain exact quantities', () => {
  const { raw } = oval(),
    model = X.build(raw);
  assert.equal(model.pieces.length, 10);
  assert.equal(model.summary.planning, 10);
  assert.equal(model.summary.references, 10);
  assert.equal(model.summary.length, 0);
  assert.deepEqual(
    model.inventory.map(r => r.count),
    [4, 6]
  );
  assert.ok(model.inventory.every(r => r.d.status === 'reference-only'));
  assert.match(X.csv(model), /reference-only/);
  assert.match(I.picture(raw).svg, /<image/);
  const d = definition('B'),
    library = C.empty(),
    pack = C.importPack(
      { format: 'slotforge.custom-pack', version: 1, name: 'Visual pack', units: 'mm', pieces: [d] },
      library
    );
  library.packs.push(pack);
  const restored = C.read(C.serialize(library)).packs.at(-1)!.pieces[0];
  assert.deepEqual(restored.parameters, d.parameters);
  assert.deepEqual(restored.geometry.planningConnectors, d.geometry.planningConnectors);
});
test('Planning references cannot repair a missing real road or alter known lane identities', () => {
  const fixture = JSON.parse(
      fs.readFileSync(
        path.join(__dirname, '../integration/slotforge-timing/v1-fixtures/01-two-lane.slotforge.json'),
        'utf8'
      )
    ),
    before = I.prepare(fixture),
    d = definition('B');
  fixture.definitions.push(d);
  fixture.pieces.push(F.pose(d));
  const withVisual = I.prepare(fixture);
  assert.deepEqual(withVisual.track.lanes, before.track.lanes);
  assert.equal(withVisual.preparedGeometry.closed, true);
  const removed = before.pieces[0],
    real = before.definitions.find(d => d.id === removed.definitionId),
    q = real!.parameters,
    plan = F.validatePlanning({
      type: q.type,
      widthMm: q.widthMm,
      lengthMm: q.lengthMm,
      innerRadiusMm: q.innerRadiusMm,
      angleDeg: q.angleDeg,
    }),
    replacement = F.validateDefinition({
      id: 'reference:replacement',
      name: 'Estimated replacement',
      family: real!.family,
      parameters: { type: 'reference', ...F.planningSize(plan), planning: plan },
    }),
    allDefs = F.validateLayout(before).definitions,
    target = F.connections(before.pieces, allDefs).links.get(removed.id + ':0');
  fixture.pieces = fixture.pieces.filter((p: SF.PlacedPiece) => p.id !== removed.id && p.definitionId !== d.id);
  fixture.definitions.push(replacement);
  fixture.pieces.push(F.join({ ...F.pose(replacement), flip: removed.flip }, replacement, 0, target!));
  const check = I.prepare(fixture),
    imported = F.validateLayout(check);
  assert.equal(F.connections(imported.pieces, imported.definitions).open.length, 0);
  assert.equal(check.preparedGeometry.closed, false);
});
test('Invalid planning inputs reject before import or autosave and old picture-only references keep their behavior', () => {
  const d = definition('B');
  for (const planning of [
    null,
    [],
    { type: 'junction' },
    { ...d.parameters.planning, widthMm: -1 },
    { ...d.parameters.planning, lengthMm: Infinity },
    { ...d.parameters.planning, reflectX: 'true' },
    { ...d.parameters.planning, artworkPaddingMm: 1000 },
  ] as any[]) // any: deliberately malformed planning artwork, to test the validator
    assert.throws(() => F.validateDefinition({ ...d, parameters: { ...d.parameters, planning } }));
  assert.throws(() =>
    F.validateDefinition({
      ...d,
      parameters: {
        type: 'straight',
        widthMm: 250,
        lengthMm: 433,
        laneCount: 2,
        laneSpacingMm: 100,
        planning: d.parameters.planning,
      },
    })
  );
  const old = F.validateDefinition({ ...d, parameters: { type: 'reference', lengthMm: 350, widthMm: 200 } });
  assert.equal(F.ports(F.pose(old), { [old.id]: old }).length, 0);
  assert.match(F.drawBody(old), /REFERENCE/);
  assert.doesNotMatch(F.drawBody(d), />REFERENCE</);
});
test('Planning geometry uses road outlines for selection and scales port widths with display dimensions', () => {
  const d = definition('D'),
    g = d.geometry;
  assert.equal(F.inSelectionBox(F.pose(d), d, [0, 0], [5, 5]), false);
  assert.equal(g.planningOutline!.length > 10, true);
  const larger = F.validateDefinition({
    ...d,
    parameters: { ...d.parameters, lengthMm: d.parameters.lengthMm! * 2, widthMm: d.parameters.widthMm * 2 },
  });
  assert.ok(Math.abs(F.ports(F.pose(larger), { [larger.id]: larger })[0].width - 500) < 1e-6);
  assert.equal(larger.geometry.lanePaths.length, 0);
});
test('Undo snapshots keep the reference picture once and give it back unchanged', () => {
  const big = 'data:image/png;base64,' + 'A'.repeat(400000),
    state = {
      planning: { version: 1, measurements: [] as unknown[], owned: {}, reference: { image: big, x: 0, y: 0 } },
      title: 'T',
    },
    a = F.Planning.snapshotText(state),
    b = F.Planning.snapshotText(structuredClone(state));
  assert.ok(a.length < 1000, 'the snapshot text holds a token, not the picture');
  assert.equal(a, b, 'equal pictures give equal snapshots');
  assert.deepEqual(F.Planning.snapshotValue(a), state);
  const other = F.Planning.snapshotText({
    ...state,
    planning: { ...state.planning, reference: { ...state.planning.reference, image: big + 'B' } },
  });
  assert.notEqual(other, a, 'a different picture is a change');
  assert.equal(F.Planning.snapshotValue(JSON.stringify({ image: 'picture:999' })).image, 'picture:999');
});
