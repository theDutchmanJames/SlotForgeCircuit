const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  F: typeof import('./core.ts') = require('./core.ts'),
  T: typeof import('./design-tools.ts') = require('./design-tools.ts'),
  K: typeof import('./templates.ts') = require('./templates.ts'),
  G: typeof import('./gap-search.ts') = require('./gap-search.ts');
const w = globalThis as unknown as { window: { TRACK_PACKS?: { id: string; pieces: SF.PieceDefinition[] }[] } };
w.window = {};
require('./catalogue.js');
const pack = w.window.TRACK_PACKS!.find(p => p.id === 'slotforge.carrera-evolution-digital')!,
  carrera = Object.fromEntries(
    pack.pieces.filter(d => d.parameters).map(d => [d.id, F.validateDefinition(d)])
  ) as SF.Definitions,
  oval = () => K.place(K.forPack(pack as never, carrera)[0].definitionIds, carrera, F);
const road = (parameters: Record<string, unknown>, id = 'custom:road') =>
  F.validateDefinition({
    id,
    name: 'Road',
    pack: 'Test',
    family: 'custom',
    parameters: { type: 'straight', lengthMm: 400, widthMm: 200, laneCount: 2, laneSpacingMm: 90, ...parameters },
  } as never);
const mm = (message: string) => Number(/(\d+) mm/.exec(message)![1]);

test('Car envelope with the geometry library', async t => {
  const { default: Module } = (await import('manifold-3d' as string)) as {
    default: () => Promise<NonNullable<Parameters<typeof F.Overlaps.use>[0]>>;
  };
  const m = await Module();
  m.setup();
  F.Overlaps.use(m);

  await t.test('on a straight the overlap is the car width less the lane spacing', () => {
    const d = road({}),
      p = F.pose(d),
      check = (widthMm: number, drift = 0) =>
        T.clearance([p], { [d.id]: d }, null, { widthMm, lengthMm: 140 }, drift).filter(i => i.code === 'car-lanes');
    assert.equal(check(100).length, 1);
    assert.ok(Math.abs(mm(check(100)[0].message) - 10) <= 1);
    assert.equal(check(89).length, 0);
    // Room for sliding counts on both cars.
    assert.ok(Math.abs(mm(check(80, 10)[0].message) - 10) <= 1);
  });
  await t.test('in a bend the car needs more room than on a straight, as geometry says', () => {
    const d = road({ type: 'curve', innerRadiusMm: 200, angleDeg: 60, lengthMm: undefined }),
      p = F.pose(d),
      // The outer lane's car reaches in to its own radius less half its width; the inner lane's car reaches
      // out to its front corner.
      inner = 200 + 100 - 45,
      outer = inner + 90,
      need = (width: number) => Math.hypot(inner + width / 2, 70) - (outer - width / 2),
      found = T.clearance([p], { [d.id]: d }, null, { widthMm: 85, lengthMm: 140 }, 0);
    assert.ok(need(85) > 3);
    assert.equal(found.length, 1);
    assert.ok(Math.abs(mm(found[0].message) - need(85)) <= 1.5, found[0].message + ' for ' + need(85));
    // The same car fits on the straight.
    const s = road({});
    assert.equal(T.clearance([F.pose(s)], { [s.id]: s }, null, { widthMm: 85, lengthMm: 140 }).length, 0);
  });
  await t.test('mirrored and turned pieces give the same answer', () => {
    const d = road({ type: 'curve', innerRadiusMm: 200, angleDeg: 60, lengthMm: undefined }),
      say = (extra: Partial<SF.PlacedPiece>) =>
        T.clearance([{ ...F.pose(d), ...extra }], { [d.id]: d }, null, { widthMm: 85, lengthMm: 140 }).map(
          i => i.message
        );
    assert.deepEqual(say({ flip: true, angle: 77, x: 900, y: -300 }), say({}));
  });
  await t.test('how far a car sticks out over the table', () => {
    const d = road({}),
      table = F.validateSpaceGuide({ kind: 'table', x: 0, y: 0, lengthMm: 1000, widthMm: 600, locked: false } as never),
      at = (y: number) =>
        T.clearance([{ ...F.pose(d), x: 300, y }], { [d.id]: d }, table, { widthMm: 60, lengthMm: 140 }).filter(
          i => i.code === 'car-table'
        );
    assert.equal(at(100).length, 0);
    // The first slot is 55 mm from the road's edge: at y = -40 it is 15 mm from the table's edge.
    assert.equal(at(-40).length, 1);
    assert.ok(Math.abs(mm(at(-40)[0].message) - 15) <= 1, at(-40)[0].message);
  });
  await t.test('a bridge with room underneath is fine, one without is not', () => {
    const d = road({}),
      over = (h: number) => ({
        ...F.pose(d),
        id: 'over',
        x: 250,
        y: -100,
        angle: 90,
        elevation: { ...F.Elevation.settings(), startMm: h, endMm: h },
      }),
      check = (h: number) =>
        T.clearance([{ ...F.pose(d), id: 'under' }, over(h)], { [d.id]: d }, null, { widthMm: 50, lengthMm: 140 });
    assert.equal(check(100).length, 0);
    assert.ok(check(30).length);
  });
  await t.test('a normal oval has no conflicts, and one drawn area per lane', () => {
    const items = oval(),
      size = { widthMm: 56, lengthMm: 141 };
    assert.deepEqual(T.clearance(items, carrera, null, size), []);
    const svg = T.overlay(items, carrera, { envelope: true, ...size });
    assert.equal(svg.match(/<path/g)!.length, 2);
    assert.ok(!svg.includes('car-clash') && !svg.includes('<rect'));
    assert.ok(T.overlay(items, carrera, { envelope: true, lengthMm: 141, widthMm: 110 }).includes('car-clash'));
    // The same problem on every straight and every curve: a line for each, naming all their pieces.
    const wide = T.clearance(items, carrera, null, { widthMm: 110, lengthMm: 141 });
    assert.equal(wide.length, 2);
    assert.equal(new Set(wide.flatMap(i => i.pieceIds!)).size, items.length);
    assert.match(wide.map(i => i.message).join(), /\d+ × /);
  });
  await t.test('2,000 pieces are checked completely', () => {
    const one = oval(),
      b = F.bounds(one, carrera),
      items: SF.PlacedPiece[] = [];
    for (let i = 0; items.length + one.length <= 2000; i++)
      for (const p of one)
        items.push({
          ...p,
          id: p.id + '-' + i,
          x: p.x + (i % 10) * (b[2] + 200),
          y: p.y + Math.floor(i / 10) * (b[3] + 200),
        });
    const started = performance.now(),
      found = T.clearance(items, carrera, null, { widthMm: 56, lengthMm: 141 });
    assert.deepEqual(found, []);
    assert.ok(performance.now() - started < 20000);
    console.log(items.length + ' pieces: ' + Math.round(performance.now() - started) + ' ms');
  });
  await t.test('gap suggestions that would lie on the track come last and say so', () => {
    const items = oval().slice(2),
      ports = F.connections(items, carrera).open,
      out = T.gapSuggestions(items, carrera, ports[0], ports[1], Object.values(carrera));
    assert.ok(out.found.length);
    assert.equal(out.found[0].overlaps, false);
    const flags = out.found.map(f => f.overlaps);
    assert.deepEqual(
      flags,
      flags.slice().sort((a, b) => Number(a) - Number(b))
    );
    for (const f of out.found.filter(f => !f.overlaps))
      assert.ok(F.routes([...items, ...f.items], f.definitions).closed);
  });
  F.Overlaps.use(null);
});
test('The gap search fills a gap of seven pieces', () => {
  // Without a run of seven, starting after the first piece, only a long search closes the oval again.
  const all = oval(),
    items = [all[0], ...all.slice(8)],
    ports = F.connections(items, carrera).open;
  assert.equal(ports.length, 2);
  const started = performance.now(),
    out = T.gapSuggestions(items, carrera, ports[0], ports[1], Object.values(carrera));
  console.log('7-piece gap: ' + out.visited + ' tried in ' + Math.round(performance.now() - started) + ' ms, ' + out.found.map(f => f.items.length)); // prettier-ignore
  assert.ok(out.found.length);
  for (const f of out.found) assert.ok(F.routes([...items, ...f.items], f.definitions).closed);
});
test('The search from both ends finds what trying everything finds', () => {
  const moves = [
      { dx: 100, dy: 0, turn: 0 },
      { dx: 70, dy: 30, turn: 45 },
      { dx: 70, dy: -30, turn: -45 },
    ],
    rad = Math.PI / 180,
    go = (route: number[]) =>
      route.reduce(
        (s, i) => {
          const m = moves[i],
            c = Math.cos(s.heading * rad),
            n = Math.sin(s.heading * rad);
          return { x: s.x + m.dx * c - m.dy * n, y: s.y + m.dx * n + m.dy * c, heading: s.heading + m.turn };
        },
        { x: 0, y: 0, heading: 0 }
      );
  // Every route of 1–6 pieces is a goal: the search must reach it with no more pieces than that.
  let tried = 0;
  for (let code = 1; code < 3 ** 6; code += 7) {
    const route = [...code.toString(3)].map(Number),
      goal = go(route),
      out = G.searchGap({ x: 0, y: 0, heading: 0 }, goal, moves, { depth: 6 });
    assert.ok(out.routes.length, route.join());
    assert.ok(out.routes[0].length <= route.length);
    for (const r of out.routes) {
      const end = go(r);
      assert.ok(Math.hypot(end.x - goal.x, end.y - goal.y) < 0.2);
    }
    tried++;
  }
  assert.ok(tried > 90);
  assert.equal(G.searchGap({ x: 0, y: 0, heading: 0 }, { x: 33, y: 7, heading: 3 }, moves).routes.length, 0);
  assert.equal(
    G.searchGap({ x: 0, y: 0, heading: 0 }, { x: 333, y: 7, heading: 3 }, moves, { budget: 5 }).limited,
    true
  );
});
