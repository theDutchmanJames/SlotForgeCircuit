// Special track: crossovers, crossings, pit lanes, adapters and trackside items, measured like other pieces.
const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  F: typeof import('./core.ts') = require('./core.ts'),
  I: typeof import('./integration.ts') = require('./integration.ts'),
  A: typeof import('../track-packs/tools/approximate.ts') = require('../track-packs/tools/approximate.ts');

const def = (id: string, family = 'slotforge.carrera-evolution-digital') =>
  F.validateDefinition({ id, name: id, family, status: 'nominal', parameters: A.approximate(id) || base[id] });
const base: Record<string, SF.PieceParameters> = {
  straight: { type: 'straight', lengthMm: 345, widthMm: 200, laneCount: 2, laneSpacingMm: 100 },
  curve: { type: 'curve', innerRadiusMm: 200, angleDeg: 60, widthMm: 200, laneCount: 2, laneSpacingMm: 100 },
  pitStraight: { type: 'straight', lengthMm: 345, widthMm: 100, laneCount: 1 },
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
  // Lobes of six 45° bends with a 204 mm centre radius run from one end of the crossing round to the next.
  const cross = def('scalextric:C8210', 'x'),
    bend = F.validateDefinition({
      id: 'bend',
      name: 'bend',
      family: 'x',
      parameters: { type: 'curve', innerRadiusMm: 126, angleDeg: 45, widthMm: 156, laneCount: 2, laneSpacingMm: 78 },
    }),
    defs: SF.Definitions = { [cross.id]: cross, bend },
    pieces: SF.PlacedPiece[] = [{ ...F.pose(cross), id: 'x' }];
  const lobe = (from: number, to: number, left: boolean) => {
    let end = F.ports(pieces[0], defs)[from];
    for (let k = 0; k < 6; k++) {
      const p = F.join({ ...F.pose(bend), id: 'b' + from + k, flip: left }, bend, 0, end);
      pieces.push(p);
      end = F.ports(p, defs)[1];
    }
    return F.dist(end.position, F.ports(pieces[0], defs)[to].position);
  };
  // East end round to the north end turning left; south end round to the west end turning right.
  assert.ok(lobe(1, 2, true) < 0.01);
  assert.ok(lobe(3, 0, false) < 0.01);
  const net = I.laps(pieces, defs);
  assert.equal(net.closed, true, net.reason);
  assert.equal(net.routes.length, 2);
  for (const r of net.routes) {
    assert.equal(r.sections.filter(s => s.pieceId === 'x').length, 2);
    assert.equal(r.laps, undefined);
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
