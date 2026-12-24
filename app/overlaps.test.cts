const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  F: typeof import('./core.ts') = require('./core.ts'),
  T: typeof import('./templates.ts') = require('./templates.ts'),
  DT: typeof import('./design-tools.ts') = require('./design-tools.ts');
const O = F.Overlaps;
// The built-in packs, as the app loads them.
const w = globalThis as unknown as { window: { TRACK_PACKS?: { id: string; pieces: SF.PieceDefinition[] }[] } };
w.window = {};
require('./catalogue.js');
const packs = w.window.TRACK_PACKS!;
const defsOf = (pack: { pieces: SF.PieceDefinition[] }) =>
  Object.fromEntries(pack.pieces.filter(d => d.parameters).map(d => [d.id, F.validateDefinition(d)])) as SF.Definitions;
const carrera = defsOf(packs.find(p => p.id === 'slotforge.carrera-evolution-digital')!),
  straight = Object.values(carrera).find(d => d.parameters.type === 'straight' && d.parameters.lengthMm === 345)!;
const at = (id: string, x: number, y: number, angle = 0, extra: Partial<SF.PlacedPiece> = {}) =>
  ({ ...F.pose(straight), id, x, y, angle, ...extra }) as SF.PlacedPiece;
const height = (startMm: number, endMm = startMm) => ({
  elevation: { version: 1 as const, startMm, endMm, thicknessMm: 10, clearanceMm: 50 },
});

test('Without the library the check stays out of the way', () => {
  O.use(null);
  assert.equal(O.find([at('a', 0, 0), at('b', 50, 20)], carrera, F), null);
  assert.deepEqual(O.issues([at('a', 0, 0), at('b', 50, 20)], carrera, F), []);
});
test('With the library loaded', async t => {
  // The package offers only an ES module entry.
  const { default: Module } = (await import('manifold-3d' as string)) as {
    default: () => Promise<NonNullable<Parameters<typeof O.use>[0]>>;
  };
  const m = await Module();
  m.setup();
  O.use(m);
  await t.test('joined and side-by-side pieces only touch; crossed pieces overlap', () => {
    const joined = [at('a', 0, 0), at('b', 345, 0), at('s', 0, 198)];
    assert.deepEqual(O.find(joined, carrera, F), []);
    const found = O.find([...joined, at('o', 100, 50, 30)], carrera, F)!;
    assert.deepEqual(found.map(o => [...o.pieceIds].sort().join()).sort(), ['a,o', 'b,o', 'o,s']);
    // 200 mm of two 198 mm wide straights on top of each other: 199 x 197 mm after the margin on every side.
    const square = O.find([at('a', 0, 0), at('b', 145, 0)], carrera, F)!;
    assert.ok(Math.abs(square[0].areaMm2 - 199 * 197) < 1, String(square[0].areaMm2));
    assert.deepEqual(
      square[0].point.map(v => Math.round(v)),
      [245, 99]
    );
  });
  await t.test('mirrored pieces and curves are found the same way as plain ones', () => {
    const curve = Object.values(carrera).find(d => d.parameters.type === 'curve')!;
    for (const d of [straight, curve])
      for (const [a, b] of [
        [true, true],
        [true, false],
        [false, true],
      ]) {
        const place = (id: string, n: number, flip: boolean) => ({ ...F.pose(d), id, x: n, y: n, flip });
        const found = O.find([place('a', 0, a), place('b', 10, b)], carrera, F)!,
          same = O.find([place('a', 0, a), place('c', 0, a)], carrera, F)!;
        // A mirrored piece swings the other way, so it need not lie on a plain one; its own copy always does.
        if (a === b) assert.equal(found.length, 1, d.name);
        assert.equal(same.length, 1, d.name);
      }
    // A mirrored piece on a bridge still has its clearance checked.
    const list = F.Elevation.checks([at('a', 0, 0), at('o', 100, 150, 90, { ...height(30), flip: true })], carrera, F);
    assert.ok(list.some(i => i.code === 'height-clearance'));
  });
  await t.test('no built-in template overlaps itself, with or without borders', () => {
    let templates = 0;
    for (const pack of packs) {
      const defs = defsOf(pack);
      for (const k of T.forPack(pack as never, defs)) {
        const items = T.place(k.definitionIds, defs, F);
        assert.deepEqual(O.find(items, defs, F), [], `${pack.id} ${k.id}`);
        const plan = F.planBorders(items, items, defs);
        assert.deepEqual(O.find([...items, ...plan.added], defs, F), [], `${pack.id} ${k.id} with borders`);
        templates++;
      }
    }
    assert.ok(templates > 20);
  });
  await t.test('a flat overlap shows in Find problems with its place; a bridge has a clearance instead', () => {
    const flat = [at('a', 0, 0), at('o', 100, 50, 30)],
      list = DT.issues(flat, carrera, null).filter(i => i.code === 'overlap');
    assert.equal(list.length, 1);
    assert.match(list[0].message, /overlap by 24,\d{3} mm²/);
    assert.deepEqual(list[0].pieceIds, ['a', 'o']);
    const bridge = [at('a', 0, 0), at('o', 100, 50, 30, height(100))],
      high = DT.issues(bridge, carrera, null);
    assert.equal(high.filter(i => i.code === 'overlap').length, 0);
    assert.equal(
      high.find(i => i.code === 'overpass')!.message,
      'Bridge clearance: 90.0 mm below the upper deck; 50 mm required.'
    );
    const level = DT.issues([at('a', 0, 0, 0, height(0)), at('o', 100, 50, 30)], carrera, null);
    assert.match(level.find(i => i.code === 'height-clearance')!.message, /raise one by at least 60 mm/);
  });
  await t.test('a big layout with heights is checked completely', () => {
    // 2,000 straights in rows 300 mm apart, two of them crossing far apart in height.
    const items = Array.from({ length: 2000 }, (_, i) =>
      at('p' + i, (i % 50) * 345, Math.floor(i / 50) * 300, 0, height(0))
    );
    items.push(at('x', 500, 40, 90, height(200)));
    const list = F.Elevation.checks(items, carrera, F);
    assert.equal(list.filter(i => i.code === 'height-budget').length, 0);
    assert.ok(list.some(i => i.code === 'overpass'));
  });
  O.use(null);
});
