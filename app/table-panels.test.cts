require('./pdf-node.cts');
const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  F: typeof import('./core.ts') = require('./core.ts'),
  I: typeof import('./integration.ts') = require('./integration.ts'),
  C: typeof import('./cad-export.ts') = require('./cad-export.ts'),
  P: typeof import('./table-panel-export.ts') = require('./table-panel-export.ts'),
  PDF: typeof import('./table-panel-pdf.ts') = require('./table-panel-pdf.ts'),
  T = F.Routed.Table,
  B = T.Boards;
type Board = import('./table-boards.ts').Board;
type BoardShape = import('./table-boards.ts').BoardShape;
type SpaceGuide = import('./core.ts').SpaceGuide;
type CadPath = import('./cad-export.ts').CadPath;
type Vec = Parameters<typeof C.arc>[0];
const close = (a: number, b: number, t = 1e-6) => assert.ok(Math.abs(a - b) < t, `${a} != ${b}`),
  board = (id: string, x = 0, y = 0, l = 500, w = 400): Board => ({
    id,
    name: id,
    x,
    y,
    lengthMm: l,
    widthMm: w,
    locked: false,
  }),
  table = (boards: Board[]): SpaceGuide => ({
    x: 100,
    y: -50,
    ...B.extent(boards),
    locked: true,
    kind: 'table',
    shape: { type: 'boards', version: 1, boards },
  });
function fixture() {
  const d = F.Routed.definition(F.Routed.settings({ constructionMode: 'table' }), { type: 'straight', lengthMm: 1000 });
  return {
    format: 'slotforge.layout',
    version: 1,
    title: 'Panel test',
    definitions: [d],
    pieces: [{ ...F.pose(d), id: 'road', x: 100, y: 0 }],
    workspace: { spaceGuide: table([board('a'), board('b', 500)]) },
  };
}
const length = (p: CadPath) => {
  let n = 0;
  for (let i = 0; i < p.points.length - (p.closed ? 0 : 1); i++) {
    const a = p.points[i],
      b = p.points[(i + 1) % p.points.length];
    n += p.bulges[i] ? C.arc(a, b, p.bulges[i]).radius * Math.abs(4 * Math.atan(p.bulges[i])) : F.dist(a, b);
  }
  return n;
};
test('Spread paths stay widened when clipped into panels, and draft.12 takes precedence over boards', () => {
  const s = F.Routed.settings({ ...F.Routed.defaults, constructionMode: 'table', laneCount: 4, laneSpacingMm: 100 }),
    d = F.Routed.definition(s, {
      type: 'routed-spline',
      controlPointsMm: [
        [0, 0],
        [600, 0],
        [1200, 0],
        [1800, 0],
      ],
      squeeze: { version: 3, mode: 'spread', shape: 'apex', spacingMm: 140, anchorLane: 'centre' },
    }),
    raw = {
      format: 'slotforge.layout',
      version: 1,
      title: 'Spread panels',
      definitions: [d],
      pieces: [{ ...F.pose(d), id: 'p', x: 100, y: 350 }],
      workspace: { spaceGuide: table([board('a', 0, 0, 900, 800), board('b', 900, 0, 900, 800)]) },
    },
    prepared = P.prepare(raw, { conductors: true }),
    a = P.panel(prepared, 'a'),
    b = P.panel(prepared, 'b');
  assert.equal(I.prepare(raw).integration.contractVersion, I.SPREAD_CONTRACT);
  for (const panel of [a, b]) {
    const slots = panel.paths.filter(p => p.layer === 'SLOT_CENTRES');
    assert.equal(slots.length, 4);
    const ends = slots.map(p => (panel === a ? p.points.at(-1) : p.points[0]));
    for (let i = 1; i < 4; i++) close(F.dist(ends[i - 1]!, ends[i]!), 140);
    assert.ok(panel.paths.filter(p => p.layer === 'BRAID_EDGES').length >= 16);
  }
  const total = [a, b]
    .flatMap(p => p.paths.filter(q => q.layer === 'SLOT_CENTRES'))
    .reduce((sum, p) => sum + length(p), 0);
  close(
    total,
    d.geometry.lanePaths.reduce((sum, p) => sum + p.lengthMm, 0),
    0.001
  );
});
test('Board union removes internal seams but retains external concavity and holes', () => {
  const g = table([board('a'), board('b', 500)]);
  assert.equal(T.contours(g).length, 1);
  assert.equal(T.contours(g)[0].length, 4);
  close(T.clearance(g, [600, 150]), 200);
  assert.equal(
    T.fits(
      g,
      [
        [400, 100],
        [800, 100],
      ],
      false,
      100
    ),
    true
  );
  const ring = table([
    board('top', 0, 0, 1000, 100),
    board('bottom', 0, 900, 1000, 100),
    board('left', 0, 100, 100, 800),
    board('right', 900, 100, 100, 800),
  ]);
  assert.equal(T.contours(ring).length, 2);
  assert.equal(T.contains(ring, [600, 450]), false);
  assert.equal(
    T.fits(ring, [
      [150, 450],
      [1050, 450],
    ]),
    false
  );
  assert.equal(T.contains(ring, [150, 0]), true);
});
test('Disconnected and corner-touching boards have separate contours without invented connecting edges', () => {
  for (const b of [board('b', 500, 400), board('b', 600, 0)]) {
    const g = table([board('a'), b]);
    assert.equal(T.contours(g).length, 2);
    assert.equal(
      T.fits(g, [
        [350, 150],
        [850, 350],
      ]),
      false
    );
  }
});
test('Board dimensions, IDs, locks, unknown metadata and count validate strictly', () => {
  const g = table([board('a')]);
  assert.deepEqual(F.validateSpaceGuide(g), g);
  for (const change of [
    b => (b.x = -1),
    b => (b.lengthMm = 9),
    b => (b.widthMm = Infinity),
    b => (b.name = '<'.repeat(81)),
    b => (b.locked = 1),
    b => (b.angle = 10),
    // any: deliberately invalid edits, to test the validator
  ] satisfies ((b: Record<string, any>) => unknown)[]) {
    const bad = structuredClone(g);
    change(bad.shape!.boards![0]);
    assert.throws(() => F.validateSpaceGuide(bad));
  }
  const dup = structuredClone(g);
  dup.shape!.boards!.push({ ...dup.shape!.boards![0] });
  assert.throws(() => F.validateSpaceGuide(dup), /unique ID/);
});
test('Snapping joins edges and aligns corners, while splitting retains shared dimensions', () => {
  const a = board('a'),
    b = board('b', 509, 7);
  const snapped = B.snap(b, [a], 15);
  assert.equal(snapped.x, 500);
  assert.equal(snapped.y, 0);
  const parts = B.split(a, 'x', 180, ['a1', 'a2']);
  assert.equal(parts[1].x, 180);
  assert.equal(parts[0].lengthMm + parts[1].lengthMm, 500);
  assert.throws(() => B.split({ ...a, locked: true }, 'x', 100, ['a1', 'a2']), /Unlock/);
  assert.throws(() => B.split(a, 'x', 499, ['a1', 'a2']));
  // issues() reads only the boards of a shape.
  assert.equal(B.issues({ boards: [a, board('b', 450)] } as BoardShape).length, 1);
  assert.equal(B.issues({ boards: [a] } as BoardShape, { lengthMm: 400, widthMm: 500 }).length, 0);
});
test('Board tables survive save/import, negotiate draft.11 and retain route identity', () => {
  const raw = fixture(),
    out = I.prepare(raw),
    back = I.importLayout(out);
  assert.equal(out.integration.contractVersion, I.PANELS_CONTRACT);
  assert.equal(out.version, 1);
  assert.deepEqual(back.workspace!.spaceGuide, raw.workspace.spaceGuide);
  assert.deepEqual(I.prepare(out), out);
  const lock = structuredClone(out);
  lock.workspace!.spaceGuide!.shape!.boards![0].locked = true;
  lock.workspace!.spaceGuide!.shape!.boards![0].name = 'Renamed';
  assert.equal(I.prepare(lock).design.revision, out.design.revision);
  const moved = structuredClone(out);
  moved.workspace!.spaceGuide!.shape!.boards![0].x = 10;
  moved.workspace!.spaceGuide!.shape!.boards![0].lengthMm = 490;
  assert.notEqual(I.prepare(moved).design.revision, out.design.revision);
  assert.deepEqual(I.prepare(moved).timing, out.timing);
});
test('Board resizing scales origins and dimensions and respects locks', () => {
  const g = { ...table([board('a'), board('b', 500)]), locked: false },
    large = F.resizeSpaceGuide(g, 1000, 400, true);
  assert.equal(large.shape!.boards![1].x, 1000);
  assert.equal(large.shape!.boards![0].lengthMm, 1000);
  const locked = structuredClone(g);
  locked.shape!.boards![0].locked = true;
  assert.throws(() => F.resizeSpaceGuide(locked, 100, 0), /Unlock/);
});
test('CAD table outlines use the real union, not the bounding box or individual seams', () => {
  const raw = fixture();
  raw.workspace.spaceGuide = table([board('a', 0, 0, 1000, 200), board('b', 0, 200, 400, 400)]);
  const m = C.build(raw);
  assert.equal(m.paths.filter(p => p.layer === 'TABLE').length, 1);
  assert.equal(m.paths.find(p => p.layer === 'TABLE')!.points.length, 6);
});
test('Per-panel slots and braid edges are geometrically clipped with shared seam coordinates', () => {
  const raw = fixture(),
    before = structuredClone(raw),
    prepared = P.prepare(raw, { conductors: true, slotEdges: true }),
    a = P.panel(prepared, 'a'),
    b = P.panel(prepared, 'b');
  assert.deepEqual(raw, before);
  for (const m of [a, b]) {
    assert.deepEqual(m.bounds, [0, 0, 500, 400]);
    assert.ok(m.paths.every(p => p.points.every(([x, y]) => x >= 0 && x <= 500 && y >= 0 && y <= 400)));
    assert.equal(m.paths.filter(p => p.layer === 'SLOT_CENTRES').length, 2);
    assert.equal(m.paths.filter(p => p.layer === 'BRAID_EDGES').length, 8);
    assert.ok(m.paths.find(p => p.layer === 'TABLE')!.closed);
  }
  for (const lane of a.paths.filter(p => p.layer === 'SLOT_CENTRES')) {
    const end = lane.points.at(-1);
    close(end![0], 500);
    assert.ok(
      b.paths.some(p => p.layer === 'SLOT_CENTRES' && Math.abs(p.points[0][1] - end![1]) < 1e-6 && p.points[0][0] === 0)
    );
  }
  assert.doesNotMatch(C.serializeSVG(a), /clipPath|mask|<image/);
  assert.match(C.serializeDXF(a), /\$INSUNITS\r\n\s*70\r\n4/);
});
test('Clipped arcs preserve their circle, length, major sweeps and mirrored direction', () => {
  for (const bulge of [Math.tan(Math.PI / 8), -Math.tan(Math.PI / 8), 2, -2]) {
    const path = {
        layer: 'SLOT_CENTRES',
        points: [
          [0, 0],
          [1000, 0],
        ],
        bulges: [bulge, 0],
        closed: false,
      },
      left = P.clipPath(path, { x: -2000, y: -4000, lengthMm: 2500, widthMm: 8000 }),
      right = P.clipPath(path, { x: 500, y: -4000, lengthMm: 2500, widthMm: 8000 });
    close(
      [...left, ...right].reduce((sum, p) => sum + length(p), 0),
      length(path),
      1e-5
    );
    const original = C.arc(...(path.points as [Vec, Vec]), bulge);
    for (const p of [...left, ...right])
      for (let i = 0; i < p.points.length - 1; i++) {
        const clipped = C.arc(p.points[i], p.points[i + 1], p.bulges[i]);
        close(clipped.radius, original.radius);
        close(F.dist(clipped.center, original.center), 0);
        assert.equal(Math.sign(p.bulges[i]), Math.sign(bulge));
      }
  }
});
test('Boundary tangencies, outside paths and paths along seams do not create spurious fragments', () => {
  const r = { x: 0, y: 0, lengthMm: 100, widthMm: 100 };
  assert.equal(P.clipSegment([-10, -10], [0, 0], 0, r).length, 0);
  assert.equal(P.clipSegment([-10, -10], [110, -10], 0, r).length, 0);
  assert.equal(P.clipSegment([-10, 0], [110, 0], 0, r).length, 1);
  const path = {
    layer: 'SLOT_CENTRES',
    points: [
      [10, 10],
      [90, 10],
      [90, 90],
      [10, 90],
    ],
    bulges: [0, 0, 0, 0],
    closed: true,
  };
  assert.equal(P.clipPath(path, r)[0].closed, true);
});
test('Panel export rejects overlaps and elevated layouts without altering originals', () => {
  const raw = fixture();
  raw.workspace.spaceGuide.shape!.boards![1].x = 400;
  assert.throws(() => P.prepare(raw), /overlapping/);
  raw.workspace.spaceGuide.shape!.boards![1].x = 500;
  raw.pieces[0].elevation = { version: 1, startMm: 0, endMm: 100, thicknessMm: 12, clearanceMm: 50 };
  assert.throws(() => P.prepare(raw), /flat layouts/);
});
test('Zero-height metadata remains flat and a panel can export just its outline', () => {
  const raw = fixture();
  raw.pieces[0].elevation = { version: 1, startMm: 0, endMm: 0, thicknessMm: 12, clearanceMm: 50 };
  const p = P.prepare(raw, {
    slots: false,
    slotEdges: false,
    conductors: false,
    surfaces: false,
    timing: false,
    table: false,
  });
  assert.deepEqual(
    P.panel(p, 'a').paths.map(p => p.layer),
    ['TABLE']
  );
});
test('FreeForm panel clipping preserves total lane lengths and closed-loop geometry', () => {
  const s = F.Routed.settings({ laneCount: 2, constructionMode: 'table' }),
    m = F.FreeForm.oval(s);
  m.nodes[0].heightMm = 0;
  const d = F.FreeForm.definition(m, s),
    p = F.pose(d),
    b = d.geometry.boundsMm,
    w = b[2] + 200,
    h = b[3] + 200,
    g = table([board('a', 0, 0, w / 2, h), board('b', w / 2, 0, w / 2, h)]);
  g.x = b[0] - 100;
  g.y = b[1] - 100;
  const raw = { format: 'slotforge.layout', version: 1, definitions: [d], pieces: [p], workspace: { spaceGuide: g } },
    prepared = P.prepare(raw, { conductors: true, slotEdges: true }),
    panels = ['a', 'b'].map(id => P.panel(prepared, id));
  for (const layer of ['SLOT_CENTRES', 'SLOT_EDGES', 'BRAID_EDGES']) {
    const original = prepared.drawing.paths.filter(p => p.layer === layer).reduce((n, p) => n + length(p), 0),
      cut = panels
        .flatMap(p => p.paths)
        .filter(p => p.layer === layer)
        .reduce((n, p) => n + length(p), 0);
    close(cut, original, 1e-5);
  }
  assert.ok(prepared.drawing.paths.filter(p => p.layer === 'SLOT_CENTRES').every(p => p.closed));
});
test('Assembly report contains an overview and one page per panel; ZIP uses valid CRC records', () => {
  const p = P.prepare(fixture()),
    pdf = PDF.create(p);
  assert.equal(pdf.pages, 3);
  assert.equal(Buffer.from(pdf.bytes).subarray(0, 5).toString(), '%PDF-');
  const manifest = P.manifest(p);
  assert.deepEqual(manifest.panels[1].originMm, [600, -50]);
  const zip = P.zip([
    { name: 'assembly.pdf', data: pdf.bytes },
    { name: 'unicode-é.txt', data: '123456789' },
  ]);
  assert.equal(new DataView(zip.buffer).getUint32(0, true), 0x04034b50);
  const tail = new DataView(zip.buffer, zip.length - 22);
  assert.equal(tail.getUint32(0, true), 0x06054b50);
  assert.equal(tail.getUint16(10, true), 2);
  const central = tail.getUint32(16, true),
    view = new DataView(zip.buffer),
    second = central + 46 + 'assembly.pdf'.length;
  assert.equal(view.getUint32(second + 16, true), 0xcbf43926);
  assert.throws(() => P.zip([{ name: '../escape', data: '' }]), /Invalid/);
});
