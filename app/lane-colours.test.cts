const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  L: typeof import('./lane-colours.ts') = require('./lane-colours.ts');

test('saved lane colours are checked, and anything missing or invalid keeps its default', () => {
  assert.deepEqual(L.read(null), L.DEFAULTS);
  assert.deepEqual(L.read('#ff0000'), L.DEFAULTS);
  const read = L.read(['#00FF00', 'red', 12, '<script>']);
  assert.equal(read[0], '#00ff00');
  assert.deepEqual(read.slice(1), L.DEFAULTS.slice(1));
  assert.equal(read.length, 8);
});
test('choosing a colour changes one lane, and lanes past the eighth repeat the colours', () => {
  const mine = L.set(L.DEFAULTS, 2, '#123456');
  assert.equal(mine[2], '#123456');
  assert.equal(L.changed(mine), true);
  assert.equal(L.changed(L.DEFAULTS), false);
  assert.deepEqual(L.set(mine, 9, '#000000'), mine);
  assert.deepEqual(L.set(mine, 1, 'blue'), mine);
  assert.equal(L.of(mine, 10), '#123456');
});
test('a lane is drawn for one lap, even where crossing over makes its route two laps long', () => {
  const points = [0, 50, 100, 150, 200].map(d => ({ p: [d, 0], d })),
    at = (d: number) => ({ x: d, y: 5 });
  assert.equal(L.path({ lengthMm: 200, points }, at), 'M 0.0 0.0 L 50.0 0.0 L 100.0 0.0 L 150.0 0.0 L 200.0 0.0');
  assert.equal(L.path({ lengthMm: 200, laps: 2, points }, at), 'M 0.0 0.0 L 50.0 0.0 L 100.0 0.0');
  // Without samples (FreeForm), it steps along the route.
  assert.equal(L.path({ lengthMm: 20 }, at), 'M 0.0 5.0 L 10.0 5.0 L 20.0 5.0');
});
