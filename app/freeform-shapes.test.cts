const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  F: typeof import('./core.ts') = require('./core.ts'),
  R = F.Routed,
  T = R.Table,
  FF = F.FreeForm,
  I: typeof import('./integration.ts') = require('./integration.ts'),
  CAD: typeof import('./cad-export.ts') = require('./cad-export.ts'),
  C: typeof import('./routed-checks.ts') = require('./routed-checks.ts');
const profile = (n = 4) => R.settings({ ...R.defaults, laneCount: n, constructionMode: 'table' }),
  table = (corner = 'top-right') =>
    F.validateSpaceGuide({
      x: 0,
      y: 0,
      lengthMm: 3000,
      widthMm: 2000,
      kind: 'table',
      locked: false,
      shape: { type: 'l', corner, cutoutLengthMm: 1000, cutoutWidthMm: 800 },
    }),
  raw = (d: SF.PieceDefinition, g = table()) => ({
    format: 'slotforge.layout',
    version: 1,
    title: 'Shaped table',
    definitions: [d],
    pieces: [{ ...F.pose(d), id: 'track' }],
    workspace: { spaceGuide: g },
  });
const close = (a: number, b: number, e = 0.05) => assert.ok(Math.abs(a - b) <= e, `${a} != ${b}`);
test('L-shaped bases support four corners with exact remaining leg dimensions', () => {
  for (const corner of ['top-right', 'top-left', 'bottom-right', 'bottom-left']) {
    const g = table(corner),
      poly = T.polygon(g!);
    assert.equal(poly.length, 6);
    assert.equal(T.contains(g!, [corner.endsWith('right') ? 2500 : 500, corner.startsWith('top') ? 400 : 1600]), false);
    assert.equal(T.contains(g!, [1500, 1000]), true);
    assert.ok(T.path(g!).endsWith(' Z'));
  }
  assert.equal(T.polygon({ ...table()!, shape: undefined }).length, 4);
});
test('L shape validates strictly and resizing/moving retain the actual cut-out', () => {
  for (const change of [
    { type: 'triangle' },
    { corner: 'middle' },
    { cutoutLengthMm: 3000 },
    { cutoutWidthMm: 0 },
    { cutoutWidthMm: NaN },
    { extra: true },
  ])
    assert.throws(() => F.validateSpaceGuide({ ...table(), shape: { ...table()!.shape, ...change } }));
  const a = F.resizeSpaceGuide(table(), 3000, 0, true);
  assert.equal(a.shape!.cutoutLengthMm, 2000);
  assert.equal(a.shape!.cutoutWidthMm, 1600);
  const b = F.moveSpaceGuide(a, 200, 100);
  assert.deepEqual(T.polygon(b)[0], [200, 100]);
  assert.deepEqual(F.resizeSpaceGuide({ ...a, locked: true }, 100, 100), { ...a, locked: true });
});
test('Concave table checks catch a segment crossing the cut-out even when its endpoints fit', () => {
  const g = table();
  assert.ok(T.contains(g!, [1900, 100]));
  assert.ok(T.contains(g!, [2900, 900]));
  assert.equal(
    T.fits(g!, [
      [1900, 100],
      [2900, 900],
    ]),
    false
  );
  assert.equal(
    T.fits(
      g!,
      [
        [100, 100],
        [100, 1800],
      ],
      false,
      80
    ),
    true
  );
  assert.equal(
    T.fits(
      g!,
      [
        [1950, 100],
        [1950, 700],
      ],
      false,
      80
    ),
    false
  );
});
test('Table outline persists through JSON and CAD and participates in the physical design revision', () => {
  const d = R.definition(profile(2), { type: 'straight', lengthMm: 1000 }),
    a = I.prepare(raw(d)),
    b = I.prepare({ ...raw(d, table('bottom-left')), design: a.design });
  assert.equal(a.integration.contractVersion, I.SHAPES_CONTRACT);
  assert.notEqual(a.design.revision, b.design.revision);
  assert.deepEqual(I.importLayout(a).workspace!.spaceGuide!.shape, table()!.shape);
  const cad = CAD.build(a),
    outline = cad.paths.find(p => p.layer === 'TABLE');
  assert.equal(outline!.points.length, 6);
  assert.deepEqual(outline!.points, T.polygon(table()!));
  assert.match(R.drawTable(table()!), /<path/);
});
test('Routed and FreeForm fit checks use the missing corner rather than its outer rectangle', () => {
  const g = table(),
    d = R.definition(profile(2), { type: 'straight', lengthMm: 600 }),
    p = { ...F.pose(d, 2300, 200), id: 'road' };
  assert.ok(C.checks([p], { [d.id]: d }, g).some((i: { code: string }) => i.code === 'table'));
  let m = FF.append(FF.append(FF.empty(2), [2300, 200]), [2800, 200]);
  assert.ok(FF.check(FF.definition(m, profile(2)), g).some((i: { code: string }) => i.code === 'table'));
});
test('New FreeForm models start with one lane and existing lane counts remain unchanged', () => {
  assert.equal(FF.empty().laneCount, 1);
  const m = FF.oval(profile(6));
  assert.equal(FF.validate(m).laneCount, 6);
});
function straight(n = 4, reference = 2, side = 1) {
  const s = profile(n);
  let m = FF.configure(FF.append(FF.append(FF.empty(n), [200, 500]), [2200, 500]), n, reference, side);
  m.nodes[0].squeeze = { version: 1, spacingMm: 80, domain: [0, 1] };
  return { s, m, d: FF.definition(m, s) };
}
test('FreeForm straight squeeze keeps the drawn lane fixed and reaches minimum spacing only at midpoint', () => {
  for (const side of [1, -1]) {
    const { s, m, d } = straight(4, 2, side),
      g = d.geometry;
    assert.equal(g.valid, true);
    const ref = g.lanePaths[1].segments[0] as SF.PolylineSegment;
    for (const p of ref.points) close(p[1], 500, 1e-7);
    for (let i = 1; i < 4; i++) {
      const a = g.lanePaths[i - 1].segments[0] as SF.PolylineSegment,
        b = g.lanePaths[i].segments[0] as SF.PolylineSegment;
      close(F.dist(a.points[0], b.points[0]), 100);
      close(F.dist(a.points.at(-1)!, b.points.at(-1)!), 100);
      const mid = ref.points.findIndex(p => Math.abs(p[0] - 1200) < 0.001);
      assert.ok(mid >= 0);
      close(F.dist(a.points[mid], b.points[mid]), 80);
    }
    assert.equal(I.prepare(raw(d)).integration.contractVersion, I.SHAPES_CONTRACT);
    assert.deepEqual(I.importLayout(I.prepare(raw(d))).definitions[d.id].parameters.freeform, m);
  }
});
test('FreeForm bend squeeze preserves lane identity when numbering is reversed', () => {
  const s = profile(),
    m = FF.configure(FF.oval(s), 4, 2, 1);
  m.nodes[0].squeeze = { version: 1, spacingMm: 80, domain: [0, 1] };
  const a = FF.definition(m, s),
    b = FF.definition(FF.reverseNumbers(m), s);
  assert.equal(a.geometry.closed, true);
  assert.equal(b.geometry.closed, true);
  for (let i = 0; i < 4; i++) {
    close(a.geometry.lanePaths[i].lengthMm, b.geometry.lanePaths[3 - i].lengthMm, 1e-6);
    assert.equal(a.geometry.lanePaths[i].id, b.geometry.lanePaths[3 - i].id);
  }
});
test('Inserting an anchor preserves the original smooth squeeze instead of creating two pinches', () => {
  const { s, m, d } = straight(),
    split = FF.split(m, 0, 0.35),
    b = FF.definition(split.model, s);
  assert.equal(b.geometry.valid, true);
  close(split.model.nodes[0].squeeze!.domain[1], 0.35, 1e-7);
  close(split.model.nodes[1].squeeze!.domain[0], 0.35, 1e-7);
  for (let i = 0; i < 4; i++) close(d.geometry.lanePaths[i].lengthMm, b.geometry.lanePaths[i].lengthMm);
  delete split.model.nodes[0].squeeze;
  assert.equal(FF.definition(split.model, s).geometry.valid, false);
});
test('FreeForm squeeze rejects malformed ranges, conductor collisions and accidental one-lane reduction', () => {
  const { s, m } = straight();
  for (const z of [
    null,
    { version: 2, spacingMm: 80, domain: [0, 1] },
    { version: 1, spacingMm: 80, domain: [1, 0] },
    { version: 1, spacingMm: 80, domain: [0, 1], future: true },
    { version: 1, spacingMm: 1, domain: [0, 1] },
    { version: 1, spacingMm: 101, domain: [0, 1] },
  ]) {
    const c = structuredClone(m);
    c.nodes[0].squeeze = z as import('./freeform.ts').FreeformSqueeze; // invalid on purpose
    assert.throws(() => FF.definition(c, s));
  }
  assert.throws(() => FF.configure(m, 1, 1, 1), /Reset all squeezes/);
});
test('Routed straight squeeze uses the same smooth midpoint engine with normal entry/exit spacing', () => {
  const s = profile(2),
    d = R.definition(s, {
      type: 'routed-spline',
      controlPointsMm: [
        [0, 0],
        [600, 0],
        [1200, 0],
        [1800, 0],
      ],
      squeeze: { version: 2, shape: 'apex', spacingMm: 80, anchorLane: 1 },
    });
  assert.equal(d.geometry.lanePaths.length, 2);
  const a = d.geometry.lanePaths[0].segments[0] as SF.PolylineSegment,
    b = d.geometry.lanePaths[1].segments[0] as SF.PolylineSegment;
  close(F.dist(a.points[0], b.points[0]), 100);
  close(F.dist(a.points.at(-1)!, b.points.at(-1)!), 100);
  assert.ok(b.lengthMm! > a.lengthMm!);
});
