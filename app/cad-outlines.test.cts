const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  F: typeof import('./core.ts') = require('./core.ts'),
  C: typeof import('./cad-export.ts') = require('./cad-export.ts'),
  O: typeof import('./cad-outlines.ts') = require('./cad-outlines.ts'),
  P: typeof import('./table-panel-export.ts') = require('./table-panel-export.ts');
type CadPath = import('./cad-export.ts').CadPath;
const example = (name: string) =>
  structuredClone(require('../integration/slotforge-timing/routed-examples/' + name + '.slotforge.json'));
const none = {
  slots: false,
  slotEdges: false,
  conductors: false,
  surfaces: false,
  table: false,
  timing: false,
  scale: false,
};
const cuts = { slotCutterMm: 3, edgeCutterMm: 6 };
/** Area inside a closed path with arcs. */
function area(p: Pick<CadPath, 'points' | 'bulges'>) {
  let sum = 0;
  p.points.forEach((a, i) => {
    const b = p.points[(i + 1) % p.points.length],
      bulge = p.bulges[i];
    sum += (a[0] * b[1] - b[0] * a[1]) / 2;
    if (bulge) {
      const { radius, sweep } = C.arc(a, b, bulge);
      sum += (radius * radius * (sweep - Math.sin(sweep))) / 2;
    }
  });
  return sum;
}
const near = (a: number, b: number, tolerance: number, what = '') =>
  assert.ok(Math.abs(a - b) <= tolerance, `${what} ${a} is not ${b}`);
/** Two routed straights and a half circle back: a hairpin with known sizes. */
function piece(parameters: Record<string, unknown>, id: string) {
  const base = F.Routed.definition(F.Routed.settings(), { type: 'straight', lengthMm: 400 });
  return F.validateDefinition({ ...base, id, parameters: { ...base.parameters, ...parameters } });
}

test('Slot passes: one for a cutter as wide as the groove, both sides and between for a smaller one', () => {
  assert.deepEqual(O.passes(3.2, 3.2), [0]);
  assert.equal(O.passes(3, 3.2), null);
  const two = O.passes(3.2, 3)!;
  near(two[0], -0.1, 1e-9);
  near(two[1], 0.1, 1e-9);
  const many = O.passes(6, 1)!;
  near(many[0], -2.5, 1e-9);
  near(many.at(-1)!, 2.5, 1e-9);
  // Neighbouring passes overlap, so nothing is left standing between them.
  for (let i = 1; i < many.length; i++) assert.ok(many[i] - many[i - 1] <= 0.8 + 1e-9);
});
test('Without the geometry library outlines are refused with a reason, and slot layers still export', () => {
  F.Overlaps.use(null);
  assert.throws(() => C.build(example('closed-routed-oval'), { ...none, outline: true }), /geometry library/);
  assert.ok(C.build(example('closed-routed-oval')).paths.length);
});
test('With the library loaded', async t => {
  const { default: Module } = (await import('manifold-3d' as string)) as {
    default: () => Promise<NonNullable<Parameters<typeof F.Overlaps.use>[0]>>;
  };
  const m = await Module();
  m.setup();
  F.Overlaps.use(m);

  await t.test('a closed oval becomes two contours with true arcs that match the track surface exactly', () => {
    const model = C.build(example('closed-routed-oval'), { ...none, surfaces: true, outline: true }),
      surface = model.paths.filter(p => p.layer === 'SURFACE_EDGES'),
      merged = model.paths.filter(p => p.layer === 'MERGED_OUTLINE');
    assert.equal(surface.length, 2);
    assert.equal(merged.length, 2);
    const sizes = (list: CadPath[]) => list.map(p => Math.abs(area(p))).sort((a, b) => a - b);
    sizes(merged).forEach((v, i) => near(v, sizes(surface)[i], 2, 'area'));
    for (const p of merged) {
      assert.ok(p.closed && p.bulges.some(Boolean));
      assert.ok(p.points.length <= 40, p.points.length + ' points: the arcs were not found back');
    }
    C.bounds(merged).forEach((v, i) => near(v, C.bounds(surface)[i], 0.01, 'bounds'));
  });
  await t.test('overlapping and mirrored pieces merge into one contour', () => {
    const d = piece({}, 'routed:a'),
      w = d.parameters.widthMm,
      a = { ...F.pose(d), id: 'a', x: 0, y: 0, angle: 0, flip: false },
      b = { ...F.pose(d), id: 'b', x: 300, y: w, angle: 0, flip: true };
    const polygon = (p: SF.PlacedPiece) =>
      O.footprint(
        { points: [[0, 0], [400, 0]], bulges: [0, 0] }, // prettier-ignore
        { points: [[0, w], [400, w]], bulges: [0, 0] } // prettier-ignore
      ).map(q => F.point(q, p));
    const out = O.outline([polygon(a), polygon(b)], 6);
    assert.equal(out.outline.length, 1);
    assert.equal(out.outline[0].points.length, 4);
    near(area(out.outline[0]), 700 * w, 0.01);
    // Outside a rectangle: the sides move out by the radius and the corners are quarter circles.
    near(area(out.cut[0]), 700 * w + 2 * (700 + w) * 3 + Math.PI * 9, 0.2);
    assert.equal(out.cut[0].bulges.filter(Boolean).length, 4);
  });
  await t.test('hairline gaps between joined pieces are closed, wider ones stay', () => {
    const box = (x: number) => [[x, 0], [x + 100, 0], [x + 100, 50], [x, 50]]; // prettier-ignore
    assert.equal(O.outline([box(0), box(100.05)], 0).outline.length, 1);
    assert.equal(O.outline([box(0), box(100.5)], 0).outline.length, 2);
  });
  await t.test('the edge cut keeps clear of the track, inside and out', () => {
    const model = C.build(example('closed-routed-oval'), { ...none, outline: true, cuts }),
      radius = cuts.edgeCutterMm / 2,
      pick = (layer: string) =>
        model.paths.filter(p => p.layer === layer).sort((a, b) => Math.abs(area(a)) - Math.abs(area(b))),
      [inner, outer] = pick('MERGED_OUTLINE'),
      [innerCut, outerCut] = pick('CUT_EDGE');
    // Outside the outer edge, and inside the opening in the middle.
    const [x, y, w, h] = C.bounds([outer]);
    C.bounds([outerCut]).forEach((v, i) =>
      near(v, [x - radius, y - radius, w + 2 * radius, h + 2 * radius][i], 0.01, 'outer')
    );
    const [ix, iy, iw, ih] = C.bounds([inner]);
    C.bounds([innerCut]).forEach((v, i) =>
      near(v, [ix + radius, iy + radius, iw - 2 * radius, ih - 2 * radius][i], 0.01, 'inner')
    );
  });
  await t.test('an opening the cutter does not fit in is reported instead of cut', () => {
    const slab = [[0, 0], [100, 0], [100, 100], [0, 100]], // prettier-ignore
      hole = [[40, 40], [44, 40], [44, 60], [40, 60]]; // prettier-ignore
    assert.equal(O.outline([slab, hole], 3, true).narrow, 0);
    const big = O.outline([slab, hole], 6, true);
    assert.equal(big.narrow, 1);
    assert.equal(big.cut.length, 1);
  });
  await t.test('slot cuts keep the slot to its width, and a cutter that is too wide is refused', () => {
    const raw = example('closed-routed-oval'),
      width = C.info(raw).slotWidthMm,
      exact = C.build(raw, { ...none, slots: true, cuts: { slotCutterMm: width, edgeCutterMm: 6 } }),
      only = (model: ReturnType<typeof C.build>, layer: string) =>
        model.paths.filter(p => p.layer === layer).map(p => ({ points: p.points, bulges: p.bulges }));
    assert.deepEqual(only(exact, 'CUT_SLOTS'), only(exact, 'SLOT_CENTRES'));
    const small = C.build(raw, { ...none, slotEdges: true, cuts: { slotCutterMm: width / 2, edgeCutterMm: 6 } }),
      edges = C.bounds(small.paths.filter(p => p.layer === 'SLOT_EDGES')),
      cut = C.bounds(small.paths.filter(p => p.layer === 'CUT_SLOTS'));
    near(cut[0] - edges[0], width / 4, 0.001);
    near(edges[2] - cut[2], width / 2, 0.001);
    const wide = C.build(raw, { ...none, slots: true, cuts: { slotCutterMm: width + 1, edgeCutterMm: 6 } });
    assert.ok(!wide.paths.some(p => p.layer === 'CUT_SLOTS'));
    assert.ok(wide.messages.some(v => /too wide for the .* slot/.test(v)));
  });
  await t.test('flowing track merges into clean contours too', () => {
    const model = C.build(example('closed-flowing-track'), { ...none, surfaces: true, outline: true, cuts }),
      total = (layer: string) =>
        model.paths.filter(p => p.layer === layer).map(p => Math.abs(area(p))).sort((a, b) => b - a); // prettier-ignore
    const surface = total('SURFACE_EDGES'),
      merged = total('MERGED_OUTLINE');
    assert.equal(merged.length, 2);
    near(merged[0], surface[0], surface[0] * 1e-5, 'outer area');
    for (const text of [C.serializeSVG(model), C.serializeDXF(model)]) {
      assert.ok(text.includes('CUT_EDGE') && text.includes('MERGED_OUTLINE'));
      assert.match(text, /6 mm for the outside edge/);
      assert.ok(!/NaN|Infinity/.test(text));
    }
  });
  await t.test('a tabletop is cut along the table, openings included', () => {
    const raw = example('closed-tabletop-track'),
      model = C.build(raw, { ...none, table: true, cuts }),
      table = C.bounds(model.paths.filter(p => p.layer === 'TABLE')),
      cut = C.bounds(model.paths.filter(p => p.layer === 'CUT_EDGE'));
    near(cut[2], table[2] + 6, 0.01);
    near(cut[3], table[3] + 6, 0.01);
  });
  await t.test('every panel gets its own cut line and keeps its origin', () => {
    const raw = example('closed-tabletop-track'),
      g = raw.workspace.spaceGuide,
      half = g.lengthMm / 2,
      board = (id: string, x: number) => ({ id, name: id, x, y: 0, lengthMm: half, widthMm: g.widthMm, locked: false });
    g.shape = { version: 1, type: 'boards', boards: [board('left', 0), board('right', half)] };
    const p = P.panel(P.prepare(raw, { ...none, slots: true, cuts }), 'right'),
      edge = p.paths.filter(q => q.layer === 'CUT_EDGE');
    assert.equal(edge.length, 1);
    C.bounds(edge).forEach((v, i) => near(v, [-3, -3, half + 6, g.widthMm + 6][i], 1e-6));
    assert.deepEqual(C.bounds(p.paths.filter(q => q.layer === 'TABLE')), [0, 0, half, g.widthMm]);
    assert.ok(p.paths.some(q => q.layer === 'CUT_SLOTS'));
  });
  await t.test('wrong cutter sizes are refused', () => {
    for (const slotCutterMm of [0, -1, 51, NaN, '3'])
      assert.throws(
        () => C.build(example('closed-routed-oval'), { cuts: { slotCutterMm, edgeCutterMm: 6 } }),
        /cutter diameter/
      );
  });
  F.Overlaps.use(null);
});
