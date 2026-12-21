const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  F: typeof import('./core.ts') = require('./core.ts'),
  S: typeof import('./solids.ts') = require('./solids.ts');
type Solid = import('./solids.ts').Solid;
const example = (name: string) =>
  structuredClone(require('../integration/slotforge-timing/routed-examples/' + name + '.slotforge.json'));
const near = (a: number, b: number, by: number, what = '') => assert.ok(Math.abs(a - b) <= by, `${what} ${a} for ${b}`);
/** Every edge is shared by two triangles, once each way: a closed surface a slicer accepts. */
function closed(s: Solid) {
  const edges = new Map<string, number>();
  for (let i = 0; i < s.triangles.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const a = s.triangles[i + k],
        b = s.triangles[i + ((k + 1) % 3)];
      edges.set(a + '>' + b, (edges.get(a + '>' + b) || 0) + 1);
    }
  return [...edges].every(([key, n]) => n === 1 && edges.get(key.split('>').reverse().join('>')) === 1);
}
/** The volume the triangles in an STL file enclose. */
function volume(file: Uint8Array) {
  const v = new DataView(file.buffer),
    n = v.getUint32(80, true);
  assert.equal(file.length, 84 + n * 50);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const [a, b, c] = [1, 2, 3].map(k => [0, 1, 2].map(j => v.getFloat32(84 + i * 50 + k * 12 + j * 4, true)));
    sum += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; // prettier-ignore
  }
  return sum;
}
const layout = (pieces: SF.PlacedPiece[], defs: SF.Definitions, workspace: object = {}) => ({
  format: 'slotforge.layout',
  version: 1,
  title: 'Test',
  units: 'mm',
  pieces,
  definitions: Object.values(defs),
  workspace,
});
const plastic = F.validateDefinition({
  id: 'custom:s',
  name: 'Straight',
  pack: 'Test',
  family: 'custom',
  parameters: { type: 'straight', lengthMm: 350, widthMm: 200, laneCount: 2, laneSpacingMm: 100 },
} as never);
const e = (startMm: number, endMm = startMm) => ({
  version: 1 as const,
  startMm,
  endMm,
  thicknessMm: 10,
  clearanceMm: 50,
});
const up = (id: string, x: number, from: number, to = from, y = 0): SF.PlacedPiece => ({
  ...F.pose(plastic),
  id,
  x,
  y,
  angle: 0,
  flip: false,
  elevation: e(from, to), // prettier-ignore
});

test('Without the geometry library 3D files are refused with a reason', () => {
  F.Overlaps.use(null);
  assert.throws(() => S.board(example('closed-routed-oval')), /geometry library/);
});
test('With the library loaded', async t => {
  const { default: Module } = (await import('manifold-3d' as string)) as {
    default: () => Promise<NonNullable<Parameters<typeof F.Overlaps.use>[0]>>;
  };
  const m = await Module();
  m.setup();
  F.Overlaps.use(m);

  await t.test('a routed board: closed, with exactly the slots and recesses taken out', () => {
    const raw = example('closed-routed-oval'),
      { solids } = S.board(raw),
      [solid] = solids,
      model = F.validateLayout(raw),
      s = model.definitions[model.pieces[0].definitionId].parameters.routed!,
      materials = F.Routed.materials(model.pieces, model.definitions);
    assert.equal(solids.length, 1);
    assert.ok(closed(solid));
    near(solid.sizeMm[2], s.boardThicknessMm, 0.001, 'thickness');
    const slot = materials.slotMm * s.slotWidthMm * s.slotDepthMm,
      // The recess starts beside the slot; what lies over the slot is gone already.
      braid = s.conductor === 'braid' ? 2 * materials.slotMm * s.conductorWidthMm * s.recessDepthMm : 0,
      expected = materials.sectionAreaMm2 * s.boardThicknessMm - slot - braid;
    near(solid.volumeMm3 / expected, 1, 0.0005, 'volume');
    const file = S.stl(solid);
    near(volume(file) / solid.volumeMm3, 1, 0.001, 'file');
  });
  await t.test('layers make the same solid as cutting in 3D, also where a slot runs off the edge', () => {
    const { layered } = require('./layered-solid.ts') as typeof import('./layered-solid.ts'),
      box = (x: number, y: number, l: number, h: number) =>
        new m.CrossSection([[[x, y], [x + l, y], [x + l, y + h], [x, y + h]]] as never), // prettier-ignore
      board = box(0, 0, 1000, 300),
      slot = box(-10, 100, 1020, 3),
      recess = box(-10, 94, 1020, 15),
      island = box(400, 200, 100, 50),
      lower = board.subtract(slot),
      upper = lower.subtract(recess).subtract(island),
      solid = layered(m, [board, lower, upper], [4, 11, 12])!;
    assert.ok(solid, 'the layers did not close');
    // 300,000 mm² × 12, less the slot 8 deep, the rest of the recess 1 deep and the island 1 deep.
    near(solid.volume(), 300000 * 12 - 1000 * 3 * 8 - 1000 * 12 - 100 * 50, 0.5);
    assert.equal(solid.genus(), 0);
  });
  await t.test('the board is not a mirror image: y runs up, x stays as drawn', () => {
    const raw = example('closed-tabletop-track'),
      { solids } = S.board(raw),
      g = raw.workspace.spaceGuide;
    near(solids[0].sizeMm[0], g.lengthMm, 0.01);
    near(solids[0].sizeMm[1], g.widthMm, 0.01);
    assert.ok(closed(solids[0]));
    // The lowest slot on the drawing (largest y) is the one nearest y = 0 in the file.
    const model = F.validateLayout(raw),
      ys = model.pieces.flatMap(p => F.bounds([p], model.definitions)[1] + F.bounds([p], model.definitions)[3]);
    const z = g.lengthMm && solids[0].points,
      face = Math.max(...z.filter((_: number, i: number) => i % 3 === 2)),
      cutY: number[] = [];
    for (let i = 0; i < z.length; i += 3)
      if (z[i + 2] === face && z[i + 1] > 0.1 && z[i + 1] < g.widthMm - 0.1) cutY.push(z[i + 1]);
    assert.ok(Math.min(...cutY) >= g.y + g.widthMm - Math.max(...ys) - 0.5);
  });
  await t.test('a table of boards gives a solid for each panel, together the whole table', () => {
    const raw = example('closed-tabletop-track'),
      whole = S.board(raw).solids[0].volumeMm3,
      g = raw.workspace.spaceGuide,
      half = g.lengthMm / 2,
      b = (id: string, x: number) => ({ id, name: id, x, y: 0, lengthMm: half, widthMm: g.widthMm, locked: false });
    g.shape = { version: 1, type: 'boards', boards: [b('left', 0), b('right', half)] };
    const { solids } = S.board(raw);
    assert.deepEqual(solids.map(s => s.name), ['panel-1', 'panel-2']); // prettier-ignore
    assert.ok(solids.every(closed));
    near((solids[0].volumeMm3 + solids[1].volumeMm3) / whole, 1, 0.0005);
    for (const s of solids) near(s.sizeMm[0], half, 0.01);
  });
  await t.test('flowing track and FreeForm drawings work too; raised ones are refused', () => {
    assert.ok(closed(S.board(example('closed-flowing-track')).solids[0]));
    assert.ok(closed(S.board(example('closed-freeform-circuit')).solids[0]));
    assert.throws(() => S.board(example('figure-eight-with-bridge')), /heights/);
    assert.throws(() => S.board(layout([up('a', 0, 0)], { [plastic.id]: plastic })), /routed section/);
  });
  await t.test('supports: the right height and slope, at every joint, and none under a flat piece', () => {
    const items = [up('flat', 0, 0), up('ramp', 350, 0, 70), up('top', 700, 70), up('top2', 1050, 70)],
      out = S.supports(layout(items, { [plastic.id]: plastic }), { depthMm: 25, everyMm: 350 });
    assert.ok(out.solids.every(closed));
    // Joints at x = 700 (end of the ramp), 1050 and 1400: the foot of the ramp is on the table.
    assert.deepEqual(
      out.places.map(p => Math.round(p.x)).sort((a, b) => a - b),
      [700, 1050, 1400]
    );
    assert.ok(out.places.every(p => Math.abs(p.heightMm - 60) < 0.01 && Math.abs(p.y - 100) < 0.01));
    const level = out.solids.find((_, i) => out.places.some(p => p.kind === i + 1 && !p.slopePct))!;
    near(level.sizeMm[2], 60, 0.01, 'height');
    near(level.sizeMm[1], 200, 0.01, 'width');
    near(level.sizeMm[0], 25, 0.01, 'depth');
    assert.equal(out.solids.reduce((n, s) => n + s.count, 0), out.places.length); // prettier-ignore
  });
  await t.test('the top of a support follows the slope: higher on the side the track climbs to', () => {
    const out = S.supports(layout([up('ramp', 0, 100, 170)], { [plastic.id]: plastic }), { depthMm: 40, everyMm: 350 }),
      s = out.solids[0],
      topAt = (side: number) => {
        let z = -Infinity;
        for (let i = 0; i < s.points.length; i += 3) if (Math.sign(s.points[i]) === side) z = Math.max(z, s.points[i + 2]); // prettier-ignore
        return z;
      };
    // 20 % over 40 mm is 8 mm.
    near(topAt(1) - topAt(-1), 8, 0.02);
    near((topAt(1) + topAt(-1)) / 2, 90, 0.02);
    assert.equal(out.places[0].slopePct > 0, true);
  });
  await t.test('a support steps aside for track that passes underneath, or says there is no room', () => {
    // A lower track crosses right under the joint of two raised pieces.
    const under = { ...up('under', 0, 0), x: 350 + 100, y: -75, angle: 90, elevation: undefined },
      items = [up('a', 0, 120), up('b', 350, 120), under],
      { places } = S.supports(layout(items, { [plastic.id]: plastic }));
    const [x0, , w] = F.bounds([under], { [plastic.id]: plastic });
    assert.ok(places.length >= 2);
    for (const p of places) assert.ok(p.x + 12.5 <= x0 + 0.01 || p.x - 12.5 >= x0 + w - 0.01, 'stands on the track: ' + p.x); // prettier-ignore
    // Track all along underneath leaves no place at all.
    const full = [up('a', 0, 120), up('low', 0, 0)],
      none = S.plan(full, { [plastic.id]: plastic });
    assert.equal(none.supports.length, 0);
    assert.ok(none.blocked.length);
  });
  await t.test('a flat track has nothing to support', () => {
    assert.throws(() => S.supports(layout([up('a', 0, 0)], { [plastic.id]: plastic })), /No piece is raised/);
  });
  F.Overlaps.use(null);
});
