import type { CheckResult, TrackPack } from './pack-types.d.ts';
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict'),
  G: typeof import('./geometry.ts') = require('./geometry.ts');
const root = path.resolve(__dirname, '../policar'),
  pack: TrackPack = JSON.parse(fs.readFileSync(path.join(root, 'pack.json'))),
  checks: CheckResult[] = [];
// a, b: values read from the pack; a missing one gives NaN, which fails the check.
const near = (a: number | undefined, b: number | undefined) => assert.ok(Math.abs(a! - b!) < 1e-5, `${a} != ${b}`),
  find = (id: string) => pack.pieces.find(p => p.id === 'policar:' + id)!;
function check(name: string, fn: () => void) {
  fn();
  checks.push({ name, result: 'passed' });
}
check('Catalogue identities, assets, source references and purchase contents resolve', () => {
  const ids = new Set(pack.pieces.map(p => p.id)),
    sources = new Set(pack.sources.map(s => s.id));
  assert.equal(ids.size, 43);
  assert.equal(pack.products.length, 43);
  assert.equal(new Set(pack.products.map(p => p.sku)).size, 43);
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
      assert.ok(Number.isInteger(c.quantity) && c.quantity! > 0);
    }
  }
});
check('Published road dimensions and five nested radius families are retained', () => {
  const curves = ['P009', 'P014', 'P044', 'P045', 'P077'].map(id => find(id).geometry!.parameters);
  assert.deepEqual(
    curves.map(p => p.innerRadiusMm),
    [89.5, 268.5, 447.5, 626.5, 805.5]
  );
  for (let i = 0; i < 4; i++) near(curves[i].innerRadiusMm! + curves[i].widthMm!, curves[i + 1].innerRadiusMm);
  for (const [id, L] of [
    ['P008', 358],
    ['P023', 179],
    ['P024', 61.4],
  ] as [string, number][]) {
    near(find(id).geometry!.parameters.lengthMm, L);
    near(find(id).geometry!.parameters.widthMm, 179);
  }
  for (const id of ['P091', 'P092']) {
    const p = find(id);
    near(p.geometry!.parameters.widthMm, 89.5);
    assert.equal(p.geometry!.derived.lanePaths.length, 1);
  }
});
check('Road width and configured slot spacing are independent, including inter-module gap', () => {
  const p = find('P014').geometry!.parameters,
    g = G.derive(p),
    h = G.derive({ ...p, laneSpacingMm: 92 });
  assert.equal(g.outlineSvgPath, h.outlineSvgPath);
  near(
    (h.lanePaths[1].segments[0] as SF.ArcSegment).radiusMm - (h.lanePaths[0].segments[0] as SF.ArcSegment).radiusMm,
    92
  );
  const a = find('P014').geometry!.derived.lanePaths[1],
    b = find('P044').geometry!.derived.lanePaths[0];
  near((b.segments[0] as SF.ArcSegment).radiusMm - (a.segments[0] as SF.ArcSegment).radiusMm, 89);
});
check('Complete circular lane length difference equals 2 pi times slot spacing', () => {
  for (const p of pack.pieces.filter(p => p.geometry?.template === 'curve')) {
    const l = p.geometry!.derived.lanePaths;
    near(((l[1].lengthMm - l[0].lengthMm) * 360) / p.geometry!.parameters.angleDeg!, 2 * Math.PI * 90);
  }
});
check('Border attachment faces meet the published road edges and add 60 mm', () => {
  for (const p of pack.pieces.filter(p => p.capabilities.nominalBorderFit)) {
    const g = p.geometry!.parameters;
    near(g.widthMm, 60);
    assert.equal(p.geometry!.derived.lanePaths.length, 0);
    assert.equal(p.capabilities.nominalLaneLength, false);
    if (g.type === 'curve-border') {
      const a = p.attachment!;
      near(g.side === 'inner' ? g.innerRadiusMm! + g.widthMm : g.innerRadiusMm, a.radiusMm);
      near(a.angleDeg, g.angleDeg);
    }
  }
  assert.equal(pack.pieces.filter(p => p.capabilities.nominalBorderFit).length, 11);
});
check('All stored models agree with derived endpoints and connector lane ordering', () => {
  for (const p of pack.pieces.filter(p => p.geometry && p.geometry.status !== 'approximate')) {
    assert.deepEqual(p.geometry!.derived, G.derive(p.geometry!.parameters));
    const g = p.geometry!.derived;
    g.lanePaths.forEach((l, i) => {
      assert.deepEqual(g.connectors[0].lanes[i].position, l.start);
      assert.deepEqual(g.connectors[1].lanes[i].position, l.end);
    });
  }
});
check('Conflicted border, special pieces and hardware cannot claim measured fit or route length', () => {
  assert.equal(find('P058').geometry!.status, 'approximate');
  assert.deepEqual(
    find('P058').conflicts![0].values.map(v => v.value),
    [11.25, 22.5]
  );
  for (const p of pack.pieces) {
    assert.equal(p.capabilities.exactFit, false);
    if (!p.geometry) {
      assert.equal(p.capabilities.nominalSnap, false);
      assert.equal(p.capabilities.nominalBorderFit, false);
      assert.equal(p.capabilities.nominalLaneLength, false);
    }
  }
  for (const id of ['P006', 'P046', 'P027', 'P090', 'P015', 'P016', 'P096', 'P097', 'P098'])
    assert.equal(find(id).geometry!.status, 'approximate');
});
check('Retail units, road sections and unverified assembly contents stay separate', () => {
  assert.equal(find('P010').physicalTrackPieces, 0);
  assert.equal(find('P010').physicalAccessoryPieces, null);
  assert.equal(find('P090').physicalTrackPieces, 2);
  assert.equal(pack.products.find(p => p.sku === 'P090-1')!.contents[0].quantity, 1);
  for (const id of ['P015', 'P016', 'P096', 'P097']) assert.equal(find(id).physicalTrackPieces, null);
  assert.equal(find('P090').mirror.mode, 'forbidden');
});
check('Policar artwork keeps black borders and plain roads without Carrera kerbs or centre dashes', () => {
  for (const p of pack.pieces.filter(p => p.geometry && p.geometry.status !== 'approximate')) {
    const s = fs.readFileSync(path.join(root, p.asset), 'utf8');
    assert.ok(s.includes('pc-grain'));
    assert.ok(!s.includes('stroke-dasharray'));
    assert.ok(!s.includes('url(#grain)'));
  }
});
fs.writeFileSync(
  path.join(root, 'validation.json'),
  JSON.stringify(
    {
      date: '2026-10-29',
      checks,
      limits:
        'Checks establish source-data consistency and nominal geometry, not manufacturing accuracy or unresolved accessory footprints.',
    },
    null,
    2
  )
);
console.log(`${checks.length} checks passed`);
