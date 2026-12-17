const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  Q: typeof import('./quick-pieces.ts') = require('./quick-pieces.ts');

test('Recent tiles keep their place; a new piece takes the tile used longest ago', () => {
  let r = Q.readRecent(null);
  for (const id of ['a', 'b', 'c', 'd', 'e', 'f']) r = Q.use(r, 'pack', id);
  assert.deepEqual(r.pack.slots, ['a', 'b', 'c', 'd', 'e', 'f']);
  // Placing a piece already shown moves nothing.
  r = Q.use(r, 'pack', 'a');
  assert.deepEqual(r.pack.slots, ['a', 'b', 'c', 'd', 'e', 'f']);
  // b is now the oldest: g takes its tile.
  r = Q.use(r, 'pack', 'g');
  assert.deepEqual(r.pack.slots, ['a', 'g', 'c', 'd', 'e', 'f']);
  assert.equal(r.pack.lru[0], 'g');
  // Saved and read back.
  assert.deepEqual({ ...Q.readRecent(JSON.parse(JSON.stringify(r))) }, JSON.parse(JSON.stringify(r)));
});

test('an older Recent save, a plain list per pack, still reads', () => {
  const r = Q.readRecent({ pack: ['x', 'y', 'x', 3, 'z'] });
  assert.deepEqual(r.pack, { slots: ['x', 'y', 'z'], lru: ['x', 'y', 'z'] });
  assert.deepEqual({ ...Q.readRecent('nonsense') }, {});
});

test('favourites toggle in order and stay within their size', () => {
  let f = Q.readFavourites(null);
  f = Q.toggle(f, 'pack', 'a');
  f = Q.toggle(f, 'pack', 'b');
  assert.deepEqual(f.pack, ['a', 'b']);
  f = Q.toggle(f, 'pack', 'a');
  assert.deepEqual(f.pack, ['b']);
  for (let i = 0; i < 40; i++) f = Q.toggle(f, 'pack', 'p' + i);
  assert.equal(f.pack.length, Q.FAVOURITES_SIZE);
  assert.deepEqual({ ...Q.readFavourites({ pack: ['a', 1, 'a'], empty: [] }) }, { pack: ['a'] });
});

test('pieces left reads as a plain sentence', () => {
  assert.equal(Q.leftText(undefined, 3), '');
  assert.equal(Q.leftText(50, 38), '12 of 50 left');
  assert.equal(Q.leftText(50, 50), 'all 50 used');
  assert.equal(Q.leftText(50, 53), '3 short of 50');
});
