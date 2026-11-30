interface Issue {
  code: string;
  [key: string]: any;
}
const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  F: typeof import('./core.ts') = require('./core.ts'),
  FF = F.FreeForm,
  R = F.Routed,
  I: typeof import('./integration.ts') = require('./integration.ts'),
  CAD: typeof import('./cad-export.ts') = require('./cad-export.ts'),
  C: typeof import('./routed-checks.ts') = require('./routed-checks.ts'),
  DL: typeof import('./design-library.ts') = require('./design-library.ts'),
  X: typeof import('./track-exports.ts') = require('./track-exports.ts');
const near = (a: number, b: number, e = 0.03) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`),
  profile = (n = 4) => R.settings({ ...R.defaults, laneCount: n, constructionMode: 'table' });
function definition(m = FF.oval(profile()), s = profile()): SF.PieceDefinition {
  return F.validateDefinition(FF.definition(m, s, 'freeform:test'));
}
function raw(d: SF.PieceDefinition, pose: Partial<SF.Pose> = {}) {
  return {
    format: 'slotforge.layout',
    version: 1,
    title: 'FreeForm test',
    definitions: [d],
    pieces: [{ ...F.pose(d), id: 'circuit', ...pose }],
    workspace: {
      routed: R.workspace({ settings: d.parameters.routed }),
      spaceGuide: { x: -1000, y: -1000, lengthMm: 5000, widthMm: 5000, kind: 'table', locked: true },
    },
  };
}
test('Six lanes can be generated around the drawn Lane 3 without moving the reference slot', () => {
  for (const side of [1, -1]) {
    const s = profile(6),
      m = FF.configure(FF.oval(s), 6, 3, side),
      d = definition(m, s);
    assert.equal(d.geometry.valid, true);
    for (let i = 0; i < 6; i++) {
      const seg = d.geometry.lanePaths[i].segments[0] as SF.PolylineSegment,
        ref = d.geometry.lanePaths[2].segments[0] as SF.PolylineSegment;
      for (let j = 0; j < seg.points.length; j += 17) {
        const k = (ref.headingsDeg[j] * Math.PI) / 180,
          v = [-Math.sin(k), Math.cos(k)],
          offset = side * (i - 2) * 100;
        near(F.dist(seg.points[j], [ref.points[j][0] + v[0] * offset, ref.points[j][1] + v[1] * offset]), 0, 1e-6);
      }
    }
    assert.deepEqual((d.geometry.lanePaths[2].segments[0] as SF.PolylineSegment).points, d.geometry.reference.points);
  }
});
test('Reverse numbering relabels physical paths without changing their stable identities', () => {
  const s = profile(6),
    m = FF.configure(FF.oval(s), 6, 3, 1),
    a = definition(m, s),
    b = definition(FF.reverseNumbers(m), s);
  assert.equal(b.parameters.freeform!.referenceLane, 4);
  for (let i = 0; i < 6; i++) {
    assert.equal(a.geometry.lanePaths[i].id, b.geometry.lanePaths[5 - i].id);
    assert.deepEqual(a.geometry.lanePaths[i].segments, b.geometry.lanePaths[5 - i].segments);
  }
});
test('Exact curve splitting preserves geometry and Timing route IDs', () => {
  const s = profile(),
    m = FF.oval(s),
    a = definition(m, s),
    split = FF.split(m, 0, 0.37),
    b = definition(split.model, s),
    before = I.prepare(raw(a)),
    after = I.prepare({ ...raw(b), design: before.design });
  assert.deepEqual(
    after.track.lanes.map(l => l.id),
    before.track.lanes.map(l => l.id)
  );
  for (let i = 0; i < 4; i++) near(a.geometry.lanePaths[i].lengthMm, b.geometry.lanePaths[i].lengthMm, 0.03);
  const c = FF.controls(m, 0),
    c1 = FF.controls(split.model, 0),
    c2 = FF.controls(split.model, 1);
  for (const t of [0, 0.1, 0.37, 0.7, 1]) {
    const actual = R.Spline.evaluate(t <= 0.37 ? c1 : c2, t <= 0.37 ? t / 0.37 : (t - 0.37) / 0.63).p;
    near(F.dist(R.Spline.evaluate(c, t).p, actual), 0, 1e-6);
  }
});
test('Rotating the anchor list and harmless point edits do not force lane remapping', () => {
  const s = profile(),
    m = FF.oval(s),
    a = definition(m, s),
    before = I.prepare(raw(a));
  m.nodes.push(m.nodes.shift()!);
  const b = I.prepare({ ...raw(definition(m, s)), design: before.design, timing: before.timing });
  assert.deepEqual(
    b.track.lanes.map(l => l.id),
    before.track.lanes.map(l => l.id)
  );
  assert.equal(b.timing.requiresLaneRemap, false);
});
test('Open and empty drafts round trip but never supply racing routes', () => {
  for (const m of [FF.empty(4), FF.append(FF.append(FF.empty(4), [100, 100]), [900, 100])]) {
    const d = definition(m),
      p = I.prepare(raw(d));
    assert.equal(p.preparedGeometry.closed, false);
    assert.equal(p.track.laneCount, null);
    assert.deepEqual(I.importLayout(p).definitions[d.id].parameters.freeform, m);
    assert.ok(d.geometry.boundsMm.every(Number.isFinite));
    assert.ok(C.checks(raw(d).pieces, { [d.id]: d }, null).some(i => i.code === 'open'));
  }
});
test('Abrupt closing joins remain editable drafts and cannot become racing routes or CAD', () => {
  const m = FF.oval(profile());
  m.nodes[0].in = [0, -200];
  const d = definition(m);
  assert.equal(d.geometry.valid, false);
  assert.ok(d.geometry.issues.some((i: Issue) => i.code === 'join'));
  assert.equal(I.prepare(raw(d)).track.laneCount, null);
  assert.throws(() => CAD.build(raw(d)), /invalid FreeForm/);
  assert.ok(FF.draw(d).includes('path'));
  assert.doesNotThrow(() => DL.prepare(I.prepare(raw(d)), 'Invalid editable draft'));
});
test('Whole-loop checks detect crossings between distant spans', () => {
  let m = FF.empty(1);
  for (const p of [
    [300, 300],
    [1400, 1300],
    [300, 1300],
    [1400, 300],
  ])
    m = FF.append(m, p);
  m = FF.close(m);
  const d = definition(m, profile(1));
  assert.equal(d.geometry.valid, false);
  assert.ok(d.geometry.issues.some((i: Issue) => ['crossing', 'geometry'].includes(i.code)));
});
test('Unsafe inner offsets are rejected without dropping the authoring data', () => {
  const s = profile(8),
    m = FF.oval(s);
  m.nodes = m.nodes.map(n => ({
    ...n,
    p: n.p.map(v => v * 0.2),
    in: n.in.map(v => v * 0.2),
    out: n.out.map(v => v * 0.2),
  }));
  const d = definition(m, s),
    out = I.prepare(raw(d));
  assert.equal(d.geometry.valid, false);
  assert.ok(d.geometry.issues.some((i: Issue) => i.code === 'geometry'));
  assert.deepEqual(I.importLayout(out).definitions[d.id].parameters.freeform, m);
});
test('FreeForm metadata is strict and definitions do not trust supplied geometry', () => {
  const d = definition();
  for (const change of [
    { version: 2 },
    { side: 0 },
    { referenceLane: 8 },
    { laneCount: 9 },
    { closed: 'yes' },
    { laneIds: ['same', 'same', 'same', 'same'] },
  ]) {
    const bad = structuredClone(d);
    Object.assign(bad.parameters.freeform!, change);
    assert.throws(() => F.validateDefinition(bad));
  }
  const bad = structuredClone(d);
  bad.parameters.freeform!.nodes[0].p[0] = NaN;
  assert.throws(() => F.validateDefinition(bad));
  const poisoned = structuredClone(d);
  poisoned.geometry.lanePaths[0].lengthMm = 1;
  assert.notEqual(F.validateDefinition(poisoned).geometry.lanePaths[0].lengthMm, 1);
});
test('FreeForm definition merging preserves distinct authoring data', () => {
  const a = definition(),
    m = structuredClone(a.parameters.freeform);
  m!.nodes[0].p[0] += 20;
  const b = definition(m),
    merge = F.mergeDefinitions({ [b.id]: b }, raw(b).pieces, { [a.id]: a });
  assert.notEqual(merge.pieces[0].definitionId, a.id);
  assert.equal(a.parameters.freeform!.nodes[0].p[0], 800);
});
test('Timing line, reverse animation and sampled routes share actual FreeForm slot geometry', () => {
  const d = definition(),
    input = raw(d, { angle: 30, flip: true }),
    state = I.newState();
  state.direction = -1;
  state.startFinish = { pieceId: 'circuit', fraction: 0.3 };
  const out = I.prepare(input, state),
    net = I.network(input.pieces, { [d.id]: d });
  assert.equal(out.integration.contractVersion, '1.0.0-draft.8');
  assert.equal(out.track.laneCount, 4);
  for (const route of net.routes) {
    const offset = I.offsets(net, state.startFinish).find(
        (o: { routeId: string; offsetMm: number }) => o.routeId === route.id
      )!.offsetMm,
      q = I.atTravel(route, 0, offset, -1);
    assert.ok([q.x, q.y, q.heading, q.curvature].every(Number.isFinite));
    assert.ok(Number.isFinite(I.travelPlan(route, F.presets.Balanced, offset, -1)(20)));
  }
  assert.deepEqual(I.prepare(out, I.importLayout(out).state), out);
});
test('Timing marks can survive inserting a point before or after their location', () => {
  const m = FF.oval(profile()),
    d = definition(m),
    mark = FF.locate(d, 0.12);
  near(FF.fraction(d, mark!)!, 0.12, 1e-8);
  const index = m.nodes.findIndex(n => n.id === mark!.nodeId),
    t = 0.4,
    result = FF.split(m, index, t),
    next =
      mark!.t <= t ? { nodeId: mark!.nodeId, t: mark!.t / t } : { nodeId: result.nodeId, t: (mark!.t - t) / (1 - t) };
  near(FF.fraction(definition(result.model), next)!, 0.12, 1e-5);
});
test('SVG/DXF export continuous closed paths and preserve conductor widths', () => {
  const d = definition(),
    out = CAD.build(raw(d), { conductors: true, slotEdges: true });
  assert.equal(out.paths.filter(p => p.layer === 'SLOT_CENTRES').length, 4);
  assert.ok(out.paths.filter(p => p.layer === 'SLOT_CENTRES').every(p => p.closed));
  assert.equal(out.paths.filter(p => p.layer === 'SURFACE_EDGES').length, 0);
  assert.match(CAD.svg(raw(d)), /FreeForm test/);
  assert.match(CAD.dxf(raw(d)), /LWPOLYLINE/);
  const a = FF.edge(d, 0, 2.6),
    b = FF.edge(d, 0, 8.6);
  a.forEach((p, i) => near(F.dist(p, b[i]), 6, 1e-6));
});
test('Library snapshots retain editable anchors, lane identities and material totals', () => {
  const d = definition(),
    out = DL.prepare(I.prepare(raw(d)), 'Library FreeForm');
  assert.deepEqual(I.importLayout(out).definitions[d.id].parameters.freeform, d.parameters.freeform);
  const material = R.materials(raw(d).pieces, { [d.id]: d });
  near(
    material.slotMm,
    d.geometry.lanePaths.reduce((v, l) => v + l.lengthMm, 0)
  );
  assert.equal(material.sectionAreaMm2, 0);
  assert.ok(X.build(out).routed.slotMm > 0);
  assert.ok(
    C.checks(raw(d).pieces, { [d.id]: d }, { x: 0, y: 0, lengthMm: 500, widthMm: 500, kind: 'table' }).some(
      i => i.code === 'table'
    )
  );
});
test('Point locking, lane configuration and model validation protect existing drafts', () => {
  const m = FF.oval(profile());
  m.nodes[0].locked = true;
  assert.throws(() => FF.split(m, 0, 0.5), /Unlock/);
  assert.throws(() => FF.remove(m, 0), /unlocked/);
  const next = FF.configure(m, 6, 3, 1);
  assert.equal(next.laneIds[2], m.laneIds[0]);
  assert.equal(m.laneCount, 4);
  const reflected = FF.transformed(m, { x: 100, y: 20, angle: 90, flip: true });
  assert.equal(reflected.side, -1);
  assert.equal(m.side, 1);
});
test('A FreeForm circuit cannot silently mix with unrelated track pieces', () => {
  const d = definition(),
    r = raw(d),
    straight = F.validateDefinition({
      id: 'custom:straight',
      name: 'Straight',
      parameters: { type: 'straight', lengthMm: 300, widthMm: 200, laneCount: 2, laneSpacingMm: 100 },
    });
  r.definitions.push(straight);
  r.pieces.push({ ...F.pose(straight), id: 'other' });
  assert.throws(() => F.validateLayout(r), /one complete circuit/);
});
test('Reversing only numbering does not require a new hardware mapping', () => {
  const s = profile(),
    m = FF.oval(s),
    before = I.prepare(raw(definition(m, s))),
    next = I.prepare({ ...raw(definition(FF.reverseNumbers(m), s)), design: before.design, timing: before.timing });
  assert.equal(next.timing.requiresLaneRemap, false);
  assert.equal(next.timing.routeMappingRevision, before.timing.routeMappingRevision);
  const changed = FF.configure(m, 5, 2, 1),
    out = I.prepare({ ...raw(definition(changed, profile(5))), design: before.design, timing: before.timing });
  assert.equal(out.timing.requiresLaneRemap, true);
});
test('Contradictory derived parameters and unknown authoring data are rejected', () => {
  const d = definition();
  for (const mutate of [
    p => (p.widthMm = 999),
    p => (p.laneOffsetsMm[0] = 9),
    p => (p.routed.laneCount = 2),
    p => (p.routed.constructionMode = 'sections'),
    p => (p.freeform.futureFeature = true),
    p => (p.freeform.nodes[0].unknown = 1),
    // Deliberately invalid edits, so the parameters are loose here.
  ] satisfies ((p: Record<string, any>) => unknown)[]) {
    const bad = structuredClone(d);
    mutate(bad.parameters);
    assert.throws(() => F.validateDefinition(bad));
  }
});
test('World reflections preserve the physical lane numbering and lane lengths', () => {
  const s = profile(6),
    m = FF.configure(FF.oval(s), 6, 3, 1),
    d = definition(m, s),
    pose = { x: 300, y: 500, angle: 34, flip: true },
    next = definition(FF.transformed(m, pose), s);
  for (let i = 0; i < 6; i++) {
    near(d.geometry.lanePaths[i].lengthMm, next.geometry.lanePaths[i].lengthMm, 0.01);
    const a = F.point(d.geometry.lanePaths[i].start, pose);
    near(F.dist(a, next.geometry.lanePaths[i].start), 0, 1e-6);
  }
});
test('Global intersection checking catches separated spans and keeps disjoint loops clear', () => {
  const hit = FF.crossing(
    [
      [
        [0, 0],
        [100, 100],
        [200, 100],
        [300, 0],
      ],
      [
        [0, 80],
        [300, 80],
      ],
    ],
    false
  );
  assert.ok(hit);
  assert.equal(
    FF.crossing(
      [
        [
          [0, 0],
          [100, 0],
        ],
        [
          [0, 10],
          [100, 10],
        ],
      ],
      false
    ),
    null
  );
  const m = FF.oval(profile());
  m.nodes[1].mode = 'manual';
  m.nodes[1].out[1] *= 1.5;
  const d = definition(m);
  assert.equal(d.geometry.valid, true);
  assert.ok(FF.check(d, null).some(i => i.code === 'curvature-join'));
});
