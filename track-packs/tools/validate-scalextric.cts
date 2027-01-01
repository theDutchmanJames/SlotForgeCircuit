import type { CheckResult, TrackPack } from './pack-types.d.ts';
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict'),
  G: typeof import('./geometry.ts') = require('./geometry.ts');
const root = path.resolve(__dirname, '../scalextric-sport-digital'),
  pack: TrackPack = JSON.parse(fs.readFileSync(path.join(root, 'pack.json'))),
  checks: CheckResult[] = [];
// a, b: values read from the pack; a missing one gives NaN, which fails the check.
const near = (a: number | undefined, b: number | undefined) => assert.ok(Math.abs(a! - b!) < 1e-5, `${a} != ${b}`);
function check(name: string, fn: () => void) {
  fn();
  checks.push({ name, result: 'passed' });
}
const find = (id: string) => pack.pieces.find(p => p.id === 'scalextric:' + id)!;
check('All catalogue assets and source references resolve', () => {
  const ids = new Set(pack.pieces.map(p => p.id)),
    sources = new Set(pack.sources.map(s => s.id));
  assert.equal(ids.size, pack.pieces.length);
  assert.equal(new Set(pack.products.map(p => p.sku)).size, pack.products.length);
  for (const p of pack.pieces) {
    assert.ok(fs.existsSync(path.join(root, p.asset)));
    p.evidence.sources.forEach(s => assert.ok(sources.has(s)));
    if (p.mirror.mode === 'counterpart') {
      const q = pack.pieces.find(q => q.id === p.mirror.pieceId);
      assert.ok(q);
      assert.equal(q!.mirror.pieceId, p.id);
    }
  }
  for (const p of pack.products) {
    p.sourceIds!.forEach(s => assert.ok(sources.has(s)));
    for (const c of p.contents) {
      if (c.pieceId) assert.ok(ids.has(c.pieceId));
      assert.ok(c.quantity === null || (Number.isInteger(c.quantity) && c.quantity > 0));
    }
  }
});
check('Nominal radial families nest with no gap', () => {
  const curves = ['C8202', 'C8206', 'C8204', 'C8235'].map(id => find(id).geometry!.parameters);
  for (let i = 0; i < 3; i++) near(curves[i].innerRadiusMm! + curves[i].widthMm!, curves[i + 1].innerRadiusMm);
  assert.deepEqual(
    curves.map(p => p.innerRadiusMm! + p.widthMm),
    [214, 370, 526, 682]
  );
});
check('Full-circle lane length difference follows configured slot spacing', () => {
  for (const p of pack.pieces.filter(p => p.geometry?.template === 'curve' && p.geometry.status !== 'approximate')) {
    const g = p.geometry!.derived,
      a = p.geometry!.parameters.angleDeg!;
    near(((g.lanePaths[1].lengthMm - g.lanePaths[0].lengthMm) * 360) / a, 2 * Math.PI * 78);
  }
});
check('Road width and lane spacing remain independent', () => {
  const p = find('C8206').geometry!.parameters,
    g = G.derive(p),
    h = G.derive({ ...p, laneSpacingMm: 80 });
  assert.equal(g.outlineSvgPath, h.outlineSvgPath);
  near(
    (h.lanePaths[1].segments[0] as SF.ArcSegment).radiusMm - (h.lanePaths[0].segments[0] as SF.ArcSegment).radiusMm,
    80
  );
});
check('Stored models and connector positions match generated paths', () => {
  for (const p of pack.pieces.filter(p => p.geometry && p.geometry.status !== 'approximate')) {
    assert.deepEqual(p.geometry!.derived, G.derive(p.geometry!.parameters));
    const g = p.geometry!.derived;
    g.lanePaths.forEach((l, i) => {
      assert.deepEqual(g.connectors[0].lanes[i].position, l.start);
      assert.deepEqual(g.connectors[1].lanes[i].position, l.end);
    });
  }
});
check('Unmeasured specials and borders cannot claim snapping or lane lengths', () => {
  for (const p of pack.pieces) {
    assert.equal(p.capabilities.exactFit, false);
    if (!p.geometry) {
      assert.equal(p.capabilities.nominalSnap, false);
      assert.equal(p.capabilities.nominalLaneLength, false);
    }
  }
  for (const id of ['C8201', 'C8203', 'C7036', 'C8295', 'C8210'])
    assert.equal(find(id).geometry!.status, 'approximate');
});
check('Published lengths and unresolved quantities are preserved', () => {
  near(find('C8200').geometry!.parameters.lengthMm, 87);
  near(find('C8205').geometry!.parameters.lengthMm, 350);
  for (const id of ['C7014', 'C7015']) {
    // Two roads, four borders and three barriers in one box.
    for (const end of ['entry', 'exit']) assert.equal(find(id + '-' + end).physicalTrackPieces, 1);
    const contents = pack.products.find(p => p.sku === id)!.contents;
    assert.deepEqual(
      contents.map(c => c.quantity),
      [1, 1, 4, 3]
    );
  }
  assert.equal(pack.products.find(p => p.sku === 'C8295')!.contents[0].quantity, null);
});
check('Ordinary Scalextric artwork does not inherit Carrera centre dashes', () => {
  for (const p of pack.pieces.filter(p => p.geometry && p.geometry.status !== 'approximate')) {
    const svg = fs.readFileSync(path.join(root, p.asset), 'utf8');
    assert.ok(!svg.includes('stroke-dasharray'));
    assert.ok(!svg.includes('url(#grain)'));
  }
});
fs.writeFileSync(
  path.join(root, 'validation.json'),
  JSON.stringify(
    {
      date: '2026-10-29',
      checks,
      limits: 'Checks establish catalogue consistency and nominal mathematics, not manufacturing accuracy.',
    },
    null,
    2
  )
);
console.log(`${checks.length} checks passed`);
