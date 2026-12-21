const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  F: typeof import('./core.ts') = require('./core.ts'),
  T: typeof import('./design-tools.ts') = require('./design-tools.ts'),
  K: typeof import('./templates.ts') = require('./templates.ts'),
  S: typeof import('./space.ts') = require('./space.ts');
type SpaceGuide = import('./core.ts').SpaceGuide;
const w = globalThis as unknown as { window: { TRACK_PACKS?: { id: string; pieces: SF.PieceDefinition[] }[] } };
w.window = {};
require('./catalogue.js');
const pack = w.window.TRACK_PACKS!.find(p => p.id === 'slotforge.carrera-evolution-digital')!,
  defs = Object.fromEntries(
    pack.pieces.filter(d => d.parameters).map(d => [d.id, F.validateDefinition(d)])
  ) as SF.Definitions,
  oval = () => K.place(K.forPack(pack as never, defs)[0].definitionIds, defs, F),
  straight = Object.values(defs).find(d => d.parameters.type === 'straight' && d.parameters.lengthMm === 345)!;
const line = (n: number, angle = 0): SF.PlacedPiece[] =>
  Array.from({ length: n }, (_, i) => {
    const [x, y] = F.point([i * 345, 0], { x: 0, y: 0, angle, flip: false } as never);
    return { ...F.pose(straight), id: 'p' + i, x, y, angle, flip: false };
  });
const guide = (lengthMm: number, widthMm: number, extra: object = {}) =>
  F.validateSpaceGuide({ x: 500, y: -200, lengthMm, widthMm, locked: false, ...extra }) as SpaceGuide;
const near = (a: number, b: number, by: number, what = '') => assert.ok(Math.abs(a - b) <= by, `${what} ${a} for ${b}`);
/** Every corner of the track lies in the space. */
const inside = (items: SF.PlacedPiece[], space: SpaceGuide) =>
  items.every(p => F.outline(defs[p.definitionId]).every(v => F.Routed.Table.contains(space, F.point(v, p), 0.2)));

test('The smallest room is found at the angle the track lies at', () => {
  for (const angle of [0, 17, 45, 90, 133]) {
    const room = S.smallestRoom(line(3, angle), defs)!;
    near(room.lengthMm, 1035, 0.01);
    near(room.widthMm, 200, 0.01);
    // Turning by the angle it gives lays the track straight again.
    const b = F.bounds(S.moved(line(3, angle), { x: 0, y: 0, angle: room.angle }).items, defs);
    near(Math.max(b[2], b[3]), 1035, 0.01);
    near(Math.min(b[2], b[3]), 200, 0.01);
  }
  assert.equal(S.smallestRoom([], defs), null);
});
test('A rectangle needs no library: exact fits count, too small does not, and a diagonal is used when it must', () => {
  F.Overlaps.use(null);
  const fit = S.findPlace(line(3, 90), defs, guide(1035, 200))!;
  assert.ok(fit);
  assert.ok(inside(S.moved(line(3, 90), fit).items, guide(1035, 200)));
  assert.equal(S.findPlace(line(3), defs, guide(1034, 200)), null);
  // 1,035 × 200 mm does not go straight into 1,000 × 1,000 mm, but it does from corner to corner.
  const diagonal = S.findPlace(line(3), defs, guide(1000, 1000))!;
  assert.ok(diagonal && diagonal.angle % 90 !== 0);
  assert.ok(inside(S.moved(line(3), diagonal).items, guide(1000, 1000)));
  // The room left over is shared out on both sides.
  near(S.findPlace(line(3), defs, guide(1135, 500))!.spareMm, 50, 0.01);
});
test('With the library loaded', async t => {
  const { default: Module } = (await import('manifold-3d' as string)) as {
    default: () => Promise<NonNullable<Parameters<typeof F.Overlaps.use>[0]>>;
  };
  const m = await Module();
  m.setup();
  F.Overlaps.use(m);

  await t.test('surfaces: joined pieces add up, and the space loses what the track covers', () => {
    const items = line(3).map(p => ({ ...p, x: p.x + 600, y: 0 })),
      a = S.areas(items, defs, guide(3000, 1000))!;
    near(a.trackMm2, 3 * 345 * 200, 1);
    near(a.freeMm2!, 3000 * 1000 - 3 * 345 * 200, 1);
    // A piece on top of another covers nothing extra.
    near(S.areas([...items, { ...items[0], id: 'twice' }], defs, null)!.trackMm2, 3 * 345 * 200, 1);
  });
  await t.test('how far pieces stick out, plastic track included', () => {
    const space = guide(1000, 600),
      items = [
        { ...line(1)[0], x: 600, y: 0 },
        { ...line(1)[0], id: 'out', x: 1200, y: 0 },
      ];
    const out = S.sticksOut(items, defs, space)!;
    assert.equal(out.length, 1);
    assert.equal(out[0].pieceId, 'out');
    near(out[0].overMm, 45, 0.01);
    const issue = T.issues(items, defs, space).find(i => i.code === 'space')!;
    assert.match(issue.message, /sticks out of your space, by up to 45 mm/);
    assert.ok(!T.issues(items.slice(0, 1), defs, space).some(i => i.code === 'space'));
  });
  await t.test('an L-shaped room: the track goes round the missing corner, never through it', () => {
    // An L-shaped track only fits with its bend round that corner.
    const corner = [...line(4), ...line(3, 90).map(p => ({ ...p, id: 'q' + p.id, x: p.x + 200, y: p.y + 200 }))],
      room = (side: string) =>
        guide(2000, 1500, { shape: { type: 'l', corner: side, cutoutLengthMm: 1600, cutoutWidthMm: 1150 } });
    for (const side of ['top-right', 'top-left', 'bottom-right', 'bottom-left']) {
      const place = S.findPlace(corner, defs, room(side))!;
      assert.ok(place, side);
      assert.ok(inside(S.moved(corner, place).items, room(side)), side);
      assert.ok(place.spareMm >= 40, side + place.spareMm);
    }
    // With a wider missing part there is no place left.
    assert.equal(
      S.findPlace(
        corner,
        defs,
        guide(2000, 1500, { shape: { type: 'l', corner: 'top-right', cutoutLengthMm: 1850, cutoutWidthMm: 1350 } })
      ),
      null
    );
  });
  await t.test('an oval finds a place on a table of boards, clear of the hole in it', () => {
    const b = (id: string, x: number, y: number, lengthMm: number, widthMm: number) => ({
        id,
        name: id,
        x,
        y,
        lengthMm,
        widthMm,
        locked: false, // prettier-ignore
      }),
      size = F.bounds(oval(), defs),
      wide = Math.ceil(size[2]) + 400,
      high = Math.ceil(size[3]) + 400,
      // A frame of boards: the oval's infield can lie over the hole, its road cannot.
      table = guide(wide, high, {
        kind: 'table',
        shape: {
          type: 'boards',
          version: 1,
          boards: [b('t', 0, 0, wide, 600), b('b', 0, high - 600, wide, 600), b('l', 0, 600, 700, high - 1200), b('r', wide - 700, 600, 700, high - 1200)], // prettier-ignore
        },
      }),
      place = S.findPlace(oval(), defs, table)!;
    assert.ok(place);
    assert.deepEqual(S.sticksOut(S.moved(oval(), place).items, defs, table), []);
  });
  await t.test('moving keeps the loop closed and every piece the same', () => {
    const items = S.moved(oval(), { x: 123, y: -45, angle: 33 }).items;
    assert.ok(F.routes(items, defs).closed);
    assert.deepEqual(items.map(p => p.definitionId), oval().map(p => p.definitionId)); // prettier-ignore
  });
  await t.test('borders that would lie on other track are left out, the rest stay', () => {
    const items = oval(),
      plan = F.planBorders(items, items, defs);
    assert.deepEqual(F.Overlaps.clearOf(items, plan.added, defs, F), { clear: plan.added, blocked: 0 });
    // A second straight right beside the first: the borders between them have no room.
    const pair = [line(1)[0], { ...line(1)[0], id: 'beside', y: 200 }],
      crowded = F.planBorders(pair, pair, defs),
      r = F.Overlaps.clearOf(pair, crowded.added, defs, F);
    assert.equal(crowded.added.length, 4);
    assert.equal(r.blocked, 2);
    assert.deepEqual(F.Overlaps.find([...pair, ...r.clear], defs, F), []);
  });
  await t.test('overlaps to draw: at one height yes, over a high enough bridge no', () => {
    const over = (h: number) => ({
      ...line(1)[0],
      id: 'over',
      x: 200,
      y: -50,
      angle: 90,
      elevation: { version: 1 as const, startMm: h, endMm: h, thicknessMm: 10, clearanceMm: 50 },
    });
    assert.equal(F.Overlaps.trouble([line(1)[0], { ...over(0), elevation: undefined }], defs, F).length, 1);
    assert.equal(F.Overlaps.trouble([line(1)[0], over(30)], defs, F).length, 1);
    assert.equal(F.Overlaps.trouble([line(1)[0], over(80)], defs, F).length, 0);
  });
  await t.test('Find problems tells when cars would touch, or that the car has the wrong scale', () => {
    const codes = (width: number) =>
      T.issues(oval(), defs, null, { widthMm: width, lengthMm: 141 }).map(i => i.code).filter(c => c.startsWith('car')); // prettier-ignore
    assert.deepEqual(codes(56), []);
    assert.deepEqual(codes(97), ['car-lanes']);
    assert.deepEqual(codes(150), ['car-scale']);
  });
  F.Overlaps.use(null);
});
