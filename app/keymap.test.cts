const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  K: typeof import('./keymap.ts') = require('./keymap.ts');

const press = (key: string, mods: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey', boolean>> = {}) =>
  ({ key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods }) as KeyboardEvent;

test('key presses become combos the way they are shown', () => {
  assert.equal(K.combo(press('r')), 'R');
  assert.equal(K.combo(press('R', { shiftKey: true })), 'Shift+R');
  assert.equal(K.combo(press('z', { ctrlKey: true, shiftKey: true })), 'Ctrl+Shift+Z');
  assert.equal(K.combo(press('z', { metaKey: true })), 'Ctrl+Z');
  // A printed character already shows Shift.
  assert.equal(K.combo(press('+', { shiftKey: true })), '+');
  assert.equal(K.combo(press('ArrowLeft', { shiftKey: true })), 'Shift+ArrowLeft');
  assert.equal(K.combo(press('Shift', { shiftKey: true })), '');
});

test('browser modifiers cannot accidentally rotate or mirror a layout', () => {
  const b = K.read(null);
  assert.equal(K.actionFor(b, K.combo(press('r', { ctrlKey: true }))), null);
  assert.equal(K.actionFor(b, K.combo(press('m', { metaKey: true }))), null);
  assert.equal(K.actionFor(b, K.combo(press('r', { altKey: true }))), null);
  assert.equal(K.actionFor(b, K.combo(press('r'))), 'rotate');
  assert.equal(K.actionFor(b, K.combo(press('R', { shiftKey: true }))), 'rotateBack');
  assert.equal(K.actionFor(b, K.combo(press('z', { ctrlKey: true, shiftKey: true }))), 'redo');
});

test('every default key belongs to one action', () => {
  const seen = new Map<string, string>();
  for (const a of K.ACTIONS)
    for (const k of a.defaults) {
      assert.ok(!seen.has(k), `${k} is used by ${seen.get(k)} and ${a.id}`);
      assert.ok(!K.RESERVED.has(k));
      seen.set(k, a.id);
    }
});

test('giving a key to another action moves it, and defaults come back', () => {
  let { bindings, taken } = K.assign(K.read(null), 'mirror', 'R');
  assert.equal(taken, 'Rotate');
  assert.equal(K.actionFor(bindings, 'R'), 'mirror');
  assert.deepEqual(K.keysOf(bindings, 'rotate'), []);
  assert.deepEqual(K.keysOf(bindings, 'mirror'), ['M', 'R']);
  bindings = K.unassign(bindings, 'mirror', 'M');
  assert.equal(K.actionFor(bindings, 'M'), null);
  bindings = K.reset(bindings, 'rotate');
  assert.equal(K.actionFor(bindings, 'R'), 'rotate');
  assert.throws(() => K.assign(bindings, 'mirror', 'Space'), /pans/);
  // Saved changes read back; unknown actions and reserved keys are dropped.
  const back = K.read(JSON.parse(JSON.stringify({ ...bindings, bogus: ['Q'], undo: ['?', 'Ctrl+U'] })));
  assert.deepEqual(Object.keys(back).sort(), ['mirror', 'rotate', 'undo'].filter(k => k in back).sort());
  assert.deepEqual(back.undo, ['Ctrl+U']);
  assert.deepEqual(K.keysOf(K.reset(bindings), 'mirror'), ['M']);
});

test('combos split into keys for display', () => {
  assert.deepEqual(K.parts('Ctrl+Shift+Z'), ['Ctrl', 'Shift', 'Z']);
  assert.deepEqual(K.parts('+'), ['+']);
  assert.deepEqual(K.parts('Shift+ArrowLeft'), ['Shift', '←']);
});
