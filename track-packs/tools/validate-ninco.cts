import type { CheckResult, TrackPack } from './pack-types.d.ts';
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict'),
  G: typeof import('./geometry.ts') = require('./geometry.ts');
const root = path.resolve(__dirname, '../ninco'),
  pack: TrackPack = JSON.parse(fs.readFileSync(path.join(root, 'pack.json'))),
  checks: CheckResult[] = [];
const find = (id: string) => pack.pieces.find(p => p.id === 'ninco:' + id)!,
  // a, b: values read from the pack; a missing one gives NaN, which fails the check.
  near = (a: number | undefined, b: number | undefined) => assert.ok(Math.abs(a! - b!) < 1e-5, `${a} != ${b}`);
function check(name: string, fn: () => void) {
  fn();
  checks.push({ name, result: 'passed' });
}
check('Unique identities, assets, sources, counterpart links and retail contents resolve', () => {
  const ids = new Set(pack.pieces.map(p => p.id)),
    sources = new Set(pack.sources.map(s => s.id));
  assert.equal(ids.size, pack.pieces.length);
  assert.equal(new Set(pack.products.map(p => p.sku)).size, pack.products.length);
  for (const p of pack.pieces) {
    assert.ok(fs.existsSync(path.join(root, p.asset)));
    p.evidence.sources.forEach(s => assert.ok(sources.has(s)));
    if (p.mirror.mode === 'counterpart')
      assert.equal(pack.pieces.find(q => q.id === p.mirror.pieceId)!.mirror.pieceId, p.id);
  }
  for (const p of pack.products) {
    p.sourceIds!.forEach(s => assert.ok(sources.has(s)));
    for (const c of p.contents) {
      assert.ok(ids.has(c.pieceId!));
      assert.ok(c.quantity === null || (Number.isInteger(c.quantity) && c.quantity > 0));
    }
  }
});
check('Precise Ninco radii are retained and all five road families nest', () => {
  const c = ['10106', '10105', '10107', '10108', '10115'].map(id => find(id).geometry!.parameters);
  [241.37, 421.37, 601.37, 781.37, 961.37].forEach((r, i) => near(c[i].innerRadiusMm! + c[i].widthMm!, r));
  for (let i = 0; i < 4; i++) near(c[i].innerRadiusMm! + c[i].widthMm!, c[i + 1].innerRadiusMm);
  near(c[4].angleDeg, 11.25);
});
check('Straight dimensions and nominal cross-sections remain independent', () => {
  for (const [id, L] of [
    ['10102', 400],
    ['10103', 200],
    ['10104', 100],
    ['10116', 50],
    ['10114', 200],
  ] as [string, number][]) {
    near(find(id).geometry!.parameters.lengthMm, L);
    assert.deepEqual(
      find(id).geometry!.derived.lanePaths.map(l => l.start[1]),
      [45, 135]
    );
  }
  assert.equal(find('10117').geometry!.derived.lanePaths.length, 1);
  near(find('10117').geometry!.parameters.widthMm, 90);
  const p = find('10105').geometry!.parameters,
    g = G.derive(p),
    h = G.derive({ ...p, laneSpacingMm: 94 });
  assert.equal(g.outlineSvgPath, h.outlineSvgPath);
  near(
    (h.lanePaths[1].segments[0] as SF.ArcSegment).radiusMm - (h.lanePaths[0].segments[0] as SF.ArcSegment).radiusMm,
    94
  );
});
check('Circular lane lengths differ by 2 pi times configured lane spacing', () => {
  for (const p of pack.pieces.filter(p => p.geometry?.template === 'curve')) {
    const l = p.geometry!.derived.lanePaths;
    near(((l[1].lengthMm - l[0].lengthMm) * 360) / p.geometry!.parameters.angleDeg!, 2 * Math.PI * 90);
  }
});
check('Stored models preserve path endpoints and lane identities', () => {
  assert.equal(pack.pieces.filter(p => p.geometry && p.geometry.status !== 'approximate').length, 13);
  for (const p of pack.pieces.filter(p => p.geometry && p.geometry.status !== 'approximate')) {
    const g = p.geometry!.derived;
    assert.deepEqual(g, G.derive(p.geometry!.parameters));
    g.lanePaths.forEach((l, i) => {
      assert.deepEqual(g.connectors[0].lanes[i].position, l.start);
      assert.deepEqual(g.connectors[1].lanes[i].position, l.end);
    });
  }
});
check('Half-angle outer borders are not mistaken for full matching-road coverage', () => {
  near(find('10208').attachment!.nominalAngleDeg, 22.5);
  near(find('10105').geometry!.parameters.angleDeg, 45);
  near(find('10212').attachment!.nominalAngleDeg, 11.25);
  near(find('10108').geometry!.parameters.angleDeg, 22.5);
  near(find('10207').attachment!.nominalAngleDeg, 45);
  near(find('10211').attachment!.nominalAngleDeg, 22.5);
  for (const p of pack.pieces.filter(p => p.category.includes('borders')))
    assert.equal(p.geometry!.status, 'approximate');
});
check('Unverified illustrations and accessory elevations cannot provide fit or lane lengths', () => {
  for (const p of pack.pieces) {
    assert.equal(p.capabilities.exactFit, false);
    assert.equal(p.capabilities.nominalBorderFit, false);
    if (!p.geometry) {
      assert.equal(p.capabilities.nominalSnap, false);
      assert.equal(p.capabilities.nominalLaneLength, false);
    }
    if (p.category === 'Accessories') assert.equal(p.physicalTrackPieces, 0);
  }
  for (const id of ['10110', '10111', '40203', '40204', '40207', '40208'])
    assert.equal(find(id).geometry!.status, 'approximate');
  assert.equal(find('40207').mirror.mode, 'forbidden');
  assert.equal(find('40208').mirror.mode, 'operation-unresolved');
});
check('Retail quantities, unknown kit contents and disputed border counts remain separate', () => {
  const get = (id: string) => pack.products.find(p => p.sku === id)!;
  assert.equal(get('10204').contents[0].quantity, null);
  assert.deepEqual(
    find('10204').conflicts![0].values.map(v => v.value),
    [6, 2]
  );
  assert.deepEqual(
    get('10216').contents.map(c => c.quantity),
    [3, 3]
  );
  assert.deepEqual(
    get('10201').contents.map(c => c.quantity),
    [6, 6]
  );
  assert.equal(get('10117').contents[0].quantity, 4);
  assert.equal(find('40203').physicalTrackPieces, null);
  assert.equal(find('10222').physicalAccessoryPieces, null);
});
check('Ninco road artwork uses its texture, with dashed markings confined to grid variants', () => {
  for (const p of pack.pieces.filter(p => p.geometry && p.geometry.status !== 'approximate')) {
    const svg = fs.readFileSync(path.join(root, p.asset), 'utf8');
    assert.ok(svg.includes('ninco-grain'));
    if (p.manufacturerSku !== '10114') assert.ok(!svg.includes('stroke-dasharray'));
    assert.ok(!svg.includes('url(#grain)'));
  }
  assert.ok(!find('10110').endpointSystems!.includes('scalextric-classic'));
});
fs.writeFileSync(
  path.join(root, 'validation.json'),
  JSON.stringify(
    {
      date: '2026-10-29',
      checks,
      limits:
        'Nominal mathematical and catalogue consistency checks only. Unmeasured borders, special routes, connectors and accessory footprints remain unresolved.',
    },
    null,
    2
  )
);
console.log(`${checks.length} checks passed`);
