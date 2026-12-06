const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  F: typeof import('./core.ts') = require('./core.ts'),
  R: typeof import('./routed.ts') = require('./routed.ts'),
  C: typeof import('./routed-checks.ts') = require('./routed-checks.ts'),
  I: typeof import('./integration.ts') = require('./integration.ts'),
  X: typeof import('./track-exports.ts') = require('./track-exports.ts');
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.001, `${a} != ${b}`);
function oval(profile = {}) {
  const s = R.settings({ ...R.defaults, ...profile }),
    a = F.validateDefinition(R.definition(s, { type: 'straight', lengthMm: 1000 }, 'routed:straight')),
    b = F.validateDefinition(R.definition(s, { type: 'curve', slotRadiusMm: 300, angleDeg: 90 }, 'routed:corner')),
    defs = { [a.id]: a, [b.id]: b },
    items = [];
  let last;
  for (const d of [a, b, b, a, b, b]) {
    let p = F.pose(d);
    if (last) p = F.join(p, d, 0, F.ports(last, defs)[1]);
    items.push(p);
    last = p;
  }
  return { s, defs, items };
}
const raw = (m: ReturnType<typeof oval>) => ({
  format: 'slotforge.layout',
  version: 1,
  title: 'Routed test',
  definitions: Object.values(m.defs),
  pieces: m.items,
  workspace: {
    routed: R.workspace({ settings: m.s, display: 'slots' }),
    spaceGuide: { x: -500, y: -500, lengthMm: 4000, widthMm: 2500, locked: true, kind: 'table' },
  },
});
test('Circular conversion preserves angle, per-lane endpoints and asymmetric edges in either direction and routing type', () => {
  for (const mode of ['sections', 'table'])
    for (const flip of [false, true]) {
      const s = R.settings({
          ...R.defaults,
          constructionMode: mode,
          laneCount: 4,
          laneSpacingMm: 90,
          innerClearanceMm: 50,
          outerClearanceMm: 200,
          minRadiusMm: 50,
        }),
        shape = { type: 'curve', slotRadiusMm: 600, angleDeg: 45 },
        a = R.definition(s, shape, 'circle'),
        converted = R.flowingFromCurve(s, shape, flip),
        b = R.definition(s, converted.shape, 'flow'),
        defs = { circle: a, flow: b },
        p = { ...F.pose(a), flip },
        entry = F.ports(p, defs)[0],
        q = F.join({ ...F.pose(b), flip: converted.flip }, b, 0, { ...entry, angle: F.wrap(entry.angle + 180) });
      assert.equal(converted.flip, !flip);
      assert.equal(b.parameters.routed!.innerClearanceMm, 50);
      assert.equal(b.parameters.routed!.outerClearanceMm, 200);
      for (let i = 0; i < 4; i++) {
        close(F.dist(F.point(a.geometry.lanePaths[i].start, p), F.point(b.geometry.lanePaths[i].start, q)), 0);
        close(F.dist(F.point(a.geometry.lanePaths[i].end, p), F.point(b.geometry.lanePaths[i].end, q)), 0);
        assert.ok(Math.abs(a.geometry.lanePaths[i].lengthMm - b.geometry.lanePaths[i].lengthMm) < 0.03);
      }
      for (const fraction of [0, 1]) {
        const oldEdges = [
            F.G.pt(a.parameters.innerRadiusMm!, F.rad(45 * fraction)),
            F.G.pt(a.parameters.innerRadiusMm! + a.parameters.widthMm, F.rad(45 * fraction)),
          ],
          newEdges = R.Spline.crossSection(b.parameters, b.geometry, fraction);
        for (let i = 0; i < 2; i++) close(F.dist(F.point(oldEdges[i], p), F.point(newEdges[i], q)), 0);
      }
      close(F.wrap(F.ports(q, defs)[1].angle - F.ports(p, defs)[1].angle), 0);
    }
});
test('Tabletop edge clearance is advisory independently of the conductor footprint', () => {
  const profile = {
      ...R.defaults,
      constructionMode: 'table',
      innerClearanceMm: 10,
      outerClearanceMm: 10,
      slotWidthMm: 10,
      conductorGapMm: 15,
      conductorWidthMm: 20,
    },
    s = R.settings(profile),
    d = F.validateDefinition(R.definition(s, { type: 'straight', lengthMm: 500 }));
  assert.equal(d.parameters.widthMm, 180);
  assert.deepEqual(d.parameters.laneOffsetsMm, [40, 140]);
  assert.throws(() => R.settings({ ...profile, constructionMode: 'sections' }), /complete slot and conductor/);
});
test('An available-space guide cannot stand in for a physical routing table', () => {
  const d = R.definition({ ...R.defaults, constructionMode: 'table' }, { type: 'straight', lengthMm: 500 }),
    p = F.pose(d),
    defs = { [d.id]: d },
    guide = { x: -1000, y: 0, lengthMm: 3000, widthMm: 3000, locked: true },
    issues = C.checks([p], defs, guide);
  assert.ok(issues.some(i => i.code === 'table-missing'));
  assert.ok(!issues.some(i => i.code === 'table-clearance'));
  const tableIssues = C.checks([p], defs, { ...guide, kind: 'table' });
  assert.ok(!tableIssues.some(i => i.code === 'table-missing'));
  assert.ok(tableIssues.some(i => i.code === 'table-clearance'));
});
test('Rotated circular routing footprint checks include the exact conductor extrema', () => {
  const d = R.definition(
      { ...R.defaults, constructionMode: 'table', laneCount: 4 },
      { type: 'curve', slotRadiusMm: 9000, angleDeg: 45 }
    ),
    outer = d.parameters.innerRadiusMm! + d.parameters.widthMm;
  for (const flip of [false, true]) {
    const p = { ...F.pose(d), x: 1234, y: -567, angle: flip ? -76.63 : 76.63, flip },
      table = {
        x: p.x - 10000,
        y: p.y - 10000,
        lengthMm: 10000 + outer - 0.15,
        widthMm: 20000,
        kind: 'table' as const,
      };
    assert.ok(C.checks([p], { [d.id]: d }, table).some(i => i.code === 'table'));
  }
});

test('Routed catalogue retains editable corners even with generous verges', () => {
  const p = R.pack(R.settings({ ...R.defaults, innerClearanceMm: 1000 }));
  assert.equal(p.pieces.length, 12);
  for (const d of p.pieces) F.validateDefinition(d);
  assert.ok(p.pieces.filter(d => d.parameters.type === 'curve').every(d => d.parameters.innerRadiusMm! > 0));
});

test('The supplied routed handoff example validates, closes and round-trips with a timing line', () => {
  const example = require('../integration/slotforge-timing/routed-examples/closed-routed-oval.slotforge.json'),
    imported = I.importLayout(example),
    out = I.prepare(example, imported.state);
  assert.deepEqual(out, example);
  assert.equal(out.integration.contractVersion, I.ROUTED_CONTRACT);
  assert.equal(out.track.laneCount, 2);
  assert.equal(out.timing.startFinish!.pieceId, 'routed-example-1');
  assert.ok(!C.checks(out.pieces, F.validateLayout(out).definitions, out.workspace!.spaceGuide).length);
  close(Math.min(...out.track.lanes.map(l => l.lengthMm)), 2000 + 2 * Math.PI * 300);
});

test('Routed radii are measured at the slot; independent verges determine the complete surface', () => {
  const s = R.settings({ ...R.defaults, laneCount: 3, laneSpacingMm: 90, innerClearanceMm: 75, outerClearanceMm: 125 }),
    d = F.validateDefinition(R.definition(s, { type: 'curve', slotRadiusMm: 300, angleDeg: 90 }));
  assert.equal(d.parameters.widthMm, 380);
  assert.equal(d.parameters.innerRadiusMm, 225);
  assert.deepEqual(d.parameters.laneOffsetsMm, [75, 165, 255]);
  assert.deepEqual(
    d.geometry.lanePaths.map(l => (l.segments[0] as SF.ArcSegment).radiusMm),
    [300, 390, 480]
  );
  assert.deepEqual(d.geometry.connectors[0].position, [0, -390]);
});
test('Asymmetric routed sections snap by slot bundles and close a real circuit', () => {
  const m = oval({ innerClearanceMm: 75, outerClearanceMm: 125 });
  const n = I.network(m.items, m.defs);
  assert.equal(n.closed, true);
  assert.equal(n.routes.length, 2);
  const lengths = n.routes.map(r => r.lengthMm).sort((a, b) => a - b);
  close(lengths[0], 2000 + 2 * Math.PI * 300);
  close(lengths[1], 2000 + 2 * Math.PI * 400);
  assert.equal(F.connections(m.items, m.defs).open.length, 0);
  assert.ok(C.checks(m.items, m.defs, null).some(i => i.code === 'verge-step'));
});
test('Profile validation rejects cutting through boards, touching conductors and inconsistent serialized geometry', () => {
  for (const change of [
    { slotDepthMm: 12 },
    { recessDepthMm: 12 },
    { laneCount: 9 },
    { laneSpacingMm: 10 },
    { conductor: 'steel' },
    { boardThicknessMm: NaN },
    { slotWidthMm: -1 },
  ])
    assert.throws(() => R.settings({ ...R.defaults, ...change }));
  const d = R.definition(R.settings(), { type: 'straight', lengthMm: 500 });
  assert.throws(() => F.validateDefinition({ ...d, parameters: { ...d.parameters, widthMm: 301 } }), /disagrees/);
  assert.throws(() => R.parameters(R.settings(), { type: 'curve', slotRadiusMm: 100, angleDeg: 90 }));
});
test('Routed metadata and table settings survive autosave/library/JSON normalization and use draft.3', () => {
  const m = oval(),
    before = raw(m),
    out = I.prepare(before),
    again = I.prepare(JSON.parse(JSON.stringify(out)));
  assert.deepEqual(again, out);
  assert.equal(out.integration.contractVersion, '1.0.0-draft.3');
  assert.equal(out.version, 1);
  assert.equal(out.workspace!.spaceGuide!.kind, 'table');
  assert.equal(out.workspace!.routed!.display, 'slots');
  assert.deepEqual(out.definitions[0].parameters.routed, m.s);
  assert.equal(out.track.laneCount, 2);
  assert.ok(out.preparedGeometry.routes.every(r => r.segments!.every(s => ['line', 'arc'].includes(s.type))));
  assert.equal(
    I.prepare({ format: 'slotforge.layout', version: 1, definitions: [], pieces: [] }).integration.contractVersion,
    '1.0.0-draft.2'
  );
});
test('Routed construction data is sanitized; unsupported workspace and contract values are rejected', () => {
  const m = oval(),
    r = raw(m);
  // An unknown field, for the validator to strip.
  (r.definitions[0].parameters.routed as unknown as Record<string, unknown>).unknown = '<script>';
  const clean = I.prepare(r);
  assert.equal('unknown' in clean.definitions.find(d => d.id === r.definitions[0].id)!.parameters.routed!, false);
  assert.throws(() => I.prepare({ ...r, workspace: { routed: { display: 'invalid' } } }));
  assert.throws(() => I.prepare({ ...r, integration: { contractVersion: '99.0.0' } }));
  assert.throws(() => I.prepare({ ...r, units: 'inches' }));
});
test('Changing a complete profile reflows slots and retains old immutable definitions for undo', () => {
  const m = oval(),
    before = structuredClone(m),
    s = R.settings({ ...m.s, laneCount: 3, laneSpacingMm: 90 }),
    changes = new Map(
      m.items.map((p, i) => {
        const d = m.defs[p.definitionId],
          q = d.parameters;
        return [
          p.id,
          F.validateDefinition(
            R.definition(
              s,
              q.type === 'straight'
                ? { type: 'straight', lengthMm: q.lengthMm }
                : { type: 'curve', slotRadiusMm: 300, angleDeg: 90 },
              'routed:new-' + i
            )
          ),
        ];
      })
    ),
    result = C.reflow(m.items, m.defs, changes);
  assert.deepEqual(m, before);
  const net = I.network(result.items, result.definitions);
  assert.equal(net.closed, true);
  assert.equal(net.routes.length, 3);
  assert.equal(result.items[0].id, m.items[0].id);
});
test('Editing a radius retains the selected entry and moves connected sections, while reporting a closing gap', () => {
  const m = oval(),
    p = m.items[1],
    oldPort = F.ports(p, m.defs)[0],
    d = F.validateDefinition(R.definition(m.s, { type: 'curve', slotRadiusMm: 450, angleDeg: 90 }, 'routed:edited')),
    result = C.reflow(m.items, m.defs, new Map([[p.id, d]]), p.id);
  close(F.dist(F.ports(result.items[1], result.definitions)[0].position, oldPort.position), 0);
  assert.notDeepEqual(result.items[2], m.items[2]);
  assert.equal(I.network(result.items, result.definitions).closed, false);
  assert.ok(C.checks(result.items, result.definitions, null).some(i => i.code === 'open'));
});
test('Mirroring an edited corner reflows its following joins with the requested handedness', () => {
  const m = oval(),
    p = m.items[1],
    d = F.validateDefinition({ ...m.defs[p.definitionId], id: 'routed:left' }),
    result = C.reflow(m.items.slice(0, 3), m.defs, new Map([[p.id, d]]), p.id, new Map([[p.id, true]]));
  assert.equal(result.items[1].flip, true);
  assert.equal(F.connections(result.items, result.definitions).open.length, 2);
});
test('Planning checks distinguish a touching join, a duplicate surface and table overflow', () => {
  const m = oval(),
    a = m.items[0],
    d = m.defs[a.definitionId],
    b = F.join(F.pose(d), d, 0, F.ports(a, m.defs)[1]);
  assert.ok(!C.checks([a, b], m.defs, null).some(i => i.code === 'overlap'));
  assert.ok(C.checks([a, { ...a, id: 'duplicate' }], m.defs, null).some(i => i.code === 'overlap'));
  assert.ok(C.checks([a], m.defs, { x: 0, y: 0, lengthMm: 1000, widthMm: 150 }).some(i => i.code === 'table'));
});

test('Coincident surfaces still count as overlap after reversing their vertex order', () => {
  const m = oval(),
    a = m.items[0],
    q = m.defs[a.definitionId].parameters,
    b = { ...a, id: 'reversed', x: a.x + q.lengthMm!, y: a.y + q.widthMm, angle: 180 };
  assert.ok(C.checks([a, b], m.defs, null).some(i => i.code === 'overlap'));
});
test('Minimum radius checks are configurable guidelines, not geometry restrictions', () => {
  const m = oval({ minRadiusMm: 450 });
  assert.equal(I.network(m.items, m.defs).closed, true);
  assert.ok(C.checks(m.items, m.defs, null).some(i => i.code === 'radius'));
});
test('Conductor quantities include both sides and explicit allowance, separate from design-section counts', () => {
  const m = oval({ allowancePct: 15 }),
    totals = R.materials(m.items, m.defs),
    slot = I.network(m.items, m.defs).routes.reduce((s, r) => s + r.lengthMm, 0);
  assert.equal(totals.sections, 6);
  close(totals.slotMm, slot);
  close(totals.braidMm, 2 * slot);
  close(totals.orderBraidMm, 2 * slot * 1.15);
  assert.equal(totals.tapeMm, 0);
  assert.deepEqual(X.build(raw(m)).routed, totals);
});
test('Procedural icons and exports draw actual slots and conductor widths without plastic markings', () => {
  const m = oval(),
    d = m.defs['routed:corner'];
  assert.match(R.draw(d), /stroke-width="6"/);
  assert.match(R.draw(d), /stroke-width="3.2"/);
  assert.doesNotMatch(R.draw(d, false, 'slots'), /#b8b9ad/);
  assert.doesNotMatch(R.draw(d), /stroke-dasharray/);
  const image = I.picture(raw(m));
  assert.match(image.svg, /#b8b9ad/);
  assert.match(image.svg, /stroke-width="3.2"/);
});
