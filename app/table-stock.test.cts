require('./pdf-node.cts');
const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  S: typeof import('./table-stock.ts') = require('./table-stock.ts'),
  B: typeof import('./table-boards.ts') = require('./table-boards.ts'),
  F: typeof import('./core.ts') = require('./core.ts'),
  I: typeof import('./integration.ts') = require('./integration.ts'),
  P: typeof import('./table-panel-export.ts') = require('./table-panel-export.ts'),
  C: typeof import('./cad-export.ts') = require('./cad-export.ts'),
  PDF: typeof import('./table-panel-pdf.ts') = require('./table-panel-pdf.ts');
type Board = import('./table-boards.ts').Board;
type BoardShape = import('./table-boards.ts').BoardShape;
type StockPlan = import('./table-stock.ts').StockPlan;
const b = (id: string, w: number, h: number, x = 0, y = 0): Board => ({
    id,
    name: id,
    x,
    y,
    lengthMm: w,
    widthMm: h,
    locked: false,
  }),
  // any: raw settings; the tests also pass malformed fields, to test the validator
  settings = (o: Record<string, any>) => ({ ...S.defaults, ...o }),
  near = (a: number, b: number, t = 1e-6) => assert.ok(Math.abs(a - b) < t, `${a} != ${b}`);
function validPlan(plan: StockPlan, boards: Board[]) {
  const placed = plan.sheets.flatMap(s => s.placements);
  assert.equal(new Set(placed.map(p => p.id)).size, placed.length);
  assert.equal(placed.length + plan.unplaced.length, boards.length);
  const s = plan.settings;
  for (const sheet of plan.sheets)
    for (const [p, i] of sheet.placements.map((p, i) => [p, i] as const)) {
      const source = boards.find(b => b.id === p.id);
      assert.deepEqual(
        [p.lengthMm, p.widthMm],
        p.rotationDeg === 90 ? [source!.widthMm, source!.lengthMm] : [source!.lengthMm, source!.widthMm]
      );
      assert.ok(p.x >= s.marginMm - 1e-6 && p.y >= s.marginMm - 1e-6);
      assert.ok(
        p.x + p.lengthMm <= s.sheetLengthMm - s.marginMm + 1e-6 && p.y + p.widthMm <= s.sheetWidthMm - s.marginMm + 1e-6
      );
      for (const q of sheet.placements.slice(i + 1))
        assert.ok(
          p.x + p.lengthMm + s.gapMm <= q.x + 1e-6 ||
            q.x + q.lengthMm + s.gapMm <= p.x + 1e-6 ||
            p.y + p.widthMm + s.gapMm <= q.y + 1e-6 ||
            q.y + q.widthMm + s.gapMm <= p.y + 1e-6
        );
    }
}
test('Stock settings reject invalid dimensions, hidden extra fields and impossible margins', () => {
  assert.deepEqual(S.settings(), S.defaults);
  for (const change of [
    { sheetLengthMm: NaN },
    { gapMm: -1 },
    { marginMm: 610 },
    { version: 2 },
    { allowRotation: 1 },
    { extra: true },
    { transportWidthMm: 9 },
  ])
    assert.throws(() => S.settings(settings(change)));
});
test('Automatic split covers a 10 x 5 metre table exactly without moving the table or input', () => {
  const input = [b('large', 10000, 5000, 200, 300)],
    before = structuredClone(input),
    s = S.suggest(input, S.defaults);
  assert.deepEqual(input, before);
  assert.equal(s.changed.length, 1);
  assert.ok(s.boards.length > 1 && s.boards.length <= 128);
  near(
    s.boards.reduce((n, b) => n + b.lengthMm * b.widthMm, 0),
    50000000
  );
  // issues() reads only the boards of a shape.
  assert.equal(B.issues({ boards: s.boards } as BoardShape).length, 0);
  assert.equal(Math.min(...s.boards.map(b => b.x)), 200);
  assert.equal(Math.max(...s.boards.map(b => b.x + b.lengthMm)), 10200);
  assert.equal(Math.max(...s.boards.map(b => b.y + b.widthMm)), 5300);
  assert.ok(s.boards.every(b => S.issues(b, S.defaults).length === 0));
  validPlan(S.pack(s.boards, S.defaults), s.boards);
});
test('Split preview preserves fitting and locked boards, flags blockers and protects the panel limit', () => {
  const locked = { ...b('locked', 5000, 2000), locked: true },
    small = b('small', 500, 300, 6000),
    p = S.suggest([locked, small], S.defaults);
  assert.deepEqual(p.boards, [locked, small]);
  assert.equal(p.blocked.length, 1);
  assert.throws(
    () => S.suggest([b('too-large', 50000, 50000)], settings({ sheetLengthMm: 100, sheetWidthMm: 100, marginMm: 0 })),
    /128/
  );
});
test('Split IDs are deterministic and unique even against existing generated-looking IDs', () => {
  const input = [b('a', 3000, 1000), b('a-split-1-1', 100, 100, 4000)],
    one = S.suggest(input, S.defaults),
    two = S.suggest(input, S.defaults);
  assert.deepEqual(one, two);
  assert.equal(new Set(one.boards.map(b => b.id)).size, one.boards.length);
});
test('Transport limits influence splitting separately from sheet orientation', () => {
  const p = S.suggest(
    [b('a', 2000, 1000)],
    settings({ sheetLengthMm: 3000, sheetWidthMm: 2000, transportLengthMm: 800, transportWidthMm: 600 })
  );
  assert.ok(p.boards.length >= 6);
  assert.ok(p.boards.every(b => S.issues(b, p.settings).length === 0));
});
test('Stock nesting uses rotation only when allowed and respects exact margins and gaps', () => {
  const boards = [b('turn', 1100, 2200), b('small', 500, 500, 1200)],
    s = settings({ sheetLengthMm: 2440, sheetWidthMm: 1220, transportLengthMm: 50000, transportWidthMm: 50000 });
  const plan = S.pack(boards, s);
  assert.equal(plan.unplaced.length, 0);
  assert.equal(plan.sheets[0].placements.find(p => p.id === 'turn')!.rotationDeg, 90);
  validPlan(plan, boards);
  assert.equal(S.pack(boards, { ...s, allowRotation: false }).unplaced.length, 1);
  assert.deepEqual(S.pack(boards, s), plan);
});
test('Gap reserves space between pieces without shrinking finished sizes or consuming outer margins twice', () => {
  const boards = [b('a', 100, 100), b('b', 100, 100, 100)],
    s = settings({ sheetLengthMm: 226, sheetWidthMm: 120, marginMm: 10, gapMm: 6 });
  const plan = S.pack(boards, s);
  assert.equal(plan.sheets.length, 1);
  validPlan(plan, boards);
  near(plan.panelAreaMm2, 20000);
  assert.equal(S.pack(boards, { ...s, sheetLengthMm: 225 }).sheets.length, 2);
});
test('Randomized bounded layouts have no lost panels, overlaps or gap violations', () => {
  let seed = 17;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  for (let n = 0; n < 20; n++) {
    const boards = Array.from({ length: 30 }, (_, i) =>
        b('b' + i, 50 + Math.floor(random() * 2300), 50 + Math.floor(random() * 1500), i * 2500)
      ),
      s = settings({ gapMm: n % 7, marginMm: n % 20, allowRotation: n % 2 === 0 });
    validPlan(S.pack(boards, s), boards);
  }
});
function fixture() {
  const raw = structuredClone(
      require('../integration/slotforge-timing/routed-examples/closed-routed-oval.slotforge.json')
    ),
    g: { x: number; y: number; lengthMm: number; widthMm: number; locked: boolean; kind: string; shape: BoardShape } = {
      x: -1000,
      y: -1000,
      lengthMm: 4000,
      widthMm: 3000,
      locked: true,
      kind: 'table',
      shape: { type: 'boards', version: 1, boards: [b('a', 4000, 3000)] },
    };
  g.shape.boards = S.suggest(g.shape.boards, S.defaults).boards;
  g.shape.planning = { ...S.defaults };
  raw.workspace.spaceGuide = g;
  return raw;
}
test('Saved sheet settings round-trip without changing track, routes or physical revisions', () => {
  const raw = fixture(),
    before = I.prepare(raw),
    changed = structuredClone(before);
  changed.workspace!.spaceGuide!.shape!.planning!.gapMm = 10;
  const out = I.prepare(changed);
  assert.equal(out.integration.contractVersion, I.PANELS_CONTRACT);
  assert.equal(out.design.revision, before.design.revision);
  assert.deepEqual(out.preparedGeometry, before.preparedGeometry);
  assert.deepEqual(
    I.importLayout(out).workspace!.spaceGuide!.shape!.planning,
    changed.workspace!.spaceGuide!.shape!.planning
  );
  changed.workspace!.spaceGuide!.shape!.planning!.gapMm = -1;
  assert.throws(() => I.importLayout(changed));
});
test('Stock export transforms the clipped paths rigidly including arcs and panel outlines', () => {
  const raw = fixture();
  raw.workspace.spaceGuide.shape.planning.sheetLengthMm = 1220;
  raw.workspace.spaceGuide.shape.planning.sheetWidthMm = 2440;
  const prepared = P.prepare(raw, { conductors: true }),
    before = structuredClone(prepared),
    result = P.stock(prepared);
  assert.deepEqual(prepared, before);
  assert.ok(result.drawings.length);
  let rotated = false;
  for (const m of result.drawings) {
    assert.ok(m.paths.some(p => p.layer === 'STOCK_SHEET'));
    for (const placement of m.stockSheet.placements) {
      const original = P.panel(prepared, placement.id);
      rotated ||= placement.rotationDeg === 90;
      for (const path of original.paths) {
        const actual = m.paths.find(p => p.id === 'panel-' + placement.number + '-' + path.id);
        assert.deepEqual(actual!.bulges, path.bulges);
        for (let i = 0; i < path.points.length; i++) {
          const [x, y] = path.points[i],
            expected =
              placement.rotationDeg === 90
                ? [placement.x + original.bounds[3] - y, placement.y + x]
                : [placement.x + x, placement.y + y];
          near(F.dist(actual!.points[i], expected), 0);
        }
      }
    }
    assert.match(C.serializeSVG(m), /STOCK_SHEET/);
    assert.match(C.serializeDXF(m), /STOCK_SHEET/);
  }
  assert.ok(rotated);
  const manifest = P.stockManifest(prepared, result);
  assert.equal(manifest.stock!.sheets.length, result.drawings.length);
  assert.equal(
    PDF.create(prepared, { stock: result }).pages,
    1 + prepared.table.shape.boards.length + result.drawings.length
  );
});
test('Stock export requires an explicit fitting plan; panels remain available when it fails', () => {
  const raw = fixture();
  delete raw.workspace.spaceGuide.shape.planning;
  const a = P.prepare(raw);
  assert.throws(() => P.stock(a), /Save sheet settings/);
  raw.workspace.spaceGuide.shape.planning = settings({ sheetLengthMm: 100, sheetWidthMm: 100, marginMm: 0 });
  const p = P.prepare(raw);
  assert.throws(() => P.stock(p), /do not fit/);
  assert.ok(P.panel(p, p.table.shape.boards[0].id).paths.length);
});
test('A plan that three orders cannot make still finds the fewest sheets, the same way every time', () => {
  const sizes = [[1160, 680], [1250, 300], [570, 280], [800, 540], [920, 250], [860, 490]], // prettier-ignore
    boards = sizes.map(([lengthMm, widthMm], i) => ({
      id: 'b' + i,
      name: 'b' + i,
      x: 0,
      y: 0,
      lengthMm,
      widthMm,
      locked: false,
    })),
    plan = S.pack(boards, S.defaults);
  assert.equal(plan.sheets.length, 1);
  assert.equal(plan.fewest, true);
  assert.equal(plan.sheets.flatMap(s => s.placements).length, boards.length);
  assert.deepEqual(S.pack(boards, S.defaults), plan);
});
