type TestContext = import('node:test').TestContext;
type CustomPack = import('./custom-packs.ts').CustomPack;
type CurveFamily = import('./custom-packs.ts').CurveFamily;
const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  fs: typeof import('node:fs/promises') = require('node:fs/promises'),
  path: typeof import('node:path') = require('node:path'),
  os: typeof import('node:os') = require('node:os'),
  { DiskStore, home } = require('./disk-store.cts'),
  I: typeof import('./integration.ts') = require('./integration.ts'),
  CP: typeof import('./custom-packs.ts') = require('./custom-packs.ts');
const tidy: (dir: string) => string = require('./test-tidy.cts');
async function fixture() {
  return I.prepare(
    JSON.parse(
      await fs.readFile(
        path.join(__dirname, '../integration/slotforge-timing/fixtures/01-closed-oval.slotforge.json'),
        'utf8'
      )
    ),
    undefined,
    false
  );
}
async function store(t: TestContext) {
  const dir = tidy(await fs.mkdtemp(path.join(os.tmpdir(), 'slotforge-disk-test-')));
  t.after(async () => {
    assert.ok(path.resolve(dir).startsWith(path.join(os.tmpdir(), 'slotforge-disk-test-')));
    await fs.rm(dir, { recursive: true, force: true });
  });
  return new DiskStore(dir).init();
}
test('Disk autosave, custom packs and library survive fresh store instances independently of a browser', async t => {
  const s = await store(t),
    raw = await fixture(),
    current = await s.putCurrent(raw, null);
  await s.putDesign(raw, null);
  const packs = CP.empty();
  packs.packs[0].name = 'Permanent club pack';
  await s.putPacks(CP.serialize(packs), null);
  const reopened = await new DiskStore(s.directory).init();
  assert.equal((await reopened.current()).data.title, raw.title);
  assert.equal((await reopened.list()).length, 1);
  assert.equal((await reopened.packs()).data.packs[0].name, 'Permanent club pack');
  assert.equal((await reopened.current()).revision, current.revision);
});
test('Stale saves from another window are rejected without replacing newer work', async t => {
  const s = await store(t),
    raw = await fixture(),
    a = await s.putCurrent(raw, null),
    other = await new DiskStore(s.directory).init();
  await s.putCurrent({ ...raw, title: 'Newer work' }, a.revision);
  await assert.rejects(
    other.putCurrent({ ...raw, title: 'Old window' }, a.revision),
    (e: { status?: number }) => e.status === 409
  );
  assert.equal((await s.current()).data.title, 'Newer work');
});
test('Separate server processes share a write lock and cannot both overwrite one revision', async t => {
  const a = await store(t),
    raw = await fixture(),
    first = await a.putCurrent(raw, null),
    b = await new DiskStore(a.directory).init();
  const results = await Promise.allSettled([
    a.putCurrent({ ...raw, title: 'A' }, first.revision),
    b.putCurrent({ ...raw, title: 'B' }, first.revision),
  ]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(results.filter(r => r.status === 'rejected' && r.reason.status === 409).length, 1);
});
test('Changed-record history retains twenty saves and exports the previous workspace without changing the live one', async t => {
  const s = await store(t),
    raw = await fixture();
  let r = await s.putCurrent(raw, null);
  for (let i = 0; i < 23; i++) r = await s.putCurrent({ ...raw, title: 'Revision ' + i }, r.revision);
  assert.equal((await s.history()).length, 20);
  assert.equal((await s.previousBundle()).current.title, 'Revision 21');
  assert.equal((await s.current()).data.title, 'Revision 22');
});

test('An unreadable workspace is retained and never reset to an empty library', async t => {
  const s = await store(t),
    raw = await fixture();
  await s.putCurrent(raw, null);
  await fs.writeFile(s.file, '{ damaged original');
  await assert.rejects(s.putCurrent(raw, null), /Original retained|original.*retained|Cannot read/i);
  assert.equal(await fs.readFile(s.file, 'utf8'), '{ damaged original');
});
test('Deleted tracks stay recoverable in disk trash and stale deletes reject', async t => {
  const s = await store(t),
    saved = await s.putDesign(await fixture(), null);
  await assert.rejects(s.remove(saved.id, 'wrong'), (e: { status?: number }) => e.status === 409);
  await s.remove(saved.id, saved.revision);
  assert.equal((await s.list()).length, 0);
  assert.equal((await s.read()).trash[0].layout.title, saved.layout.title);
});
test('Workspace transfers merge atomically, deduplicate and preserve existing work', async t => {
  const s = await store(t),
    raw = await fixture();
  await s.putCurrent({ ...raw, title: 'Keep current' }, null);
  await s.putDesign(raw, null);
  const packs = CP.empty();
  packs.packs[0].name = 'Imported club pack';
  packs.packs[0].pieces = [
    {
      id: 'custom:test',
      name: 'Measured straight',
      parameters: { type: 'straight', lengthMm: 345, widthMm: 200, laneCount: 2, laneSpacingMm: 100 },
      family: 'custom',
      pack: 'Imported club pack',
    },
  ] as SF.PieceDefinition[]; // raw pieces: the store validates them and builds their geometry
  const bundle = {
    format: 'slotforge.workspace-transfer',
    version: 1,
    current: { ...raw, title: 'Old browser draft' },
    designs: [raw],
    customLibrary: CP.serialize(CP.read(CP.serialize(packs))),
  };
  const result = await s.importBundle(bundle);
  assert.equal(result.tracksAdded, 1);
  assert.equal(result.packsAdded, 1);
  assert.equal((await s.current()).data.title, 'Keep current');
  assert.equal((await s.list()).length, 2);
  assert.equal((await s.packs()).data.packs.length, 2);
  const again = await s.importBundle(bundle);
  assert.equal(again.packsAdded, 0);
  assert.equal(again.tracksAdded, 0);
});
test('Invalid transfers and unsupported dimensions cannot partially alter stored files', async t => {
  const s = await store(t),
    raw = await fixture();
  await s.putCurrent(raw, null);
  const before = await fs.readFile(s.file, 'utf8');
  await assert.rejects(
    s.importBundle({
      format: 'slotforge.workspace-transfer',
      version: 1,
      current: raw,
      designs: [raw, { ...raw, units: 'inches' }],
      customLibrary: CP.serialize(CP.empty()),
    })
  );
  assert.equal(await fs.readFile(s.file, 'utf8'), before);
  await assert.rejects(s.putCurrent({ ...raw, units: 'inches' }, null));
});
test('Platform data locations are stable and explicit home overrides are supported', () => {
  assert.equal(
    home(process.platform, { SLOTFORGE_HOME: path.resolve('custom-home') }, 'unused'),
    path.resolve('custom-home')
  );
  assert.ok(home('darwin', {}, 'user').includes('Application Support'));
  assert.ok(home('linux', {}, 'user').includes(path.join('.local', 'share')));
  assert.ok(home('win32', { LOCALAPPDATA: 'local' }, 'user').includes(path.join('local', 'SlotForgeTrackBuilder')));
});

test('Opening another browser without edits does not invalidate an existing autosave revision', async t => {
  const s = await store(t),
    raw = await fixture(),
    a = await s.putCurrent(raw, null),
    before = await fs.readFile(s.file, 'utf8'),
    b = await s.putCurrent(raw, null);
  assert.equal(b.revision, a.revision);
  assert.equal(await fs.readFile(s.file, 'utf8'), before);
});
test('A lock left by a process that no longer exists is recoverable', async t => {
  const s = await store(t);
  await fs.writeFile(path.join(s.directory, '.write-lock'), JSON.stringify({ pid: 2147483647, token: 'orphan' }));
  const r = await s.putCurrent(await fixture(), null);
  assert.ok(r.revision);
});

test('Autosave retains the editor library baseline through restart without leaking it into portable JSON', async t => {
  const s = await store(t),
    raw = await fixture(),
    named = await s.putDesign(raw, null),
    source = { id: named.id, revision: named.revision };
  const current = await s.putCurrent(raw, null, source),
    reopened = await new DiskStore(s.directory).init();
  assert.deepEqual((await reopened.current()).librarySource, source);
  assert.equal((await reopened.exportBundle()).current.librarySource, undefined);
  assert.equal((await reopened.exportBundle()).current.editorState, undefined);
  await assert.rejects(s.putCurrent(raw, current.revision, { ...source, id: 'wrong' }), /revision/);
  assert.deepEqual((await s.current()).librarySource, source);
  const latest = await s.putDesign({ ...raw, title: 'Other window' }, named.revision);
  await assert.rejects(
    s.putDesign({ ...raw, title: 'Stale edits' }, source.revision),
    (e: { status?: number }) => e.status === 409
  );
  assert.equal((await s.get(named.id)).revision, latest.revision);
});
test('Workspace import preserves a maximum-length name when identity collisions require a new copy', async t => {
  const s = await store(t),
    raw = { ...(await fixture()), title: 'X'.repeat(100) };
  await s.putDesign(raw, null);
  const changed = { ...raw, title: 'Y'.repeat(100) };
  await s.importBundle({
    format: 'slotforge.workspace-transfer',
    version: 1,
    current: null,
    designs: [changed],
    customLibrary: CP.serialize(CP.empty()),
  });
  const rows: import('./legacy-disk-store.cts').DesignRecord[] = await s.list();
  assert.equal(rows.length, 2);
  assert.equal(rows.find(r => r.id !== raw.design.id)!.layout.title, 'Y'.repeat(89) + ' (imported)');
});
test('A partial lock left by an interrupted writer recovers after a safety grace period', async t => {
  const s = await store(t),
    file = path.join(s.directory, '.write-lock');
  await fs.writeFile(file, '{"pid":');
  const old = new Date(Date.now() - 60000);
  await fs.utimes(file, old, old);
  assert.ok((await s.putCurrent(await fixture(), null)).revision);
});
test('A fresh partial lock is retained while its writer may still be starting', async t => {
  const s = await store(t),
    file = path.join(s.directory, '.write-lock');
  await fs.writeFile(file, '');
  await assert.rejects(s.lock(), (e: { status?: number }) => e.status === 409);
  assert.equal(await fs.readFile(file, 'utf8'), '');
});

test('Workspace restore preserves empty named packs and their curve settings', async t => {
  const source = CP.empty();
  source.packs.push({
    id: 'custom-pack-empty',
    name: 'Future routed set',
    inLibrary: false,
    pieces: [],
    // Saved curve families carry the curve type as well (custom-packs.ts curveParameters()).
    curveFamily: {
      type: 'curve',
      innerRadiusMm: 200,
      widthMm: 200,
      angleDeg: 45,
      laneCount: 2,
      laneSpacingMm: 100,
    } as CurveFamily,
  });
  const s = await store(t),
    bundle: Record<string, unknown> = {
      format: 'slotforge.workspace-transfer',
      version: 1,
      current: null,
      designs: [],
      customLibrary: CP.serialize(source),
    };
  assert.equal((await s.importBundle(bundle)).packsAdded, 1);
  const restored = CP.read((await s.packs()).data).packs.find((p: CustomPack) => p.name === 'Future routed set');
  assert.ok(restored);
  assert.equal(restored.pieces.length, 0);
  assert.equal(restored.inLibrary, false);
  assert.deepEqual(restored.curveFamily, source.packs[1].curveFamily);
  assert.equal((await s.importBundle(bundle)).packsAdded, 0);
});
test('Track tabs are saved with the workspace and checked like any track', async t => {
  const s = await store(t),
    raw = await fixture();
  assert.equal(await s.tabs(), null);
  const value = {
    active: 'tab-a',
    tabs: [
      { id: 'tab-a', title: 'Main circuit', data: raw, librarySource: null },
      { id: 'tab-b', title: 'New tab', data: null, librarySource: null },
    ],
  };
  await s.putTabs(value);
  const reopened = await new DiskStore(s.directory).init(),
    back = await reopened.tabs();
  assert.equal(back.active, 'tab-a');
  assert.deepEqual(
    back.tabs.map((x: { id: string; title: string }) => [x.id, x.title]),
    [
      ['tab-a', 'Main circuit'],
      ['tab-b', 'New tab'],
    ]
  );
  assert.equal(back.tabs[0].data.pieces.length, raw.pieces.length);
  await assert.rejects(s.putTabs({ ...value, active: 'missing' }), /active track tab/);
  await assert.rejects(s.putTabs({ active: 'x', tabs: [{ id: 'bad id!', data: null }] }), /Invalid track tab/);
  await reopened.close();
  await s.close();
});
