const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  fs: typeof import('node:fs') = require('node:fs'),
  path: typeof import('node:path') = require('node:path'),
  vm: typeof import('node:vm') = require('node:vm'),
  F: typeof import('./core.ts') = require('./core.ts'),
  I: typeof import('./integration.ts') = require('./integration.ts'),
  D: typeof import('./track-drawing.ts') = require('./track-drawing.ts');
/** A pack.json file as read from disk: checked by these tests, so its fields are loose. */
// any: pack.json read from disk
type PackFile = Record<string, any> & { pieces: Record<string, any>[]; sources: { id: string }[] };
const dirs = ['afx-racing', 'carrera-go', 'carrera-hybrid', 'fleischmann-auto-rallye', 'polistil'],
  // JSON.parse reads the Buffer as text
  packs: PackFile[] = dirs.map(dir =>
    JSON.parse(fs.readFileSync(path.join(__dirname, '../track-packs', dir, 'pack.json')) as unknown as string)
  );
const def = (pack: PackFile, code: string) => {
  const d = pack.pieces.find(p => p.id === pack.id.slice(10) + ':' + code);
  return F.validateDefinition({
    id: d!.id,
    name: d!.name,
    sku: d!.manufacturerSku,
    family: pack.id,
    pack: pack.title,
    color: pack.visualStyle.road,
    status: 'nominal',
    parameters: d!.geometry.parameters,
    mirror: true,
  });
};
/** Deep equality, with numbers equal to within 1e-6. */
function near(a: unknown, b: unknown, at = ''): void {
  if (typeof a === 'number' && typeof b === 'number') {
    assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), `${at}: ${a} != ${b}`);
    return;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), at);
    for (const k of Object.keys(a))
      near((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], at + '.' + k);
    return;
  }
  assert.equal(a, b, at);
}
test('New pack catalogue bundles five distinct systems, scales, sources and loadable artwork', () => {
  // any: the vm sandbox fills this in
  const window: Record<string, any> = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'catalogue.js'), 'utf8'), { window });
  assert.equal(window.TRACK_PACKS.length, 11);
  for (const [i, p] of packs.entries()) {
    assert.equal(p.units, 'mm');
    assert.ok(p.modelScale);
    const bundled = window.TRACK_PACKS.find((x: PackFile) => x.id === p.id);
    assert.equal(bundled.modelScale, p.modelScale);
    assert.equal(bundled.trackSystem, p.trackSystem);
    assert.equal(bundled.pieces.length, p.pieces.length);
    // Hybrid curves are left- or right-handed pieces: never reflected into one another.
    if (p.trackSystem === 'slotless') assert.ok(bundled.pieces.every((d: SF.PieceDefinition) => d.mirror === false));
    const ids = new Set(p.pieces.map(x => x.id));
    assert.equal(ids.size, p.pieces.length);
    for (const piece of p.pieces) {
      const file = path.join(__dirname, '../track-packs', dirs[i], piece.asset),
        svg = fs.readFileSync(file, 'utf8');
      assert.match(svg, /<svg/);
      assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
      assert.ok(piece.evidence.sources.every((id: string) => p.sources.some(s => s.id === id)));
      // Equal to a millionth of a millimetre: maths libraries round curved lanes a little differently per system.
      if (piece.geometry)
        near(JSON.parse(JSON.stringify(F.G.derive(piece.geometry.parameters))), piece.geometry.derived);
    }
    for (const product of p.products)
      for (const c of product.contents) {
        assert.ok(ids.has(c.pieceId));
        assert.ok(c.quantity > 0);
      }
  }
});
test('HO inches convert exactly; AFX spacing is 1.375 inches, separate from Tyco spacing', () => {
  const p = packs[0],
    s = def(p, '70600'),
    c = def(p, '70611');
  assert.equal(s.parameters.lengthMm, 381);
  assert.equal(s.parameters.widthMm, 76.2);
  assert.equal(s.parameters.laneSpacingMm, 34.925);
  assert.ok(Math.abs(c.parameters.innerRadiusMm! - 76.2) < 1e-9);
  assert.ok(Math.abs(c.parameters.innerRadiusMm! + c.parameters.widthMm - 152.4) < 1e-9);
  assert.match(p.sourceIssues[0].detail, /Vintage Aurora/);
});
test('GO and Fleischmann nested road radii meet exactly; slot offsets retain documented assumptions', () => {
  for (const [pack, codes, spacing] of [
    [packs[1], ['61611', '61617'], 60],
    [packs[3], ['3110', '3111', '3112'], 90],
  ] as [PackFile, string[], number][]) {
    let previous: SF.PieceParameters;
    for (const code of codes) {
      const d = def(pack, code),
        p = d.parameters;
      if (previous!) assert.equal(previous.innerRadiusMm! + previous.widthMm, p.innerRadiusMm);
      assert.equal(p.laneSpacingMm, spacing);
      assert.equal(d.geometry.lanePaths.length, 2);
      previous = p;
    }
  }
  assert.equal(def(packs[1], '61658-100').parameters.lengthMm, 100);
  assert.equal(def(packs[1], '61658-114').parameters.lengthMm, 114);
  assert.match(packs[3].sourceIssues[0].detail, /assumes/);
});
test('Each new slotted system closes, measures and exports without scaling physical dimensions', () => {
  for (const [pack, straight, curve] of [
    [packs[0], '70600', '70611'],
    [packs[1], '61602', '61611'],
    [packs[3], '3100', '3110'],
  ] as [PackFile, string, string][]) {
    const s = def(pack, straight),
      c = def(pack, curve),
      defs = { [s.id]: s, [c.id]: c },
      items: SF.PlacedPiece[] = [];
    for (const d of [s, ...Array(4).fill(c), s, ...Array(4).fill(c)]) {
      let p = F.pose(d);
      if (items.length) p = F.join(p, d, 0, F.ports(items.at(-1)!, defs)[1]);
      items.push(p);
    }
    const net = F.routes(items, defs);
    assert.equal(net.closed, true, pack.title);
    const expected = c.geometry.lanePaths
        .map(l => 2 * s.parameters.lengthMm! + 2 * Math.PI * (l.segments[0] as SF.ArcSegment).radiusMm)
        .sort((a, b) => a - b),
      actual = net.routes.map(r => r.lengthMm).sort((a, b) => a - b);
    expected.forEach((n, i) => assert.ok(Math.abs(actual[i] - n) < 1e-6));
    const raw = I.prepare({
      format: 'slotforge.layout',
      version: 1,
      title: pack.title,
      pieces: items,
      definitions: [s, c],
    });
    assert.equal(raw.units, 'mm');
    assert.equal(raw.track.laneCount, 2);
    assert.deepEqual(I.prepare(raw).track, raw.track);
    assert.deepEqual(raw.definitions[0].parameters, s.parameters);
  }
});
test('Polistil: a figure eight closes, a published layout has its real lap length, and curves nest', () => {
  const pack = packs[4],
    [A8, A9, A43, A14, A44, A16] = ['A8', 'A9', 'A43', 'A14', 'A44', 'A16'].map(code => def(pack, code)),
    defs = Object.fromEntries([A8, A9, A43, A14, A44, A16].map(d => [d.id, d]));
  // Lays pieces end to end; 'L' lays a curve from its other end, so it turns left.
  const lay = (steps: [SF.PieceDefinition, number, 'L'?][]) => {
    const items: SF.PlacedPiece[] = [];
    let out = 1;
    for (const [d, count, left] of steps)
      for (let i = 0; i < count; i++) {
        let p = F.pose(d);
        const end = left ? 1 : 0;
        if (items.length) p = F.join(p, d, end, F.ports(items.at(-1)!, defs)[out]);
        out = 1 - end;
        items.push(p);
      }
    return F.routes(items, defs);
  };
  const mean = (net: ReturnType<typeof lay>) => net.routes.reduce((n, r) => n + r.lengthMm, 0) / net.routes.length;
  const eight = lay([
    [A8, 3],
    [A9, 4],
    [A8, 3],
    [A9, 4, 'L'],
  ]);
  assert.equal(eight.closed, true, 'four 60° curves and three straights each way');
  // tCAD's "Otto" plan on policar.info: 14 straights, 5 flat and 3 banked curves, 6.38 m a lap.
  const otto = lay([
    [A8, 4],
    [A9, 1],
    [A8, 3],
    [A9, 4, 'L'],
    [A8, 7],
    [A16, 3],
  ]);
  assert.equal(otto.closed, true, 'Otto');
  assert.ok(Math.abs(mean(otto) - 6380) <= 5, String(mean(otto)));
  // Each size starts where the smaller one's outer edge ends.
  const inner = (d: SF.PieceDefinition) => d.parameters.innerRadiusMm!;
  for (const [a, b] of [
    [A9, A14],
    [A14, A44],
  ])
    assert.ok(Math.abs(inner(b) - inner(a) - 175) < 1e-6);
});
test('Different scale and brand connectors never snap together even if poses coincide', () => {
  const a = def(packs[0], '70600'),
    b = def(packs[1], '61602'),
    c = F.validateDefinition({ ...a, id: 'same-shape-other-system', family: b.family });
  const ap = F.pose(a),
    cp = F.pose(c);
  const defs = { [a.id]: a, [c.id]: c };
  assert.equal(F.compatible(F.ports(ap, defs)[1], F.ports(cp, defs)[0]), false);
  assert.equal(F.snap(cp, [ap], defs, 1000), null);
});
test('Hybrid roads are slotless pieces with one driving line, and keep their left and right hands', () => {
  const p = packs[2];
  assert.equal(p.modelScale, '1:50');
  assert.equal(p.defaults.laneSpacingMm, null);
  for (const piece of p.pieces) {
    assert.equal(piece.geometry.status, 'approximate');
    assert.equal(piece.capabilities.nominalSnap, true);
    const d = F.validateDefinition({ id: piece.id, name: piece.name, parameters: piece.geometry.parameters });
    assert.equal(d.geometry.lanePaths.length, 1, piece.name);
    assert.equal(d.geometry.connectors.length, 2, piece.name);
    assert.equal(piece.mirror.mode, 'forbidden');
  }
  for (const code of ['C', 'D', 'G', 'H']) assert.ok(p.pieces.some(x => x.id.endsWith(':' + code)));
  // A left curve turns left: its far end lies above the start (negative y).
  const end = (code: string) =>
    F.G.derive(p.pieces.find(x => x.id.endsWith(':' + code))!.geometry.parameters).connectors[1].position[1];
  assert.ok(end('C') < 0);
  assert.ok(end('D') > -250);
  const first = fs.readFileSync(path.join(__dirname, '../track-packs/carrera-hybrid/assets/B.svg'), 'utf8');
  assert.match(first, /#2477bb/);
  assert.match(first, /#da4149/);
  assert.doesNotMatch(first, /#c1c5c7/);
});
test('Builder artwork uses narrow plain AFX rails and brand-specific GO/Fleischmann markings', () => {
  const afx = D.body(def(packs[0], '70600')),
    go = D.body(def(packs[1], '61602')),
    fl = D.body(def(packs[3], '3100'));
  assert.match(afx, /stroke-width="4"/);
  assert.doesNotMatch(afx, /stroke-dasharray/);
  assert.match(go, /go-road/);
  assert.match(go, /15 11/);
  assert.doesNotMatch(go, /20 18/);
  assert.match(fl, /fleischmann-road/);
  assert.match(fl, /stroke-width="11"/);
});
