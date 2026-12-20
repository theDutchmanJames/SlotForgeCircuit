const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  fs: typeof import('node:fs') = require('node:fs'),
  path: typeof import('node:path') = require('node:path'),
  G: typeof import('./guides.ts') = require('./guides.ts');
const ids = new Set(G.TOPICS.map(t => t.id));
test('Every guide has its own id, a lead and text, and only leads to guides that exist', () => {
  assert.equal(ids.size, G.TOPICS.length);
  for (const t of G.TOPICS) {
    assert.ok(t.title && t.note && t.body.length > 100, t.id);
    assert.ok(t.related.length && !t.related.includes(t.id), t.id);
    for (const id of t.related) assert.ok(ids.has(id), `${t.id} leads to ${id}`);
  }
  for (const [, , id] of G.FIRST_STEPS) assert.ok(ids.has(id), id);
});
test('Guides open pages and panels the app has', () => {
  const pages = ['builder', 'routed', 'freeform', 'library', 'packs', 'export', 'settings'],
    panels = ['selection', 'heights', 'timing', 'power', 'lengths', 'routed', 'parts', 'car'];
  for (const t of G.TOPICS) {
    if (!t.tool) continue;
    const [page, panel] = t.tool.split('/');
    assert.ok(pages.includes(page) && (!panel || panels.includes(panel)), `${t.id}: ${t.tool}`);
  }
});
test('The guides the app opens for a page or panel exist', () => {
  const app = fs.readFileSync(path.join(__dirname, 'app.ts'), 'utf8'),
    maps = [...app.matchAll(/const (?:PANEL|FREEFORM)_GUIDES[^{]*\{([^}]*)\}/g)].map(m => m[1]);
  assert.equal(maps.length, 2);
  for (const map of maps) for (const m of map.matchAll(/: '([^']+)'/g)) assert.ok(ids.has(m[1]), m[1]);
  for (const id of ['track-builder', 'routed-wood', 'freeform', 'library', 'packs', 'own-pieces', 'export', 'cad'])
    assert.ok(ids.has(id), id);
  assert.ok(ids.has('settings') && ids.has('backup'));
});
test('The HTML in every guide is balanced', () => {
  for (const t of G.TOPICS) {
    const open: string[] = [];
    for (const m of t.body.matchAll(/<(\/?)([a-z0-9]+)[^>]*>/g))
      if (!m[1]) open.push(m[2]);
      else assert.equal(open.pop(), m[2], t.id);
    assert.deepEqual(open, [], t.id);
  }
});
test('Search finds guides by any word, puts the best title first and copes with odd input', () => {
  assert.equal(G.search('shopping list')[0].id, 'parts');
  assert.equal(G.search('Power taps')[0].id, 'power');
  assert.ok(G.search('inventory').some(t => t.id === 'you-own'));
  assert.ok(G.search('bridge').some(t => t.id === 'heights'));
  assert.deepEqual(G.search('  '), []);
  assert.deepEqual(G.search('zzzz'), []);
  assert.doesNotThrow(() => G.search('(*[+?'));
});
