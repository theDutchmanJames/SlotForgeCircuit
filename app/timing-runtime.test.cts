// The layout runtime built for SlotForge Timing (desktop/build-timing-runtime.cts): plain JavaScript that
// gives Timing's page the same globals its copied runtime files set, and the same results as the app.
const test: typeof import('node:test') = require('node:test');
const assert: typeof import('node:assert/strict') = require('node:assert/strict');
const fs: typeof import('node:fs') = require('node:fs');
const path: typeof import('node:path') = require('node:path');
const vm: typeof import('node:vm') = require('node:vm');
const { spawnSync }: typeof import('node:child_process') = require('node:child_process');
const I: typeof import('./integration.ts') = require('./integration.ts');

const root = path.resolve(__dirname, '..'),
  out = path.join(root, 'integration', 'slotforge-timing', 'runtime');
const built = spawnSync(process.execPath, [path.join(root, 'desktop', 'build-timing-runtime.cts')], {
  encoding: 'utf8',
});
const example = () =>
  JSON.parse(
    fs.readFileSync(
      path.join(root, 'integration/slotforge-timing/routed-examples/closed-routed-oval.slotforge.json'),
      'utf8'
    )
  );

test('The Timing runtime builds', () => {
  assert.equal(built.status, 0, built.stderr);
});

test('As a page script it sets the globals the copied runtime files set, with the same results', () => {
  // The browser globals the runtime uses; a page has them.
  // any: the vm sandbox fills this in
  const page: Record<string, any> = { structuredClone, crypto: globalThis.crypto, TextEncoder, TextDecoder };
  vm.createContext(page);
  vm.runInContext(fs.readFileSync(path.join(out, 'slotforge-circuit-runtime.js'), 'utf8'), page);
  for (const name of [
    'Geometry',
    'TableShape',
    'TrackElevation',
    'RoutedSpline',
    'RoutedTracks',
    'FreeForm',
    'Forge',
    'SlotForgeIntegration',
  ])
    assert.equal(typeof page[name], 'object', name);
  assert.equal(page.SlotForgeIntegration.VERSION, I.VERSION);
  assert.equal(page.SlotForgeIntegration.prepare(example()).design.revision, I.prepare(example()).design.revision);
});

test('From Node it exports the same modules', () => {
  const R = require(path.join(out, 'slotforge-circuit-runtime.cjs'));
  assert.equal(R.SlotForgeIntegration.VERSION, I.VERSION);
  const layout = R.SlotForgeIntegration.importLayout(example());
  assert.equal(layout.pieces.length, I.importLayout(example()).pieces.length);
});
