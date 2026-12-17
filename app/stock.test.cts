const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  C: typeof import('./custom-packs.ts') = require('./custom-packs.ts'),
  F: typeof import('./core.ts') = require('./core.ts'),
  T: typeof import('./design-tools.ts') = require('./design-tools.ts'),
  G: typeof import('./piece-guess.ts') = require('./piece-guess.ts');

// The built-in packs, as the app loads them.
const w = globalThis as unknown as { window: { TRACK_PACKS?: { id: string; pieces: SF.PieceDefinition[] }[] } };
w.window = {};
require('./catalogue.js');
const packs = w.window.TRACK_PACKS!;
const scalextric = packs.find(p => p.id === 'slotforge.scalextric-sport-digital')!;
const bySku = (sku: string) => scalextric.pieces.find(d => d.sku === sku)!;

test('stock is saved with the library, survives a reload and is left out when empty', () => {
  const straight = bySku('C8205'),
    key = T.inventoryKey(straight);
  let library = C.setStock(C.empty(), key, 50);
  assert.equal(library.stock![key], 50);
  const saved = C.serialize(library);
  assert.equal(saved.version, 2, 'older versions of Circuit can still read the library');
  assert.deepEqual({ ...C.read(JSON.parse(JSON.stringify(saved))).stock }, { [key]: 50 });
  library = C.setStock(library, key, 0);
  assert.equal('stock' in C.serialize(library), false);
  assert.equal(C.read(C.serialize(C.empty())).stock, undefined);
});
test('stock counts are whole numbers from 0 to 100,000, and bad saved stock is refused', () => {
  assert.equal(C.setStock(C.empty(), 'k', 12.7).stock!.k, 12);
  assert.equal(C.setStock(C.empty(), 'k', 999999).stock!.k, 100000);
  assert.equal(C.setStock(C.empty(), 'k', -3).stock!.k, undefined);
  const saved = C.serialize(C.empty());
  for (const stock of [{ k: -1 }, { k: 1.5 }, { k: 'many' }, [3], { k: 100001 }])
    assert.throws(() => C.read({ ...saved, stock }), /stock|Owned quantities/);
});
test('the parts list counts stock against what the track needs, by product code', () => {
  const straight = bySku('C8205'),
    defs: SF.Definitions = { [straight.id]: straight },
    items = [1, 2, 3].map(i => ({ id: 'p' + i, definitionId: straight.id, x: 0, y: 0, angle: 0 }) as SF.PlacedPiece),
    stock = C.setStock(C.empty(), T.inventoryKey(straight), 2).stock!,
    [row] = T.inventory(items, defs, stock);
  assert.equal(row.used, 3);
  assert.equal(row.owned, 2);
  assert.equal(row.missing, 1);
  // A copy keeps the product code and connectors, so it shares the original's stock.
  const copy = F.validateDefinition({ ...straight, id: 'custom:copy', status: 'user-defined' });
  assert.equal(T.inventoryKey(copy), T.inventoryKey(straight));
});
test('every picture-only catalogue piece can be copied from a starting guess the piece form can build', () => {
  let pictures = 0;
  for (const pack of packs)
    for (const d of pack.pieces) {
      if (d.parameters) continue;
      pictures++;
      const guess = G.startingShape(d, pack.pieces),
        built = F.validateDefinition({
          id: 'custom:guess',
          name: d.name,
          family: d.family,
          parameters: guess.parameters,
        });
      assert.ok(built.geometry.boundsMm[2] > 0, d.name);
      assert.ok(
        ['straight', 'curve', 'lane-left', 'lane-right', 'lane-both', 'straight-border', 'curve-border'].includes(
          guess.shape
        ),
        d.name + ': ' + guess.shape
      );
    }
  assert.ok(pictures > 100);
});
test('starting guesses use the pack road, the radius in the name and published lengths', () => {
  const guess = (sku: string, name?: string) =>
    G.startingShape(name ? scalextric.pieces.find(d => d.name === name)! : bySku(sku), scalextric.pieces);
  const pit = guess('C7014');
  assert.equal(pit.shape, 'lane-left');
  assert.equal(pit.parameters.widthMm, 156);
  assert.equal(pit.parameters.laneSpacingMm, 78);
  assert.equal(guess('C7015').shape, 'lane-right');
  const changer = guess('C7036');
  assert.equal(changer.shape, 'lane-both');
  assert.equal(changer.parameters.lengthMm, 525);
  const outer = guess('C8228');
  assert.equal(outer.shape, 'curve-border');
  assert.equal(outer.parameters.side, 'outer');
  assert.equal(outer.parameters.innerRadiusMm, 214 + 156, 'outside the R2 road');
  const inner = guess('C8225');
  assert.equal(inner.parameters.side, 'inner');
  assert.equal(inner.parameters.innerRadiusMm! + inner.parameters.widthMm, 214, 'inside the R2 road');
  const banked = guess('C8297');
  assert.equal(banked.shape, 'curve');
  assert.equal(banked.parameters.innerRadiusMm, 370);
  assert.equal(banked.parameters.angleDeg, 45);
  assert.equal(guess('', 'Side-swipe transition · in').parameters.lengthMm, 350);
  assert.equal(guess('C8222').parameters.lengthMm, 175);
  // A measured piece starts from its own measurements.
  assert.deepEqual(guess('C8206').parameters, bySku('C8206').parameters);
});
