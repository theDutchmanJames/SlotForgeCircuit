import type { CheckResult, TrackPack } from './pack-types.d.ts';
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../scx'),
  pack: TrackPack = JSON.parse(fs.readFileSync(path.join(root, 'pack.json'))),
  checks: CheckResult[] = [];
const find = (id: string) => pack.pieces.find(p => p.id === 'scx:' + id)!,
  product = (id: string) => pack.products.find(p => p.sku === id)!;
function check(name: string, fn: () => void) {
  fn();
  checks.push({ name, result: 'passed' });
}
check('Piece, asset, source and retail references resolve without duplicate identities', () => {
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
    p.contents.forEach(c => {
      assert.ok(ids.has(c.pieceId!));
      assert.ok(c.quantity === null || (Number.isInteger(c.quantity) && c.quantity > 0));
    });
  }
});
check('Unverified drawings cannot enter snapping, border-fit or lane-length calculations', () => {
  assert.equal(pack.defaults.trackWidthMm, null);
  assert.equal(pack.defaults.laneSpacingMm, null);
  for (const p of pack.pieces) {
    assert.equal(p.geometry, null);
    assert.equal(p.preview.units, 'illustrative-coordinate-units');
    for (const name of ['nominalSnap', 'nominalBorderFit', 'nominalLaneLength', 'exactFit'])
      assert.equal(p.capabilities[name], false);
    assert.ok(p.preview.bounds.every(Number.isFinite));
    assert.ok(p.preview.bounds[2] > 0 && p.preview.bounds[3] > 0);
  }
});
check('Short-straight conflict and community closing/quarter distinction remain explicit', () => {
  const p = find('U10323X200');
  assert.deepEqual(
    p.conflicts![0].values.map(v => v.value),
    [80, 90]
  );
  assert.equal(p.conflicts![0].resolution, null);
  assert.equal(p.publishedDimensions!.status, 'conflicting-catalogue-labels');
  assert.equal(pack.communityMeasurements!.straightLengthsMm!.closing, 80);
  assert.equal(pack.communityMeasurements!.straightLengthsMm!.quarter, 90);
});
check('Curve angles have provenance, approximate diameters are never treated as slot radii', () => {
  for (const [id, a] of [
    ['U10301X200', 45],
    ['U10296X200', 45],
    ['U10322X200', 22.5],
    ['U10401X100', 22.5],
  ] as [string, number][]) {
    assert.equal(find(id).publishedDimensions!.angleDeg, a);
    assert.equal(find(id).publishedDimensions!.innerRadiusMm, null);
    assert.equal(find(id).publishedDimensions!.outerRadiusMm, null);
  }
  assert.ok(find('U10296X200').evidence.sources.includes('scx-2024'));
  assert.ok(find('U10401X100').evidence.sources.includes('community-thread'));
  assert.equal(pack.communityMeasurements!.derivedSemicircleDiametersMm!.R2, 781.05);
});
check('Advance-only hardware and analogue-only legacy adapter retain system boundaries', () => {
  for (const p of pack.pieces.filter(p => p.manufacturerSku.startsWith('E')))
    assert.deepEqual(p.systems, ['scx-advance']);
  assert.deepEqual(find('U10364X200').systems, ['scx-classic-original-analogue']);
  assert.deepEqual(find('U10364X200').endpointSystems, ['scx-universal-grey', 'scx-legacy-black']);
  assert.deepEqual(find('U10360X400').systems, ['scx-classic-original-analogue']);
  for (const p of pack.pieces) assert.ok(p.systems.every(s => s.startsWith('scx-')));
  assert.equal(find('E10288X200').mirror.mode, 'forbidden');
});
check('Retail quantities are separate from cartons and unresolved assembly inventories', () => {
  assert.equal(product('U10401X100').contents[0].quantity, 8);
  assert.equal(product('U10295X200').contents[0].quantity, 6);
  assert.equal(product('U10399X200').contents[0].quantity, 4);
  assert.equal(product('U10327X200').contents[0].quantity, null);
  assert.equal(product('U10474X200').contents[0].quantity, null);
  assert.equal(product('U10325X200').contents[0].quantity, null);
  assert.equal(find('E10291X200').physicalTrackPieces, null);
  assert.equal(find('U10537X100').physicalTrackPieces, null);
  assert.equal(find('U10295X200').physicalTrackPieces, 0);
  assert.equal(find('U10591X100').physicalTrackPieces, 0);
});
check('Provisional R4 artwork and elevation views cannot masquerade as measured footprints', () => {
  assert.equal(find('U10474X200').preview.status, 'provisional-family-illustration');
  assert.equal(find('U10474X200').evidence.appearance, 'family-based-provisional');
  for (const id of ['U10590X100', 'A10593X100', 'U10295X200'])
    assert.equal(find(id).preview.representation, 'front-elevation-identification');
});
check('SCX surface differs from other brands and plain roads carry no centreline markings', () => {
  for (const id of [
    'U10297X200',
    'U10298X200',
    'U10323X200',
    'U10399X200',
    'U10301X200',
    'U10296X200',
    'U10322X200',
    'U10401X100',
  ]) {
    const svg = fs.readFileSync(path.join(root, find(id).asset), 'utf8');
    assert.ok(svg.includes('scx-grain'));
    assert.ok(!svg.includes('stroke-dasharray'));
    assert.ok(!svg.includes('ninco-grain'));
  }
  const passive = fs.readFileSync(path.join(root, find('U10475X200').asset), 'utf8'),
    digital = fs.readFileSync(path.join(root, find('E10288X200').asset), 'utf8');
  assert.ok(digital.length > passive.length);
});
fs.writeFileSync(
  path.join(root, 'validation.json'),
  JSON.stringify(
    {
      date: '2026-10-29',
      checks,
      limits:
        'Catalogue and uncertainty consistency only. No verified modern SCX physical geometry, nesting or total lane-length model. Artwork requires separate visual review.',
    },
    null,
    2
  )
);
console.log(`${checks.length} checks passed`);
