type TestContext = import('node:test').TestContext;
type CurveFamily = import('./custom-packs.ts').CurveFamily;
const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  fs: typeof import('node:fs/promises') = require('node:fs/promises'),
  path: typeof import('node:path') = require('node:path'),
  os: typeof import('node:os') = require('node:os'),
  { DatabaseSync } = require('node:sqlite'),
  { spawnSync } = require('node:child_process');
const { DiskStore } = require('./disk-store.cts'),
  Legacy = require('./legacy-disk-store.cts').DiskStore,
  I: typeof import('./integration.ts') = require('./integration.ts'),
  CP: typeof import('./custom-packs.ts') = require('./custom-packs.ts'),
  DL: typeof import('./design-library.ts') = require('./design-library.ts');
const tidy: (dir: string) => string = require('./test-tidy.cts');
const base = () =>
  I.prepare(require('../integration/slotforge-timing/fixtures/01-closed-oval.slotforge.json'), undefined, false);
async function setup(t: TestContext) {
  const dir = tidy(await fs.mkdtemp(path.join(os.tmpdir(), 'circuit-sqlite-test-'))),
    stores: { close(): Promise<unknown> }[] = [];
  t.after(async () => {
    for (const s of stores) await s.close();
    assert.ok(path.resolve(dir).startsWith(path.join(os.tmpdir(), 'circuit-sqlite-test-')));
    await fs.rm(dir, { recursive: true, force: true });
  });
  return {
    dir,
    open: async () => {
      const s = new DiskStore(dir);
      stores.push(s);
      return s.init();
    },
  };
}
function query(file: string, sql: string) {
  const db = new DatabaseSync(file);
  try {
    return db.prepare(sql).all();
  } finally {
    db.close();
  }
}
test('Legacy migration preserves every record, revision, empty pack, current baseline and deleted track; JSON/backups stay untouched', async t => {
  const { dir, open } = await setup(t),
    old = await new Legacy(dir).init(),
    raw = base(),
    saved = await old.putDesign(raw, null),
    source = { id: saved.id, revision: saved.revision };
  await old.putCurrent(raw, null, source);
  const gone = await old.putDesign(DL.prepare(raw, 'Deleted', true), null);
  await old.remove(gone.id, gone.revision);
  const packs = CP.empty();
  packs.packs[0].name = 'My preserved pack';
  packs.packs.push({
    id: 'custom-pack-empty',
    name: 'Empty future set',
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
  packs.packs[0].pieces.push({
    id: 'custom:mirror',
    name: 'Measured curve',
    family: 'custom',
    parameters: { type: 'curve', innerRadiusMm: 200, widthMm: 200, angleDeg: 45, laneCount: 2, laneSpacingMm: 100 },
    catalogueFlip: true,
  } as SF.PieceDefinition); // a raw piece: CP.read() validates it and builds its geometry
  await old.putPacks(CP.serialize(CP.read(CP.serialize(packs))), null);
  const before = await old.read(),
    bytes = await fs.readFile(old.file),
    backupNames = await fs.readdir(path.join(dir, 'backups')),
    s = await open();
  assert.deepEqual(await s.read(), before);
  assert.deepEqual(await fs.readFile(old.file), bytes);
  assert.deepEqual(await fs.readdir(path.join(dir, 'backups')), backupNames);
  const next = await s.putCurrent({ ...raw, title: 'SQLite edit' }, before.current.revision, source);
  assert.ok(next.revision);
  assert.deepEqual(await fs.readFile(old.file), bytes);
  assert.equal((await (await open()).current()).data.title, 'SQLite edit');
  assert.deepEqual((await s.current()).librarySource, source);
});
test('Invalid legacy data cannot publish a database and concurrent migrations publish one exact copy', async t => {
  const { dir, open } = await setup(t);
  await fs.writeFile(path.join(dir, 'workspace.json'), '{ broken original');
  await assert.rejects(open(), /retained/i);
  await assert.rejects(fs.stat(path.join(dir, 'workspace.sqlite')), (e: NodeJS.ErrnoException) => e.code === 'ENOENT');
  assert.equal(await fs.readFile(path.join(dir, 'workspace.json'), 'utf8'), '{ broken original');
  await fs.unlink(path.join(dir, 'workspace.json'));
  const old = await new Legacy(dir).init();
  await old.putDesign(base(), null);
  const [a, b] = await Promise.all([open(), open()]);
  assert.deepEqual(await a.read(), await b.read());
  assert.equal((await a.list()).length, 1);
});
test('Existing damaged, foreign or missing SQLite never falls back to stale JSON', async t => {
  const { dir, open } = await setup(t),
    old = await new Legacy(dir).init();
  await old.putDesign(base(), null);
  const s = await open();
  await s.close();
  await fs.writeFile(s.file, 'broken SQLite');
  await assert.rejects(open(), /retained/i);
  assert.equal(await fs.readFile(s.file, 'utf8'), 'broken SQLite');
  await fs.unlink(s.file);
  await assert.rejects(open(), /missing.*older JSON/i);
  const foreign = new DatabaseSync(s.file);
  foreign.exec('CREATE TABLE unrelated(x)');
  foreign.close();
  const before = await fs.readFile(s.file);
  await assert.rejects(open(), /Unsupported|damaged/i);
  assert.deepEqual(await fs.readFile(s.file), before);
});
test('An old Circuit copy changing JSON after migration cannot silently fork subsequent saves', async t => {
  const { dir, open } = await setup(t),
    old = await new Legacy(dir).init(),
    raw = base(),
    r = await old.putCurrent(raw, null),
    s = await open();
  await old.putCurrent({ ...raw, title: 'Older application edit' }, r.revision);
  await assert.rejects(s.putCurrent({ ...raw, title: 'New application edit' }, r.revision), /older Circuit copy/);
  await assert.rejects(open(), /older Circuit copy/);
});
test('Pages return metadata only, escape wildcard searches, order stably and invalidate changed thumbnails', async t => {
  const { open } = await setup(t),
    s = await open(),
    raw = base(),
    layouts = Array.from({ length: 31 }, (_, i) =>
      DL.prepare(raw, 'Circuit ' + String(i).padStart(2, '0') + (i === 7 ? ' 100%_' : ''), true)
    );
  await s.importBundle({
    format: 'slotforge.workspace-transfer',
    version: 1,
    designs: layouts,
    current: null,
    customLibrary: CP.serialize(CP.empty()),
  });
  const a = await s.page({ limit: 24 }),
    b = await s.page({ offset: 24, limit: 24 });
  assert.equal(a.total, 31);
  assert.equal(a.items.length, 24);
  assert.equal(b.items.length, 7);
  assert.equal(new Set([...a.items, ...b.items].map(r => r.id)).size, 31);
  assert.equal(a.items[0].layout, undefined);
  assert.equal((await s.page({ query: '%_' })).total, 1);
  await assert.rejects(s.page({ limit: 1000 }), /Invalid/);
  const record = await s.get(a.items[0].id),
    p = await s.preview(record.id);
  assert.match(p.svg, /<svg/);
  assert.equal(query(s.file, 'SELECT count(*) n FROM previews')[0].n, 1);
  assert.deepEqual(await s.preview(record.id), p);
  await s.putDesign({ ...record.layout, title: 'Changed' }, record.revision);
  assert.equal(query(s.file, 'SELECT count(*) n FROM previews')[0].n, 0);
  assert.notEqual((await s.preview(record.id)).revision, p.revision);
});
test('Autosave writes no library rows; pack updates write only changed definitions and their metadata', async t => {
  const { open } = await setup(t),
    s = await open(),
    raw = base();
  await s.putDesign(raw, null);
  const before = query(s.file, "SELECT json FROM records WHERE kind='design'");
  await s.putCurrent(raw, null);
  // One saved change in the history table: the rows it wrote.
  let h: { rows: { kind: string; id: string }[] } = JSON.parse(
    query(s.file, 'SELECT changes FROM history ORDER BY seq DESC LIMIT 1')[0].changes
  );
  assert.deepEqual(
    h.rows.map(r => r.kind),
    ['current']
  );
  assert.deepEqual(query(s.file, "SELECT json FROM records WHERE kind='design'"), before);
  const p = CP.empty();
  for (let i = 0; i < 2; i++)
    p.packs[0].pieces.push({
      id: 'custom:p' + i,
      name: 'Straight ' + i,
      parameters: { type: 'straight', lengthMm: 300, widthMm: 200, laneCount: 2, laneSpacingMm: 100 },
    } as SF.PieceDefinition); // a raw piece: CP.read() validates it and builds its geometry
  const saved = await s.putPacks(CP.serialize(CP.read(CP.serialize(p))), null);
  const changed = structuredClone(saved.data);
  changed.packs[0].pieces[0].name = 'Edited';
  await s.putPacks(changed, saved.revision);
  h = JSON.parse(query(s.file, 'SELECT changes FROM history ORDER BY seq DESC LIMIT 1')[0].changes);
  assert.deepEqual(
    h.rows.filter(r => r.kind === 'piece').map(r => r.id),
    ['custom:p0']
  );
  assert.equal(
    h.rows.some(r => r.kind === 'design' || r.kind === 'current'),
    false
  );
});
test('Interrupted SQLite transactions roll back and failed quota writes preserve the prior revision and history', async t => {
  const { open } = await setup(t),
    s = await open(),
    raw = base(),
    saved = await s.putCurrent(raw, null);
  const crash = spawnSync(process.execPath, [
    '-e',
    'const {DatabaseSync}=require(\'node:sqlite\');const d=new DatabaseSync(process.argv[1]);d.exec("BEGIN IMMEDIATE; DELETE FROM records;");process.exit(9)',
    s.file,
  ]);
  assert.equal(crash.status, 9);
  assert.deepEqual(await s.current(), saved);
  const db = new DatabaseSync(s.file);
  db.prepare("UPDATE meta SET value=? WHERE key='bytes'").run(String(201 * 1024 * 1024));
  db.close();
  const before = await s.history();
  await assert.rejects(s.putCurrent({ ...raw, title: 'Cannot fit' }, saved.revision), /200 MiB/);
  assert.deepEqual(await s.current(), saved);
  assert.deepEqual(await s.history(), before);
});
test('Large library supports more than the former 200-track limit with bounded metadata pages', async t => {
  const { open } = await setup(t),
    s = await open(),
    raw = base(),
    designs = Array.from({ length: 250 }, (_, i) => DL.prepare(raw, 'Stored ' + i, true));
  await s.importBundle({
    format: 'slotforge.workspace-transfer',
    version: 1,
    designs,
    current: null,
    customLibrary: CP.serialize(CP.empty()),
  });
  const page = await s.page({ limit: 24 });
  assert.equal(page.total, 250);
  assert.equal(page.items.length, 24);
  assert.ok(Buffer.byteLength(JSON.stringify(page)) < 15000);
  assert.equal((await s.exportBundle()).designs.length, 250);
});
test('Failed migration publication leaves JSON intact and a later retry succeeds', async t => {
  const { dir, open } = await setup(t),
    old = await new Legacy(dir).init();
  await old.putDesign(base(), null);
  const bytes = await fs.readFile(old.file);
  const result = spawnSync(process.execPath, [
    '-e',
    "const fs=require('node:fs');fs.linkSync=()=>{throw Error('Injected publication failure')};require(process.argv[1]).run(process.argv[2],'init',[]).then(()=>process.exit(2),()=>process.exit(7));",
    path.join(__dirname, 'sqlite-store.cts'),
    dir,
  ]);
  assert.equal(result.status, 7);
  assert.deepEqual(await fs.readFile(old.file), bytes);
  await assert.rejects(fs.stat(path.join(dir, 'workspace.sqlite')), (e: NodeJS.ErrnoException) => e.code === 'ENOENT');
  assert.equal(
    (await fs.readdir(dir)).some(n => n.startsWith('.sqlite-migration-')),
    false
  );
  assert.equal((await (await open()).list()).length, 1);
});
test('A stopped storage worker can be replaced without resetting saved data', async t => {
  const { open } = await setup(t),
    s = await open(),
    saved = await s.putCurrent(base(), null),
    worker = s.worker;
  const code = await worker.terminate();
  assert.equal(typeof code, 'number');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(s.pending.size, 0);
  assert.deepEqual(await s.current(), saved);
});
