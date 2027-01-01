// Special track: crossovers, crossings, pit lanes, adapters and trackside items, measured like other pieces.
const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  F: typeof import('./core.ts') = require('./core.ts'),
  I: typeof import('./integration.ts') = require('./integration.ts'),
  A: typeof import('../track-packs/tools/approximate.ts') = require('../track-packs/tools/approximate.ts');

const def = (id: string, family = 'slotforge.carrera-evolution-digital') =>
  F.validateDefinition({ id, name: id, family, status: 'nominal', parameters: A.approximate(id) || base[id] });
const base: Record<string, SF.PieceParameters> = {
  straight: { type: 'straight', lengthMm: 345, widthMm: 198, laneCount: 2, laneSpacingMm: 99 },
  curve: { type: 'curve', innerRadiusMm: 198, angleDeg: 60, widthMm: 198, laneCount: 2, laneSpacingMm: 99 },
  pitStraight: { type: 'straight', lengthMm: 345, widthMm: 99, laneCount: 1 },
};
/** Pieces joined end to end: each one's end a (or `from`) onto the previous piece's end b (or `to`). */
function chain(defs: SF.Definitions, ids: string[], steps: { from?: number; to?: number }[] = []) {
  const pieces: SF.PlacedPiece[] = [];
  ids.forEach((id, i) => {
    let p: SF.PlacedPiece = { ...F.pose(defs[id]), id: 'p' + i };
    if (i) {
      const prev = pieces[i - 1],
        target = F.ports(prev, defs)[steps[i]?.to ?? 1];
      p = F.join(p, defs[id], steps[i]?.from ?? 0, target);
    }
    pieces.push(p);
  });
  return pieces;
}
test('A crossover closes the loop: each lane drives both, coming back after two laps', () => {
  const defs = { straight: def('straight'), curve: def('curve'), 'carrera:20517': def('carrera:20517') },
    oval = ['straight', 'curve', 'curve', 'curve', 'straight', 'curve', 'curve', 'curve'],
    plain = I.laps(chain(defs, oval), defs),
    crossed = I.laps(chain(defs, ['carrera:20517', ...oval.slice(1)]), defs);
  assert.equal(plain.closed, true);
  assert.equal(crossed.closed, true);
  assert.equal(crossed.routes.length, 2);
  for (const r of crossed.routes) {
    assert.equal(r.laps, 2);
    // Two laps: once round each lane, the crossover a little longer than the straight it replaces.
    const both = plain.routes[0].lengthMm + plain.routes[1].lengthMm;
    assert.ok(r.lengthMm > both && r.lengthMm < both + 50, String(r.lengthMm));
  }
  // Timing follows one lane per car, so it gets no routes for this layout.
  const out = I.prepare({
    format: 'slotforge.layout',
    version: 1,
    definitions: Object.values(defs),
    pieces: chain(defs, ['carrera:20517', ...oval.slice(1)]),
  });
  assert.equal(out.track.lanes.length, 0);
  assert.equal(out.integration.contractVersion, I.PIECES_CONTRACT);
});
test('A pit lane hangs off the loop: the lap closes with or without it, and the pit lane is no lap of its own', () => {
  const defs = {
      straight: def('straight'),
      curve: def('curve'),
      pitStraight: def('pitStraight'),
      'carrera:30356-entry': def('carrera:30356-entry'),
      'carrera:30356-exit': def('carrera:30356-exit'),
    },
    ids = [
      'carrera:30356-entry',
      'straight',
      'carrera:30356-exit',
      ...['curve', 'curve', 'curve', 'straight', 'straight', 'straight', 'curve', 'curve', 'curve'],
    ],
    loop = chain(defs, ids),
    without = I.laps(loop, defs);
  assert.equal(without.closed, true, without.reason);
  assert.equal(without.routes.length, 2);
  // The branch end of the entry is open until the pit lane is built.
  assert.ok(F.connections(loop, defs).open.some(q => q.branch));
  // Build the pit lane: one single-lane straight from the entry's branch end, which then meets the exit's.
  const entryBranch = F.ports(loop[0], defs)[2],
    pit = F.join({ ...F.pose(defs.pitStraight), id: 'pit' }, defs.pitStraight, 0, entryBranch),
    exitBranch = F.ports(loop[2], defs)[2];
  assert.ok(F.dist(F.ports(pit, defs)[1].position, exitBranch.position) < 0.15, 'the pit lane meets the exit');
  const withPit = I.laps([...loop, pit], defs);
  assert.equal(withPit.closed, true, withPit.reason);
  assert.equal(withPit.loops, 1);
  assert.deepEqual(
    withPit.routes.map(r => Math.round(r.lengthMm)),
    without.routes.map(r => Math.round(r.lengthMm))
  );
  assert.ok(!withPit.routes.some(r => r.sections.some(s => s.pieceId === 'pit')));
});
test('A crossing is passed once on each road, in a figure of eight', () => {
  // The roads cross 116 mm from one end and 293 mm from the other; lobes of six 45° bends of that radius join them.
  const cross = def('scalextric:C8210', 'x'),
    [small, large] = [116, 293].map(r =>
      F.validateDefinition({
        id: 'bend' + r,
        name: 'bend',
        family: 'x',
        parameters: {
          type: 'curve',
          innerRadiusMm: r - 78,
          angleDeg: 45,
          widthMm: 156,
          laneCount: 2,
          laneSpacingMm: 78,
        },
      })
    ),
    defs: SF.Definitions = { [cross.id]: cross, [small.id]: small, [large.id]: large },
    pieces: SF.PlacedPiece[] = [{ ...F.pose(cross), id: 'x' }];
  const lobe = (from: number, to: number, left: boolean, bend: SF.PieceDefinition) => {
    let end = F.ports(pieces[0], defs)[from];
    for (let k = 0; k < 6; k++) {
      const p = F.join({ ...F.pose(bend), id: 'b' + from + k, flip: left }, bend, 0, end);
      pieces.push(p);
      end = F.ports(p, defs)[1];
    }
    return F.dist(end.position, F.ports(pieces[0], defs)[to].position);
  };
  // East end round to the north end turning left; south end round to the west end turning right.
  assert.ok(lobe(1, 2, true, small) < 0.01);
  assert.ok(lobe(3, 0, false, large) < 0.01);
  const net = I.laps(pieces, defs);
  assert.equal(net.closed, true, net.reason);
  assert.equal(net.routes.length, 2);
  for (const r of net.routes) {
    assert.equal(r.sections.filter(s => s.pieceId === 'x').length, 2);
    assert.equal(r.laps, undefined);
  }
});
test('Scalextric pit kits: entry and exit are separate, so the pit lane can be any length', () => {
  const wide = { widthMm: 156, laneCount: 2, laneSpacingMm: 78 },
    make = (id: string, parameters: SF.PieceParameters) =>
      F.validateDefinition({ id, name: id, family: 'x', parameters }),
    part = (kit: string, end: string) => ({ ...def(`scalextric:${kit}-${end}`, 'x'), id: end });
  for (const kit of ['C7014', 'C7015']) {
    const defs: SF.Definitions = {
      S: make('S', { type: 'straight', lengthMm: 350, ...wide }),
      H: make('H', { type: 'straight', lengthMm: 175, ...wide }),
      C: make('C', { type: 'curve', innerRadiusMm: 214, angleDeg: 45, ...wide }),
      entry: part(kit, 'entry'),
      exit: part(kit, 'exit'),
      single: make('single', { type: 'straight', lengthMm: 175, widthMm: 78, laneCount: 1, laneSpacingMm: 78 }),
    };
    // Each piece is one and a half straights long, as on the real kit.
    for (const end of ['entry', 'exit']) assert.equal(defs[end].geometry.boundsMm[2], 525);
    for (const between of [0, 2, 3]) {
      const turn = ['C', 'C', 'C', 'C'],
        half = Array<string>(between).fill('S'),
        loop = chain(defs, ['entry', ...half, 'exit', ...turn, 'S', 'S', 'S', ...half, ...turn]),
        pit: SF.PlacedPiece[] = [];
      let end = F.ports(loop[0], defs)[2];
      assert.equal(end.branch, true);
      for (let i = 0; i < between * 2; i++) {
        const p = F.join({ ...F.pose(defs.single), id: 'pit' + i }, defs.single, 0, end);
        pit.push(p);
        end = F.ports(p, defs)[1];
      }
      const exit = F.ports(loop[between + 1], defs)[2];
      assert.ok(F.dist(end.position, exit.position) < 0.01, `${kit}, ${between} straights between`);
      const net = I.laps([...loop, ...pit], defs);
      assert.equal(net.closed, true, net.reason);
      assert.equal(net.routes.length, 2);
      assert.equal(F.connections([...loop, ...pit], defs).open.length, 0, 'no loose ends');
    }
  }
});
test('A turnout has a second two-lane road end, and the lap runs straight past it', () => {
  const turnout = def('carrera-go:61618', 'x'),
    [a, b, c] = turnout.geometry.connectors;
  assert.equal(turnout.geometry.connectors.length, 3);
  assert.deepEqual([a.branch, b.branch, c.branch], [undefined, undefined, true]);
  assert.equal(c.outwardAngleDeg, 45);
  assert.equal(c.lanes.length, 2);
  // The road that leaves takes an ordinary straight.
  const straight = F.validateDefinition({
      id: 's',
      name: 's',
      family: 'x',
      parameters: { type: 'straight', lengthMm: 342, widthMm: 114, laneCount: 2, laneSpacingMm: 60 },
    }),
    defs: SF.Definitions = { [turnout.id]: turnout, s: straight },
    first = { ...F.pose(turnout), id: 't' },
    side = F.join({ ...F.pose(straight), id: 's' }, straight, 0, F.ports(first, defs)[2]);
  assert.equal(F.connections([first, side], defs).links.size, 2);
});
test('A lane change can run along a straight diagonal, as measured on the Carrera 30343', () => {
  const d = def('carrera:30343'),
    [route] = d.geometry.alternateLanePaths!,
    // any: the crossing part of the route, a cubic curve
    c = route.segments.find(s => (s as any).type === 'cubic') as any,
    at = (t: number, k: number) =>
      (1 - t) ** 3 * c.from[k] +
      3 * (1 - t) ** 2 * t * c.control1[k] +
      3 * (1 - t) * t * t * c.control2[k] +
      t ** 3 * c.to[k];
  assert.equal(d.parameters.switchEaseMm, 48, 'the check of a definition keeps it');
  // Share of the way across, by distance from the entry end.
  for (const [mm, share] of [
    [131, 0.03],
    [345, 0.41],
    [381, 0.5],
    [631, 0.97],
  ]) {
    let t = 0;
    while (at(t, 0) < mm) t += 0.0005;
    const across = (at(t, 1) - c.from[1]) / (c.to[1] - c.from[1]);
    assert.ok(Math.abs(across - share) < 0.04, mm + ' mm: ' + across.toFixed(3));
  }
});
test('Adapters join two track systems, and nothing else joins the far end', () => {
  const policar = F.validateDefinition({
      id: 'pc',
      name: 'pc',
      family: 'slotforge.policar',
      parameters: { type: 'straight', lengthMm: 179, widthMm: 179, laneCount: 2, laneSpacingMm: 90 },
    }),
    ninco = F.validateDefinition({
      id: 'n',
      name: 'n',
      family: 'slotforge.ninco',
      parameters: { type: 'straight', lengthMm: 200, widthMm: 180, laneCount: 2, laneSpacingMm: 90 },
    }),
    adapter = def('policar:P006', 'slotforge.policar'),
    defs = { pc: policar, n: ninco, a: { ...adapter, id: 'a' } },
    [p, a, n] = chain(defs, ['pc', 'a', 'n']);
  const ports = F.ports(a, defs);
  assert.equal(ports[0].family, 'slotforge.policar');
  assert.equal(ports[1].family, 'slotforge.ninco');
  assert.ok(F.compatible(ports[0], F.ports(p, defs)[1]));
  assert.ok(F.compatible(ports[1], F.ports(n, defs)[0]));
  assert.ok(!F.compatible(ports[1], F.ports(p, defs)[0]));
  assert.equal(F.connections([p, a, n], defs).open.length, 2);
});
test('Every approximated pack piece builds, draws, and keeps its lanes inside its outline', () => {
  for (const [pack, pieces] of Object.entries(A.TABLE))
    for (const id of Object.keys(pieces)) {
      const d = def(pack + ':' + id, 'slotforge.' + pack);
      assert.ok(F.drawBody(d).length > 20, id);
      assert.ok(F.drawBody(d, true).length > 20, id);
      const [x, y, w, h] = d.geometry.boundsMm;
      for (const l of d.geometry.lanePaths)
        for (const q of [l.start, l.end])
          assert.ok(q[0] >= x - 0.01 && q[0] <= x + w + 0.01 && q[1] >= y - 0.01 && q[1] <= y + h + 0.01, id);
      for (const c of d.geometry.connectors) assert.ok(c.lanes.length >= 1 || d.parameters.type === 'scenery', id);
    }
});
