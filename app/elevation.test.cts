const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  F: typeof import('./core.ts') = require('./core.ts'),
  H = F.Elevation,
  I: typeof import('./integration.ts') = require('./integration.ts'),
  FF = F.FreeForm,
  R = F.Routed,
  CAD: typeof import('./cad-export.ts') = require('./cad-export.ts'),
  DL: typeof import('./design-library.ts') = require('./design-library.ts');
interface Issue {
  code: string;
  [key: string]: unknown;
}
const level = (start: number, end = start, thickness = 12, clearance = 50): SF.Elevation => ({
  version: 1,
  startMm: start,
  endMm: end,
  thicknessMm: thickness,
  clearanceMm: clearance,
});
const road = () =>
  F.validateDefinition({
    id: 'custom:road',
    name: 'Road',
    parameters: { type: 'straight', lengthMm: 1000, widthMm: 200, laneCount: 2, laneSpacingMm: 100 },
  });
// any: raw layout input; the tests also pass malformed pieces for the validator to reject
const raw = (defs: SF.Definitions, pieces: any[]) => ({
  format: 'slotforge.layout',
  version: 1,
  title: 'Height test',
  definitions: Object.values(defs),
  pieces,
});
function figure() {
  const profile = R.settings({ ...R.defaults, laneCount: 2, constructionMode: 'table' }),
    m = FF.empty(2),
    step = Math.PI / 4;
  m.closed = true;
  m.nodes = Array.from({ length: 8 }, (_, i) => {
    const t = i * step,
      v = [(3000 * Math.cos(t) * step) / 3, (3600 * Math.cos(2 * t) * step) / 3];
    return {
      id: 'n' + i,
      p: [3500 + 3000 * Math.sin(t), 2300 + 1800 * Math.sin(2 * t)],
      in: v.map(x => -x),
      out: v,
      mode: 'smooth',
      locked: false,
    };
  });
  return { m, profile };
}
const checks = (pieces: SF.PlacedPiece[], defs: SF.Definitions) => H.checks(pieces, defs, F);
test('Height settings reject malformed, out-of-range and future metadata without dropping it', () => {
  const d = road(),
    p = F.pose(d);
  for (const elevation of [
    null,
    {},
    level(NaN),
    level(Infinity),
    level(5001),
    { ...level(0), version: 2 },
    { ...level(0), thicknessMm: 0 },
    { ...level(0), clearanceMm: -1 },
    { ...level(0), future: true },
  ])
    assert.throws(() => F.validateLayout(raw({ [d.id]: d }, [{ ...p, elevation }])));
  assert.equal(F.validateLayout(raw({ [d.id]: d }, [p])).pieces[0].elevation, undefined);
});
test('All track families retain height metadata across layout, integration and library saves', () => {
  for (const type of ['straight', 'curve', 'straight-border', 'curve-border', 'scenery']) {
    const parameters =
        type === 'scenery'
          ? { type, lengthMm: 400, widthMm: 200 }
          : type.startsWith('straight')
            ? { type, lengthMm: 400, widthMm: 200, laneCount: 2, laneSpacingMm: 100, side: 'outer' }
            : { type, innerRadiusMm: 300, angleDeg: 45, widthMm: 200, laneCount: 2, laneSpacingMm: 100, side: 'outer' },
      d = F.validateDefinition({ id: 'custom:' + type, name: type, parameters }),
      p = { ...F.pose(d), elevation: level(20, 80) },
      out = I.prepare(raw({ [d.id]: d }, [p]));
    // Trackside items are new in draft.16, which also carries heights.
    assert.equal(out.integration.contractVersion, type === 'scenery' ? I.PIECES_CONTRACT : I.ELEVATION_CONTRACT);
    assert.deepEqual(I.importLayout(out).pieces[0].elevation, p.elevation);
    assert.doesNotThrow(() => DL.prepare(out, 'Saved heights'));
  }
});
test('Crossed track surfaces subtract the upper deck and compare against required clearance', () => {
  const d = road(),
    defs = { [d.id]: d },
    a = { ...F.pose(d), id: 'a' },
    b = { ...F.pose(d, 600, -400), id: 'b', angle: 90, elevation: level(100) };
  let issue = checks([a, b], defs).find(i => i.code === 'overpass');
  assert.equal(issue!.gapMm, 88);
  b.elevation = level(60);
  issue = checks([a, b], defs).find(i => i.code === 'height-clearance');
  assert.equal(issue!.gapMm, 48);
  b.elevation = level(100, 100, 60);
  assert.equal(checks([a, b], defs).find(i => i.code === 'height-clearance')!.gapMm, 40);
});
test('Clearance checks inspect the whole overlapping width, including sloping decks', () => {
  const d = road(),
    defs = { [d.id]: d },
    a = { ...F.pose(d), id: 'a' },
    b = { ...F.pose(d, 600, -400), id: 'b', angle: 90, elevation: level(0, 150) };
  const issue = checks([a, b], defs).find(i => i.code === 'height-clearance');
  assert.ok(issue);
  assert.ok(Math.abs(issue.gapMm! - 48) < 0.01);
});
test('Adjoining raised pieces require matching endpoint heights and shared edges are not crossings', () => {
  const d = road(),
    defs = { [d.id]: d },
    a = { ...F.pose(d), id: 'a', elevation: level(0, 100) },
    b = { ...F.pose(d, 1000, 0), id: 'b', elevation: level(100) };
  assert.equal(F.connections([a, b], defs).links.size, 2);
  assert.equal(checks([a, b], defs).length, 0);
  b.elevation = level(90);
  assert.equal(F.connections([a, b], defs).links.size, 0);
  assert.ok(checks([a, b], defs).some(i => i.code === 'height-join'));
});
test('Reflections and rotation preserve physical height endpoints', () => {
  const d = road(),
    p = { ...F.pose(d, 350, 80), angle: 45, flip: true, elevation: level(20, 120) },
    ports = F.ports(p, { [d.id]: d });
  assert.deepEqual(
    ports.map((p: { heightMm?: number }) => p.heightMm),
    [20, 120]
  );
  assert.deepEqual(F.repositionGroup([p], p, { ...p, angle: 90 })[0].elevation, p.elevation);
});
test('Figure eight becomes a valid circuit only when the bridge has enough clearance', () => {
  const { m, profile } = figure();
  let d: SF.PieceDefinition = FF.definition(m, profile);
  assert.equal(d.geometry.valid, false);
  assert.ok(d.geometry.issues.some((i: Issue) => i.code === 'crossing'));
  m.nodes[0].heightMm = 150;
  d = F.validateDefinition(FF.definition(m, profile));
  assert.equal(d.geometry.valid, true);
  assert.ok(d.geometry.warnings.some((i: Issue) => i.code === 'overpass'));
  const out = I.prepare(raw({ [d.id]: d }, [{ ...F.pose(d), id: 'loop' }]));
  assert.equal(out.track.laneCount, 2);
  assert.equal(out.integration.contractVersion, I.ELEVATION_CONTRACT);
  assert.deepEqual(I.importLayout(out).definitions[d.id].parameters.freeform, m);
  const cad = CAD.build(out);
  assert.ok(cad.messages.some(s => s.includes('XY projection')));
  assert.match(CAD.svg(out), /single flat board/);
  assert.match(CAD.dxf(out), /XY PROJECTION/);
  m.nodes[0].heightMm = 30;
  assert.equal(FF.definition(m, profile).geometry.valid, false);
});
test('FreeForm heights cannot bypass inner folds, tight clearance or malformed height data', () => {
  const { m, profile } = figure();
  m.nodes[0].heightMm = 150;
  m.elevation = level(0, 0, 120, 100);
  assert.equal(FF.definition(m, profile).geometry.valid, false);
  delete m.elevation;
  // any: deliberately malformed heights, to test the validator
  for (const value of [NaN, Infinity, '100', null] as any[]) {
    m.nodes[0].heightMm = value;
    assert.throws(() => FF.definition(m, profile));
  }
  const small = FF.oval(R.settings({ ...profile, laneCount: 8 }));
  small.nodes = small.nodes.map(n => ({
    ...n,
    heightMm: 1000,
    p: n.p.map(v => v * 0.1),
    in: n.in.map(v => v * 0.1),
    out: n.out.map(v => v * 0.1),
  }));
  assert.equal(FF.definition(small, R.settings({ ...profile, laneCount: 8 })).geometry.valid, false);
});
test('Splitting a FreeForm span preserves its height function and closed bridge routes', () => {
  const { m, profile } = figure();
  m.nodes[0].heightMm = 150;
  const a = FF.definition(m, profile),
    split = FF.split(m, 0, 0.4),
    b = FF.definition(split.model, profile);
  assert.equal(split.model.nodes[1].heightMm, 90);
  assert.equal(b.geometry.valid, true);
  const at = (nodes: { heightMm?: number }[], i: number, t: number) =>
    (nodes[i].heightMm || 0) * (1 - t) + (nodes[(i + 1) % nodes.length].heightMm || 0) * t;
  for (const t of [0.1, 0.4, 0.8])
    assert.ok(
      Math.abs(at(m.nodes, 0, t) - at(split.model.nodes, t <= 0.4 ? 0 : 1, t <= 0.4 ? t / 0.4 : (t - 0.4) / 0.6)) < 1e-9
    );
  assert.deepEqual(
    I.prepare(raw({ [a.id]: a }, [{ ...F.pose(a), id: 'loop' }])).track.lanes.map(l => l.id),
    I.prepare(raw({ [b.id]: b }, [{ ...F.pose(b), id: 'loop' }])).track.lanes.map(l => l.id)
  );
});
test('Height configuration is part of design revision, not physical lane identity', () => {
  const d = road(),
    a = { ...F.pose(d), id: 'a' },
    before = I.prepare(raw({ [d.id]: d }, [a])),
    after = I.prepare({ ...raw({ [d.id]: d }, [{ ...a, elevation: level(100) }]), design: before.design });
  assert.notEqual(before.design.revision, after.design.revision);
  assert.throws(() => I.prepare({ ...after, integration: { contractVersion: '99.0.0' } }));
});
test('Generated borders inherit split ramp heights without becoming false bridge overlaps', () => {
  const d = road(),
    b = F.validateDefinition({
      id: 'custom:border',
      name: 'Border',
      family: d.family,
      parameters: { type: 'straight-border', lengthMm: 500, widthMm: 50, side: 'outer' },
    }),
    defs = { [d.id]: d, [b.id]: b },
    p = { ...F.pose(d), elevation: level(0, 100) },
    plan = F.planBorders([p], [p], defs, ['outer']);
  assert.equal(plan.added.length, 2);
  assert.deepEqual(
    plan.added.map(p => [p.elevation!.startMm, p.elevation!.endMm]),
    [
      [0, 50],
      [50, 100],
    ]
  );
  assert.equal(checks([p, ...plan.added], defs).filter(i => i.code === 'height-clearance').length, 0);
});
test('FreeForm bridge markers follow the placement transform and invalid crossing drafts keep visible slots', () => {
  const { m, profile } = figure(),
    flat = FF.definition(m, profile);
  assert.equal(flat.geometry.valid, false);
  assert.match(FF.draw(flat), /#d24e4e/);
  assert.ok(flat.geometry.previewLanes.length);
  m.nodes[0].heightMm = 150;
  const d = FF.definition(m, profile),
    p = { ...F.pose(d, 100, 200), angle: 45, flip: true },
    issue = checks([p], { [d.id]: d }).find(i => i.code === 'overpass');
  assert.deepEqual(issue!.point, F.point(d.geometry.warnings.find(i => i.code === 'overpass')!.point!, p));
});
