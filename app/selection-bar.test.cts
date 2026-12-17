const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  B: typeof import('./selection-bar.ts') = require('./selection-bar.ts');

test('the edit bar state reads safely and defaults to its usual place', () => {
  assert.deepEqual(B.readState(null), { x: null, y: null, collapsed: false });
  assert.deepEqual(B.readState('not json'), { x: null, y: null, collapsed: false });
  assert.deepEqual(B.readState('{"x":120,"y":300,"collapsed":true}'), { x: 120, y: 300, collapsed: true });
  // A half position, or a nonsense one, is the usual place; collapsed is kept.
  assert.deepEqual(B.readState('{"x":120,"collapsed":true}'), { x: null, y: null, collapsed: true });
  assert.deepEqual(B.readState('{"x":-5,"y":"a"}'), { x: null, y: null, collapsed: false });
});

test('a moved edit bar stays inside the canvas', () => {
  assert.deepEqual(B.clamp(-50, -50, 800, 600, 300, 40), [8, 8]);
  assert.deepEqual(B.clamp(9999, 9999, 800, 600, 300, 40), [492, 552]);
  assert.deepEqual(B.clamp(100.4, 200.6, 800, 600, 300, 40), [100, 201]);
  // A canvas narrower than the bar keeps it at the left edge.
  assert.deepEqual(B.clamp(50, 50, 200, 600, 300, 40), [8, 50]);
});
