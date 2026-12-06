const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  fs: typeof import('node:fs/promises') = require('node:fs/promises'),
  os: typeof import('node:os') = require('node:os'),
  path: typeof import('node:path') = require('node:path'),
  { DiskStore }: import('./disk-store.cts').DiskStoreModule = require('./disk-store.cts'),
  F: typeof import('./core.ts') = require('./core.ts'),
  I: typeof import('./integration.ts') = require('./integration.ts'),
  A: typeof import('./freeform-tools.ts') = require('./freeform-tools.ts');
test('planning tools and continuous FreeForm spacing survive SQLite library reopen and workspace backups', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'circuit-design-tools-'));
  let store: import('./disk-store.cts').WorkspaceStore | undefined;
  t.after(async () => {
    await store?.close();
    assert.ok(path.basename(dir).startsWith('circuit-design-tools-'));
    await fs.rm(dir, { recursive: true, force: true });
  });
  store = await new DiskStore(dir).init();
  const raw = structuredClone(require('../integration/slotforge-timing/fixtures/01-closed-oval.slotforge.json'));
  raw.pieces[0].locked = true;
  raw.pieces[0].groupId = raw.pieces[1].groupId = 'saved-group';
  raw.workspace = {
    planning: {
      version: 1,
      owned: { sku: 4 },
      measurements: [{ id: 'measurement', a: [10, 20], b: [310, 420], label: 'Workspace', print: true }],
      reference: {
        image: 'data:image/png;base64,iVBORw0KGgo=',
        x: 100,
        y: 20,
        widthMm: 3000,
        heightMm: 1500,
        angle: 20,
        opacity: 0.35,
        visible: true,
      },
    },
  };
  const prepared = I.prepare(raw),
    saved = await store.putDesign(prepared, null);
  const profile = F.Routed.settings({ laneCount: 2, constructionMode: 'table' }),
    model = F.FreeForm.oval(profile),
    adjusted = A.spacing(model, profile, model.nodes[0].id, model.nodes[2].id, {
      mode: 'squeeze',
      spacingMm: 70,
      peak: 0.6,
      transition: 0.4,
    }).model,
    d = F.FreeForm.definition(adjusted, profile),
    flow = I.prepare({
      format: 'slotforge.layout',
      version: 1,
      title: 'Continuous stretch',
      pieces: [F.pose(d)],
      definitions: [d],
    });
  await store.putCurrent(flow, null, null);
  await store.close();
  store = await new DiskStore(dir).init();
  const record = await store.get(saved.id);
  assert.equal(I.canonical(record.layout.workspace!.planning), I.canonical(prepared.workspace!.planning));
  assert.equal(record.layout.pieces[0].locked, true);
  assert.equal(record.layout.pieces[0].groupId, record.layout.pieces[1].groupId);
  const current = await store.current();
  assert.equal(current!.data.integration.contractVersion, '1.0.0-draft.15');
  assert.deepEqual(I.prepare(current!.data).preparedGeometry, flow.preparedGeometry);
  const backup = JSON.stringify(await store.exportBundle());
  for (const text of ['saved-group', 'Workspace', 'iVBORw0KGgo=', '"stops"', '1.0.0-draft.15'])
    assert.ok(backup.includes(text));
});
