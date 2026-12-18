const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  CP: typeof import('./custom-packs.ts') = require('./custom-packs.ts'),
  F: typeof import('./core.ts') = require('./core.ts');
import type { CustomLibrary } from './custom-packs.ts';
/** The empty starter pack plus one pack of your own with two pieces. */
function library(): CustomLibrary {
  const d = F.Routed.definition(F.Routed.settings(), { type: 'straight', lengthMm: 900 }),
    first = CP.addRouted(CP.empty(), d, { packName: 'My inventory' }),
    second = CP.addRouted(first.library, d, { packId: first.pack.id });
  return second.library;
}
test('Deleting a pack removes it and its pieces, leaves the input library and keeps the stock counts', () => {
  const lib = CP.setStock(library(), 'C8205', 50),
    before = CP.serialize(lib),
    mine = lib.packs[1],
    next = CP.removePack(lib, mine.id);
  assert.deepEqual(CP.serialize(lib), before);
  assert.equal(
    next.packs.some(p => p.id === mine.id),
    false
  );
  assert.equal(next.stock!.C8205, 50);
  assert.equal(next.activePackId, next.packs[0].id);
  assert.deepEqual(CP.read(CP.serialize(next)), next);
});
test('Deleting the last pack leaves only the hidden starter pack, which older versions can still read', () => {
  const lib = library(),
    once = CP.removePack(lib, lib.packs[1].id),
    last = CP.removePack(once, 'custom');
  assert.equal(last.packs.length, 1);
  assert.equal(CP.placeholder(last, last.packs[0]), true);
  assert.deepEqual(CP.read(CP.serialize(last)), last);
});
test('The starter pack shows until you delete your last pack, and again once it has pieces', () => {
  const lib = library();
  assert.equal(CP.placeholder(lib, lib.packs[0]), false);
  const last = CP.removePack(CP.removePack(lib, lib.packs[1].id), 'custom');
  assert.equal(CP.placeholder(last, last.packs[0]), true);
  assert.equal(CP.placeholder(last, { ...last.packs[0], pieces: lib.packs[1].pieces }), false);
});
test('A pack that is no longer there cannot be deleted', () => {
  assert.throws(() => CP.removePack(library(), 'custom-pack-gone'), /no longer available/);
});
