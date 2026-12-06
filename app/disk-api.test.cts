type TestContext = import('node:test').TestContext;
type AddressInfo = import('node:net').AddressInfo;
const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  http: typeof import('node:http') = require('node:http'),
  fs: typeof import('node:fs/promises') = require('node:fs/promises'),
  path: typeof import('node:path') = require('node:path'),
  os: typeof import('node:os') = require('node:os'),
  { DiskStore }: import('./disk-store.cts').DiskStoreModule = require('./disk-store.cts'),
  { createHandler }: import('./serve.cts').ServeModule = require('./serve.cts');
async function setup(t: TestContext) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'slotforge-api-test-')),
    store = await new DiskStore(dir).init(),
    options: import('./serve.cts').HandlerOptions = { store, port: 0 },
    server = http.createServer(createHandler(path.resolve(__dirname, '..'), options));
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  options.port = (server.address() as AddressInfo).port;
  const origin = 'http://127.0.0.1:' + options.port;
  t.after(async () => {
    server.closeAllConnections();
    await new Promise(r => server.close(r));
    assert.ok(path.resolve(dir).startsWith(path.join(os.tmpdir(), 'slotforge-api-test-')));
    await fs.rm(dir, { recursive: true, force: true });
  });
  const session = await (await fetch(origin + '/api/session', { headers: { 'X-SlotForge-Client': '1' } })).json();
  const request = (endpoint: string, method = 'GET', data?: unknown, headers = {}) =>
    fetch(origin + '/api/' + endpoint, {
      method,
      headers: {
        'X-SlotForge-Token': session.token,
        ...(data === undefined ? {} : { 'Content-Type': 'application/json', Origin: origin }),
        ...headers,
      },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
  return { origin, request, store, session, options };
}
test('Disk API requires an app session and same-origin JSON for writes', async t => {
  const { origin, request } = await setup(t);
  assert.equal((await fetch(origin + '/api/session')).status, 403);
  assert.equal((await fetch(origin + '/api/designs')).status, 403);
  assert.equal((await request('designs', 'GET', undefined, { Origin: 'https://example.com' })).status, 403);
  assert.equal((await request('current', 'PUT', {}, { Origin: '' })).status, 403);
  assert.equal((await request('designs', 'GET', undefined, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  assert.equal((await request('designs')).status, 200);
});
test('API saves and reloads layout revisions, returning conflicts to stale clients', async t => {
  const { request, store } = await setup(t),
    // JSON.parse reads the Buffer as text.
    data = JSON.parse(
      (await fs.readFile(
        path.join(__dirname, '../integration/slotforge-timing/fixtures/01-closed-oval.slotforge.json')
      )) as unknown as string
    );
  const result = await request('current', 'PUT', { data, expectedRevision: null });
  assert.equal(result.status, 200);
  const record = await result.json();
  assert.equal((await (await request('current')).json()).revision, record.revision);
  assert.equal(
    (await request('current', 'PUT', { data: { ...data, title: 'Stale different edit' }, expectedRevision: null }))
      .status,
    409
  );
  assert.equal((await store.current())!.data.title, data.title);
});
test('Data directory is not exposed as static files and encoded API paths are only identifiers', async t => {
  const { origin, request, session } = await setup(t);
  assert.ok(session.dataDirectory);
  assert.equal((await fetch(origin + '/data/workspace.json')).status, 404);
  assert.equal((await request('designs/..%2Fworkspace.json')).status, 404);
  assert.equal((await request('unknown')).status, 404);
});
test('Current-drawing API preserves the editor revision baseline separately from the layout contract', async t => {
  const { request } = await setup(t),
    data = require('./integration.ts').prepare(
      JSON.parse(
        (await fs.readFile(
          path.join(__dirname, '../integration/slotforge-timing/fixtures/01-closed-oval.slotforge.json')
        )) as unknown as string
      )
    ),
    named = await (await request('designs', 'PUT', { data, expectedRevision: null })).json(),
    librarySource = { id: named.id, revision: named.revision };
  const response = await request('current', 'PUT', { data, expectedRevision: null, librarySource });
  assert.equal(response.status, 200);
  const current = await (await request('current')).json();
  assert.deepEqual(current.librarySource, librarySource);
  assert.equal(current.data.librarySource, undefined);
  const invalid = await request('current', 'PUT', {
    data,
    expectedRevision: current.revision,
    librarySource: { ...librarySource, id: 'wrong' },
  });
  assert.equal(invalid.status, 400);
  assert.deepEqual((await (await request('current')).json()).librarySource, librarySource);
});

test('Library page, summary and preview APIs are authenticated, bounded and omit full layouts', async t => {
  const { origin, request, store } = await setup(t),
    raw = require('./integration.ts').prepare(
      require('../integration/slotforge-timing/fixtures/01-closed-oval.slotforge.json')
    ),
    saved = await store.putDesign(raw, null);
  assert.equal((await fetch(origin + '/api/design-page')).status, 403);
  const response = await request('design-page?limit=24&query=' + encodeURIComponent(raw.title));
  assert.equal(response.status, 200);
  const page = await response.json();
  assert.equal(page.total, 1);
  assert.equal(page.items[0].layout, undefined);
  assert.equal(page.items[0].title, raw.title);
  assert.equal((await request('design-page?limit=101')).status, 400);
  assert.equal((await request('design-page?offset=-1')).status, 400);
  const summaries = await (await request('design-summaries')).json();
  assert.equal(summaries[0].id, saved.id);
  const preview = await (await request('design-preview/' + saved.id)).json();
  assert.equal(preview.revision, saved.revision);
  assert.match(preview.svg, /<svg/);
  assert.equal((await request('previous-workspace')).status, 200);
  assert.equal((await store.get(saved.id)).revision, saved.revision);
});

test('Track Library star and Bin APIs need the app session and work end to end', async t => {
  const { origin, request, store } = await setup(t),
    raw = require('./integration.ts').prepare(
      require('../integration/slotforge-timing/fixtures/01-closed-oval.slotforge.json')
    ),
    saved = await store.putDesign(raw, null);
  assert.equal((await fetch(origin + '/api/design-trash')).status, 403);
  assert.equal((await request('design-favourite', 'POST', { id: saved.id, on: true })).status, 200);
  assert.equal((await store.summaries())[0].favourite, true);
  await store.remove(saved.id, saved.revision);
  const bin = await (await request('design-trash')).json();
  assert.equal(bin.length, 1);
  assert.equal(bin[0].layout, undefined);
  const restored = await request('design-restore', 'POST', { id: bin[0].id, deletedAt: bin[0].deletedAt });
  assert.equal(restored.status, 200);
  assert.equal((await store.summaries()).length, 1);
  assert.equal((await request('design-restore', 'POST', { id: bin[0].id, deletedAt: 'x' })).status, 404);
  assert.equal((await request('design-purge', 'POST', {})).status, 200);
});

test('Shutdown rejects new requests before closing the worker', async t => {
  const { request, store, options } = await setup(t);
  options.onQuit = () => {};
  assert.equal((await request('quit', 'POST', {})).status, 200);
  assert.equal((await request('current', 'PUT', { data: { title: 'Late save' } })).status, 503);
  assert.equal(await store.current(), null);
});
