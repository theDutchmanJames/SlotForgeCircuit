import type { TrackPack } from './pack-types.d.ts';
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict'),
  G: typeof import('./geometry.ts') = require('./geometry.ts'),
  { SYSTEMS }: typeof import('./more-systems.ts') = require('./more-systems.ts');
for (const dir of [
  'afx-racing',
  'carrera-go',
  'carrera-hybrid',
  'fleischmann-auto-rallye',
  'polistil',
  'scx-compact',
  ...SYSTEMS.map(s => s.id),
]) {
  const root = path.resolve(__dirname, '..', dir),
    p: TrackPack = JSON.parse(fs.readFileSync(path.join(root, 'pack.json'))),
    ids = new Set();
  assert.equal(p.units, 'mm');
  assert.ok(p.modelScale);
  for (const d of p.pieces) {
    assert.ok(!ids.has(d.id));
    ids.add(d.id);
    assert.ok(fs.existsSync(path.join(root, d.asset)));
    assert.ok(d.evidence.sources.every(id => p.sources.some(s => s.id === id)));
    if (d.geometry) {
      assert.deepEqual(JSON.parse(JSON.stringify(G.derive(d.geometry.parameters))), d.geometry.derived);
      assert.equal(d.capabilities.nominalSnap, d.geometry.derived.connectors.length > 0);
    } else assert.equal(d.capabilities.nominalLaneLength, false);
    if (p.trackSystem === 'slotless') {
      assert.equal(d.geometry!.status, 'approximate');
      assert.equal(d.mirror.mode, 'forbidden');
    }
  }
  for (const product of p.products)
    for (const d of product.contents) {
      assert.ok(ids.has(d.pieceId));
      assert.ok(Number.isInteger(d.quantity) && d.quantity! > 0);
    }
  const result = {
    status: 'passed',
    drawingCount: p.pieces.length,
    nominalRoadModels: p.pieces.filter(d => d.geometry && d.geometry.status !== 'approximate').length,
    referenceDrawings: p.pieces.filter(d => !d.geometry).length,
    checks: [
      'Unique piece IDs and existing SVG assets',
      'Evidence references resolve',
      'Re-derived nominal geometry matches stored geometry',
      'Retail contents refer to existing pieces with positive whole quantities',
      'Slotless references supply no slot model or reflection',
    ],
    regressionCommand: 'node --test app/additional-packs.test.cts',
    limitations: p.outstanding,
  };
  fs.writeFileSync(path.join(root, 'validation.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(
    dir + ': ' + result.drawingCount + ' drawings, ' + result.nominalRoadModels + ' road models, validation passed'
  );
}
