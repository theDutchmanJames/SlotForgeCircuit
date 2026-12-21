import type { CheckResult, TrackPack } from './pack-types.d.ts';
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict'),
  G: typeof import('./geometry.ts') = require('./geometry.ts');
const root = path.resolve(__dirname, '../scaleauto-pro-track'),
  pack: TrackPack = JSON.parse(fs.readFileSync(path.join(root, 'pack.json'))),
  checks: CheckResult[] = [];
const find = (id: string) => pack.pieces.find(p => p.id === 'scaleauto:' + id)!,
  // a, b: values read from the pack; a missing one gives NaN, which fails the check.
  near = (a: number | undefined, b: number | undefined) => assert.ok(Math.abs(a! - b!) < 1e-5, `${a} != ${b}`);
function check(name: string, fn: () => void) {
  fn();
  checks.push({ name, result: 'passed' });
}
check('All identities, artwork, source references and retail contents resolve', () => {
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
check('Published 200 mm width and six radius families nest without gaps', () => {
  const p = ['SC-10008', 'SC-10007', 'SC-10009', 'SC-10010', 'SC-10015', 'SC-10016'].map(
    id => find(id).geometry!.parameters
  );
  assert.deepEqual(
    p.map(x => x.innerRadiusMm),
    [50, 250, 450, 650, 850, 1050]
  );
  assert.deepEqual(
    p.map(x => x.innerRadiusMm! + x.widthMm),
    [250, 450, 650, 850, 1050, 1250]
  );
  for (let i = 0; i < 5; i++) near(p[i].innerRadiusMm! + p[i].widthMm!, p[i + 1].innerRadiusMm);
});
check('Straight sizes, single-lane width and slot offsets match the published model', () => {
  for (const [id, L] of [
    ['SC-10001', 400],
    ['SC-10005', 200],
    ['SC-10006', 100],
    ['SC-10021', 50],
  ] as [string, number][]) {
    const p = find(id);
    near(p.geometry!.parameters.lengthMm, L);
    near(p.geometry!.parameters.widthMm, 200);
    assert.deepEqual(
      p.geometry!.derived.lanePaths.map(l => l.start[1]),
      [50, 150]
    );
  }
  const single = find('SC-10020');
  near(single.geometry!.parameters.widthMm, 100);
  assert.equal(single.geometry!.derived.lanePaths.length, 1);
  near(single.geometry!.derived.lanePaths[0].lengthMm, 400);
});
check('Full-circle lane difference follows 100 mm spacing independently of road width', () => {
  for (const p of pack.pieces.filter(p => p.geometry?.template === 'curve')) {
    const a = p.geometry!.parameters.angleDeg!,
      l = p.geometry!.derived.lanePaths;
    near(((l[1].lengthMm - l[0].lengthMm) * 360) / a, 2 * Math.PI * 100);
  }
  const p = find('SC-10009').geometry!.parameters,
    g = G.derive(p),
    h = G.derive({ ...p, laneSpacingMm: 96 });
  assert.equal(g.outlineSvgPath, h.outlineSvgPath);
  near(
    (h.lanePaths[1].segments[0] as SF.ArcSegment).radiusMm - (h.lanePaths[0].segments[0] as SF.ArcSegment).radiusMm,
    96
  );
});
check('Curve borders meet their road edges, with inferred widths explicitly labelled', () => {
  for (const p of pack.pieces.filter(p => p.geometry?.template === 'curve-border')) {
    assert.equal(p.geometry!.status, 'nominal-border-width-inferred');
    const g = p.geometry!.parameters;
    near(g.widthMm, 48);
    near(g.side === 'inner' ? g.innerRadiusMm! + g.widthMm : g.innerRadiusMm, p.attachment!.radiusMm);
    assert.equal(p.capabilities.nominalLaneLength, false);
  }
  near(find('SC-10116').geometry!.parameters.widthMm, 48);
  for (const id of ['SC-10111', 'SC-10112', 'SC-10113', 'SC-10114', 'SC-10115'])
    near(find(id).geometry!.parameters.angleDeg, 11.25);
  near(find('SC-10016').geometry!.parameters.angleDeg, 22.5);
});
check('Models preserve stored path endpoints and lane ordering', () => {
  for (const p of pack.pieces.filter(p => p.geometry && p.geometry.status !== 'approximate')) {
    assert.deepEqual(p.geometry!.derived, G.derive(p.geometry!.parameters));
    const g = p.geometry!.derived;
    g.lanePaths.forEach((l, i) => {
      assert.deepEqual(g.connectors[0].lanes[i].position, l.start);
      assert.deepEqual(g.connectors[1].lanes[i].position, l.end);
    });
  }
});
check('Special pieces and accessories cannot claim complete route geometry or physical fit', () => {
  for (const p of pack.pieces) {
    assert.equal(p.capabilities.exactFit, false);
    if (!p.geometry) {
      assert.equal(p.capabilities.nominalSnap, false);
      assert.equal(p.capabilities.nominalBorderFit, false);
      assert.equal(p.capabilities.nominalLaneLength, false);
    }
    if (p.category === 'Accessories') assert.equal(p.physicalTrackPieces, 0);
  }
  for (const id of ['SC-10002', 'SC-10011', 'SC-10017', 'SC-10018', 'SC-10019'])
    assert.equal(find(id).geometry!.status, 'approximate');
  assert.equal(find('SC-10019').physicalTrackPieces, null);
  assert.equal(find('SC-10017').mirror.mode, 'forbidden');
});
check('Mixed retail packs, physical sections and unknown quantities remain distinct', () => {
  const get = (sku: string) => pack.products.find(p => p.sku === sku)!;
  assert.deepEqual(
    get('SC-10117').contents.map(c => c.quantity),
    [3, 3]
  );
  for (const id of ['SC-10120', 'SC-10121', 'SC-10122'])
    assert.deepEqual(
      get(id).contents.map(c => c.quantity),
      [5, 5]
    );
  assert.deepEqual(
    get('SC-10118').contents.map(c => c.quantity),
    [15, 5]
  );
  assert.deepEqual(
    get('SC-10118BP').contents.map(c => c.quantity),
    [400, 100]
  );
  assert.equal(get('SC-10001').contents[0].quantity, null);
  assert.equal(get('SC-10011').contents[0].quantity, 2);
  assert.equal(find('SC-10017').physicalTrackPieces, 2);
});
check('Grey standard artwork does not inherit coloured kerbs or centre dashes', () => {
  for (const p of pack.pieces.filter(p => p.geometry && p.geometry.status !== 'approximate')) {
    const svg = fs.readFileSync(path.join(root, p.asset), 'utf8');
    assert.ok(svg.includes('sa-grain'));
    assert.ok(!svg.includes('stroke-dasharray'));
    assert.ok(!svg.includes('url(#grain)'));
  }
  assert.equal(find('SC-10005').category, 'Straights');
  assert.equal(find('SC-10105').category, 'Curve borders');
  assert.ok(pack.sourceIssues.length >= 4);
});
fs.writeFileSync(
  path.join(root, 'validation.json'),
  JSON.stringify(
    {
      date: '2026-10-29',
      checks,
      limits:
        'Catalogue consistency and nominal mathematics only. Curve border widths, special routes and connector/auxiliary footprints remain unverified.',
    },
    null,
    2
  )
);
console.log(`${checks.length} checks passed`);
