const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  vm: typeof import('node:vm') = require('node:vm'),
  F: typeof import('./core.ts') = require('./core.ts'),
  R = F.Routed,
  S = R.Spline,
  C: typeof import('./routed-checks.ts') = require('./routed-checks.ts'),
  I: typeof import('./integration.ts') = require('./integration.ts'),
  CAD: typeof import('./cad-export.ts') = require('./cad-export.ts');
/** The error a routed piece throws when an offset folds. */
interface FoldError extends Error {
  code: string;
  fold: { kind: string; lane: number; clearanceMm: number; slotRadiusMm: number };
}
const profile = (mode?: string) =>
  R.settings({
    ...R.defaults,
    laneCount: 4,
    laneSpacingMm: 100,
    innerClearanceMm: 150,
    outerClearanceMm: 200,
    minRadiusMm: 100,
    conductorWidthMm: 5.9,
    ...(mode ? { constructionMode: mode } : {}),
  });
function bend(radius: number) {
  const a = Math.PI / 4,
    k = (4 / 3) * Math.tan(a / 4),
    end = [radius * Math.sin(a), radius * (1 - Math.cos(a))];
  return [[0, 0], [radius * k, 0], [end[0] - radius * k * Math.cos(a), end[1] - radius * k * Math.sin(a)], end];
}
const flowing = (mode: string, r = 340) =>
  F.validateDefinition(R.definition(profile(mode), { type: S.TYPE, controlPointsMm: bend(r) }, 'routed:' + mode));
const raw = (d: SF.PieceDefinition) => ({
  format: 'slotforge.layout',
  version: 1,
  title: 'Tabletop routing',
  definitions: [d],
  pieces: [F.pose(d)],
});
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);
test('Invalid circular preview clears the previous valid tabletop drawing', () => {
  const source = require('./test-source.cts').appSource('routed-editor.ts'),
    start = source.indexOf(' function sectionPreview()'),
    end = source.indexOf(" $('routed-profile-form').oninput", start),
    nodes = new Map(),
    f = {
      squeezeEnabled: { checked: false },
      shape: { value: 'curve' },
      constructionMode: { value: 'table' },
      sectionName: { value: 'Small curve' },
      lengthMm: { value: '500' },
      slotRadiusMm: { value: '100' },
      angleDeg: { value: '45' },
      turn: { value: 'right' },
    };
  for (const id of [
    'routed-section-form',
    'routed-length-field',
    'routed-curve-fields',
    'routed-section-profile',
    'routed-section-preview',
    'routed-slot-radii',
    'routed-section-error',
    'routed-section-apply',
    'routed-section-save',
  ])
    nodes.set(id, {
      hidden: false,
      textContent: '',
      innerHTML: '',
      disabled: false,
      querySelectorAll: (): unknown[] => [],
    });
  Object.assign(nodes.get('routed-section-form'), {
    elements: f,
    dataset: { profile: JSON.stringify(profile('table')) },
  });
  // any: the vm sandbox fills this in
  const context: Record<string, any> = {
    R,
    F,
    squeezeFields() {},
    spreadHint() {},
    G: F.G,
    $: (id: string) => nodes.get(id),
    draft: null,
    autoName: false,
    curveEditor: { activate: () => false },
  };
  vm.runInNewContext(source.slice(start, end) + ';sectionPreview();', context);
  assert.match(nodes.get('routed-section-preview').innerHTML, /<svg/);
  f.constructionMode.value = 'sections';
  context.sectionPreview();
  assert.equal(context.draft, null);
  assert.equal(nodes.get('routed-section-apply').disabled, true);
  assert.doesNotMatch(nodes.get('routed-section-preview').innerHTML, /<svg/);
  assert.match(nodes.get('routed-section-error').textContent, /inner clearance/);
});

test('Legacy profiles remain individual pieces; invalid routing types are rejected', () => {
  const s = profile();
  assert.equal(s.constructionMode, undefined);
  assert.equal(R.width(s), 650);
  assert.deepEqual(profile('sections'), s);
  for (const constructionMode of ['board', null, {}, true])
    assert.throws(() => R.settings({ ...s, constructionMode }), /Individual piece or Tabletop/);
});
test('Tabletop clearances do not become internal artificial verges', () => {
  const d = flowing('table'),
    p = d.parameters;
  assert.equal(p.routed!.innerClearanceMm, 150);
  assert.equal(p.routed!.outerClearanceMm, 200);
  assert.equal(p.widthMm, 317);
  assert.deepEqual(p.laneOffsetsMm, [8.5, 108.5, 208.5, 308.5]);
  for (let j = 0; j < d.geometry.parametersT.length; j += 5)
    for (let i = 0; i < 3; i++)
      close(
        F.dist(
          (d.geometry.lanePaths[i].segments[0] as SF.PolylineSegment).points[j],
          (d.geometry.lanePaths[i + 1].segments[0] as SF.PolylineSegment).points[j]
        ),
        100
      );
  assert.doesNotMatch(R.draw(d), /fill="#b59870"/);
});
test('Piece folding explains the failing wood edge rather than blaming evenly spaced slots', () => {
  assert.throws(
    () => flowing('sections'),
    (e: FoldError) => {
      assert.equal(e.code, 'ROUTED_OFFSET_FOLD');
      assert.equal(e.fold.kind, 'surface');
      assert.equal(e.fold.lane, 4);
      assert.equal(e.fold.clearanceMm, 200);
      assert.ok(e.fold.slotRadiusMm > 189 && e.fold.slotRadiusMm < 191);
      assert.match(e.message, /piece edge beyond Lane 4/);
      return true;
    }
  );
  assert.ok(flowing('table').geometry.minRadiiMm.every((r: number) => r > 100));
});
test('Tabletop routing still rejects conductor folds and actual slot folds', () => {
  for (const [r, kind] of [
    [155, 'conductor'],
    [140, 'slot'],
  ] as [number, string][])
    assert.throws(
      () => flowing('table', r),
      (e: FoldError) => {
        assert.equal(e.fold.kind, kind);
        return true;
      }
    );
});
test('Piece warning identifies the first-lane side in a left bend', () => {
  assert.throws(
    () => R.definition(profile(), { type: S.TYPE, controlPointsMm: bend(290).map(([x, y]) => [x, -y]) }),
    (e: FoldError) => {
      assert.equal(e.fold.lane, 1);
      assert.equal(e.fold.clearanceMm, 150);
      assert.match(e.message, /Lane 1/);
      return true;
    }
  );
});
test('The preferred radius remains advisory in both routing types', () => {
  for (const mode of ['sections', 'table']) {
    const s = R.settings({ ...profile(mode), minRadiusMm: 900 }),
      d = R.definition(s, { type: S.TYPE, controlPointsMm: bend(360) }),
      p = F.pose(d),
      issues = C.checks([p], { [d.id]: d }, null);
    assert.ok(issues.some(i => i.code === 'radius'));
  }
});
test('Circular tabletop corners retain the requested slot radius and editable shape', () => {
  const s = profile('table'),
    shape = { type: 'curve', slotRadiusMm: 100, angleDeg: 45 },
    d = F.validateDefinition(R.definition(s, shape));
  assert.deepEqual(R.shapeOf(d.parameters), shape);
  close((d.geometry.lanePaths[0].segments[0] as SF.ArcSegment).radiusMm, 100);
  assert.throws(() => R.definition(profile(), shape), /inner clearance/);
  assert.throws(() => R.definition(s, { ...shape, slotRadiusMm: 8 }), /slot and conductor/);
});
test('Tabletop edge clearances are checked against the real rectangular table', () => {
  const d = F.validateDefinition(R.definition(profile('table'), { type: 'straight', lengthMm: 500 })),
    defs = { [d.id]: d },
    table = { x: 0, y: 0, lengthMm: 1200, widthMm: 1000, kind: 'table' as const },
    p = { ...F.pose(d), x: 300, y: 300 };
  assert.ok(!C.checks([p], defs, table).some(i => ['table', 'table-clearance'].includes(i.code)));
  const near = { ...p, x: 100 };
  const issues = C.checks([near], defs, table);
  assert.ok(issues.some(i => i.code === 'table-clearance'));
  assert.ok(!issues.some(i => i.code === 'table'));
  assert.ok(C.checks([p], defs, null).some(i => i.code === 'table-missing'));
});
test('Unused margin envelopes do not report routing overlaps or physical board area', () => {
  const s = R.settings({
      ...R.defaults,
      constructionMode: 'table',
      laneCount: 1,
      innerClearanceMm: 500,
      outerClearanceMm: 500,
    }),
    d = R.definition(s, { type: 'straight', lengthMm: 500 }),
    defs = { [d.id]: d },
    p = F.pose(d),
    q = { ...F.pose(d), y: 100 };
  assert.ok(!C.checks([p, q], defs, null).some(i => i.code === 'overlap'));
  const m = R.materials([p, q], defs);
  assert.equal(m.tableRoutingSections, 2);
  assert.equal(m.sectionAreaMm2, 0);
  const pieces = R.definition({ ...s, constructionMode: 'sections' }, { type: 'straight', lengthMm: 500 });
  assert.ok(
    C.checks([F.pose(pieces), { ...F.pose(pieces), y: 100 }], { [pieces.id]: pieces }, null).some(
      i => i.code === 'overlap'
    )
  );
});
test('CAD exports tabletop slots and conductors with the actual table, without invented piece cuts', () => {
  const d = flowing('table'),
    layout = {
      ...raw(d),
      workspace: { spaceGuide: { x: -700, y: -700, lengthMm: 2000, widthMm: 2000, locked: true, kind: 'table' } },
    },
    m = CAD.build(layout, { conductors: true });
  assert.equal(CAD.info(layout).surfacesAvailable, false);
  assert.ok(m.paths.some(p => p.layer === 'TABLE'));
  assert.ok(m.paths.some(p => p.layer === 'BRAID_EDGES'));
  assert.equal(m.paths.filter(p => p.layer === 'SLOT_CENTRES').length, 4);
  assert.ok(!m.paths.some(p => p.layer === 'SURFACE_EDGES'));
  for (const path of m.paths.filter(p => p.layer === 'SLOT_CENTRES')) {
    const lane = d.geometry.lanePaths.find(l => F.dist(l.start, path.points[0]) < 1e-6);
    assert.ok(lane);
    close(F.dist(lane.end, path.points.at(-1)!), 0);
  }
  assert.match(m.messages.join(' '), /no separate piece outlines/);
  assert.throws(
    () => CAD.build(layout, { slots: false, conductors: false, surfaces: true, table: false }),
    /available geometry/
  );
});
test('Routing choice persists per definition and negotiates a deliberate new Timing contract', () => {
  const d = flowing('table'),
    layout = raw(d),
    out = I.prepare(layout),
    again = I.prepare(out, I.importLayout(out).state);
  assert.equal(out.integration.contractVersion, '1.0.0-draft.5');
  assert.equal(out.version, 1);
  assert.deepEqual(again, out);
  assert.equal(out.definitions[0].parameters.routed!.constructionMode, 'table');
  const legacy = raw(flowing('sections', 360));
  assert.equal(I.prepare(legacy).integration.contractVersion, '1.0.0-draft.4');
  assert.equal(legacy.definitions[0].parameters.routed!.constructionMode, undefined);
});
test('Switching one connected section to tabletop keeps entry slots and the closed circuit', () => {
  const s = profile(),
    a = R.definition(s, { type: 'straight', lengthMm: 1000 }, 'routed:a'),
    b = R.definition(s, { type: 'curve', slotRadiusMm: 300, angleDeg: 90 }, 'routed:b'),
    defs = { [a.id]: a, [b.id]: b },
    items = [];
  for (const d of [a, b, b, a, b, b]) {
    let p = F.pose(d);
    if (items.length) p = F.join(p, d, 0, F.ports(items.at(-1)!, defs)[1]);
    items.push(p);
  }
  const before = I.network(items, defs),
    p = items[1],
    replacement = R.definition(profile('table'), R.shapeOf(b.parameters), 'routed:table'),
    next = C.reflow(items, defs, new Map([[p.id, replacement]]), p.id),
    after = I.network(next.items, next.definitions);
  assert.equal(after.closed, true);
  before.routes.forEach((r, i) => close(r.lengthMm, after.routes[i].lengthMm));
  const oldPort = F.ports(p, defs)[0],
    newPort = F.ports(next.items[1], next.definitions)[0];
  oldPort.lanes.forEach((v, i) => close(F.dist(v, newPort.lanes[i]), 0));
  assert.equal(defs[b.id].parameters.routed!.constructionMode, undefined);
});
test('Invalid curve feedback clears stale measurements and per-piece tabletop selection restores a valid draft', () => {
  const source = require('./test-source.cts').appSource('routed-editor.ts'),
    start = source.indexOf(' function sectionPreview()'),
    end = source.indexOf(" $('routed-profile-form').oninput", start),
    nodes = new Map(),
    f = {
      squeezeEnabled: { checked: false },
      shape: { value: S.TYPE },
      constructionMode: { value: 'sections' },
      sectionName: { value: 'Measured bend' },
      lengthMm: { value: '500' },
      turn: { value: 'right' },
    },
    s = profile();
  for (const id of [
    'routed-section-form',
    'routed-length-field',
    'routed-curve-fields',
    'routed-section-profile',
    'routed-slot-radii',
    'routed-section-error',
    'routed-section-apply',
    'routed-section-save',
  ])
    nodes.set(id, { hidden: false, textContent: '', disabled: false, querySelectorAll: (): unknown[] => [] });
  Object.assign(nodes.get('routed-section-form'), { elements: f, dataset: { profile: JSON.stringify(s) } });
  let c = bend(360),
    rendered;
  // any: the vm sandbox fills this in
  const context: Record<string, any> = {
    R,
    F,
    squeezeFields() {},
    spreadHint() {},
    $: (id: string) => nodes.get(id),
    draft: null,
    autoName: false,
    curveEditor: {
      activate: () => true,
      read: () => ({ type: S.TYPE, controlPointsMm: c }),
      render: (d: SF.PieceDefinition | null) => {
        rendered = d;
      },
    },
  };
  vm.runInNewContext(source.slice(start, end) + ';sectionPreview();', context);
  assert.match(nodes.get('routed-slot-radii').textContent, /Smallest sampled radius/);
  c = bend(340);
  context.sectionPreview();
  assert.equal(context.draft, null);
  assert.equal(rendered, null);
  assert.equal(nodes.get('routed-section-apply').disabled, true);
  assert.doesNotMatch(nodes.get('routed-slot-radii').textContent, /Smallest sampled radius/);
  assert.match(nodes.get('routed-section-error').textContent, /piece edge beyond Lane 4/);
  f.constructionMode.value = 'table';
  context.sectionPreview();
  assert.equal(context.draft!.parameters.routed.constructionMode, 'table');
  assert.equal(nodes.get('routed-section-apply').disabled, false);
  assert.equal(nodes.get('routed-section-error').textContent, '');
  assert.match(nodes.get('routed-section-profile').textContent, /Tabletop routing/);
});
