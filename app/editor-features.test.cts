const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  C: typeof import('./custom-packs.ts') = require('./custom-packs.ts'),
  F: typeof import('./core.ts') = require('./core.ts'),
  I: typeof import('./integration.ts') = require('./integration.ts');
const base = { innerRadiusMm: 200, widthMm: 200, angleDeg: 45, laneCount: 2, laneSpacingMm: 100 };
test('R1–R8 family shares touching road edges, equal angular spans and uniform slot spacing', () => {
  let previous;
  for (let n = 1; n <= 8; n++) {
    const p = C.curveParameters(base, n),
      g = F.G.derive(p);
    assert.equal(p.innerRadiusMm, 200 * n);
    assert.equal(p.angleDeg, 45);
    if (previous) {
      assert.equal(previous.innerRadiusMm! + previous.widthMm, p.innerRadiusMm);
      assert.equal(p.innerRadiusMm + 50 - (previous.innerRadiusMm! + 150), 100);
    }
    assert.equal((g.lanePaths[0].segments[0] as SF.ArcSegment).radiusMm, p.innerRadiusMm + 50);
    previous = p;
  }
  assert.throws(() => C.curveParameters(base, 0));
  assert.throws(() => C.curveParameters(base, 1.5));
  assert.throws(() => C.curveParameters({ ...base, widthMm: 50 }));
  assert.throws(() => C.curveParameters({ ...base, innerRadiusMm: 9900 }, 8));
});
test('Pack family settings survive local and portable round trips without altering saved pieces', () => {
  const library = C.empty(),
    pack = library.packs[0];
  pack.curveFamily = base;
  pack.pieces = [F.validateDefinition({ id: 'custom:r2', name: 'R2', parameters: C.curveParameters(base, 2) })];
  const before = structuredClone(pack.pieces);
  const restored = C.read(C.serialize(library));
  assert.deepEqual(restored.packs[0].curveFamily, { type: 'curve', ...base });
  const imported = C.importPack(C.exportPack(pack), C.empty());
  assert.deepEqual(imported.curveFamily, restored.packs[0].curveFamily);
  pack.curveFamily = { ...base, widthMm: 240 };
  assert.deepEqual(pack.pieces, before);
  assert.throws(() => C.importPack({ ...C.exportPack(pack), curveFamily: { innerRadiusMm: -1 } }, C.empty()));
});
// A picture piece as older versions saved it: a display box, optionally with planning magnets.
const oldPicture = (planning?: object) => ({
  id: 'reference:test',
  name: 'R2 / 30° banked curve',
  sku: '20020575',
  family: 'slotforge.carrera-evolution-digital',
  parameters: { type: 'reference', lengthMm: 300, widthMm: 260, ...(planning ? { planning } : {}) },
  referenceImage:
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==',
});
const layoutOf = (d: object, piece: object) => ({
  format: 'slotforge.layout',
  version: 1,
  definitions: [d],
  pieces: [piece],
});
test('Old picture pieces load as the catalogue piece they showed, centred where the picture was', () => {
  const banked = F.validateDefinition({
    id: 'carrera:20575',
    name: 'R2 / 30° banked curve',
    sku: '20020575',
    pack: 'Carrera Evolution / Digital',
    family: 'slotforge.carrera-evolution-digital',
    status: 'nominal',
    parameters: {
      type: 'curve',
      innerRadiusMm: 400,
      angleDeg: 30,
      widthMm: 200,
      laneCount: 2,
      laneSpacingMm: 100,
      detail: 'banked',
    },
  });
  F.useCatalogue(d => (d.family === banked.family && d.sku === banked.sku ? banked : null));
  try {
    const placed = { id: 'p1', definitionId: 'reference:test', x: 500, y: 300, angle: 37, flip: false },
      clean = F.validateLayout(layoutOf(oldPicture(), placed)),
      d = clean.definitions['reference:test'],
      p = clean.pieces[0];
    assert.equal(d.parameters.type, 'curve');
    assert.equal(d.parameters.innerRadiusMm, 400);
    assert.equal(d.status, 'nominal');
    assert.equal(d.geometry.connectors.length, 2);
    assert.equal(d.geometry.lanePaths.length, 2);
    assert.equal('referenceImage' in d, false);
    // The new piece's middle is where the picture's middle was, at the same angle.
    const b = d.geometry.boundsMm,
      mid = F.point([b[0] + b[2] / 2, b[1] + b[3] / 2], p),
      was = F.point([150, 130], placed);
    assert.ok(Math.hypot(mid[0] - was[0], mid[1] - was[1]) < 1e-6);
    assert.equal(p.angle, 37);
    // Saving and loading again keeps it as it is.
    const again = F.validateLayout(JSON.parse(JSON.stringify({ ...layoutOf(d, p) })));
    assert.deepEqual(again.pieces[0], p);
  } finally {
    F.useCatalogue(null);
  }
});
test('Without a catalogue match, an old picture keeps its planning shape or becomes a trackside item', () => {
  const placed = { id: 'p1', definitionId: 'reference:test', x: 0, y: 0, angle: 0, flip: false },
    planned = F.validateLayout(
      layoutOf(oldPicture({ type: 'straight', widthMm: 200, lengthMm: 345, artworkPaddingMm: 6 }), placed)
    ).definitions['reference:test'],
    plain = F.validateLayout(layoutOf(oldPicture(), placed)).definitions['reference:test'];
  assert.equal(planned.parameters.type, 'straight');
  assert.equal(planned.parameters.lengthMm, 345);
  assert.equal(planned.geometry.lanePaths.length, 2);
  assert.equal(plain.parameters.type, 'scenery');
  assert.deepEqual(plain.geometry.boundsMm, [0, 0, 300, 260]);
  assert.deepEqual(plain.geometry.connectors, []);
});
test('Trackside items have a footprint but no ends, and leave the lanes of a circuit alone', () => {
  const raw = JSON.parse(
      require('node:fs').readFileSync(
        require('node:path').join(__dirname, '../integration/slotforge-timing/v1-fixtures/01-two-lane.slotforge.json'),
        'utf8'
      )
    ),
    before = I.prepare(raw),
    d = F.validateDefinition({
      id: 'ninco:barrier-red',
      name: 'Double-rail barrier · red',
      parameters: { type: 'scenery', lengthMm: 220, widthMm: 12, detail: 'rail', tint: '#d52b32' },
    }),
    p = F.pose(d, 100, 100);
  assert.deepEqual(F.ports(p, { [d.id]: d }), []);
  assert.deepEqual(d.geometry.boundsMm, [0, 0, 220, 12]);
  assert.match(F.drawBody(d), /#d52b32/);
  raw.definitions.push(d);
  raw.pieces.push(p);
  const after = I.prepare(raw);
  assert.deepEqual(after.track.lanes, before.track.lanes);
  assert.equal(after.preparedGeometry.closed, true);
  assert.equal(after.integration.contractVersion, '1.0.0-draft.16');
  assert.throws(() => F.validateDefinition({ ...d, parameters: { ...d.parameters, detail: '<script>' } }));
  assert.throws(() => F.validateDefinition({ ...d, parameters: { ...d.parameters, label: 'x'.repeat(30) } }));
  assert.throws(() => F.validateDefinition({ ...d, parameters: { ...d.parameters, lengthMm: Infinity } }));
  const legacy = I.prepare({
    format: 'slotforge.layout',
    version: 1,
    integration: { contractVersion: '1.0.0-draft.1' },
    definitions: [],
    pieces: [],
  });
  assert.equal(legacy.integration.contractVersion, '1.0.0-draft.2');
});
