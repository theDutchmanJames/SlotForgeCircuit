const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  vm: typeof import('node:vm') = require('node:vm'),
  { script } = require('./test-bundle.cts');
// A request the fake fetch saw; body is the parsed JSON.
interface Call {
  endpoint: string;
  method: string;
  // any: JSON.parse of the body the sandboxed client sent
  body: any;
}
// What the fake server answers.
interface Reply {
  status?: number;
  data?: unknown;
}
function client(handler: (call: Call) => Reply | Promise<Reply>, extra = {}) {
  const calls: Call[] = [],
    // any: the vm sandbox fills this in
    context: Record<string, any> = {
      location: { protocol: 'http:' },
      structuredClone,
      AbortSignal,
      fetch: async (url: string, options: { method?: string; body?: string } = {}) => {
        const call = {
          endpoint: url.slice(5),
          method: options.method || 'GET',
          body: options.body ? JSON.parse(options.body) : undefined,
        };
        calls.push(call);
        const result = await handler(call);
        return {
          ok: !result.status || result.status < 400,
          status: result.status || 200,
          text: async () => JSON.stringify(result.data),
          json: async () => result.data,
        };
      },
      ...extra,
    };
  vm.runInNewContext(
    script('local-workspace.ts', 'LocalWorkspace', { './storage-upgrade.ts': 'StorageUpgrade' }),
    context
  );
  return { api: context.LocalWorkspace, calls };
}
function service(override: (call: Call) => Reply | undefined | Promise<Reply | undefined> = () => undefined) {
  return async (call: Call) => {
    const result = await override(call);
    if (result) return result;
    return {
      data:
        call.endpoint === 'session'
          ? { storage: 'disk', storageEngine: 'sqlite', token: 'test', dataDirectory: 'isolated' }
          : call.endpoint === 'designs' && call.method === 'GET'
            ? [{ id: 'design', revision: 'newer', layout: {} }]
            : call.endpoint.startsWith('designs/')
              ? { id: 'design', revision: 'newer', layout: {} }
              : null,
    };
  };
}
test('Listing and previewing library records cannot replace an editor revision baseline', async () => {
  const { api, calls } = client(
    service(call =>
      call.method === 'PUT' && call.endpoint === 'designs'
        ? { status: 409, data: { error: 'Stale design' } }
        : undefined
    )
  );
  await api.init();
  await api.list();
  await api.get('design');
  await assert.rejects(api.putDesign({ title: 'My unsaved edits' }, 'opened-revision'), /Stale design/);
  assert.equal(calls.at(-1)!.body.expectedRevision, 'opened-revision');
  await api.remove('design', 'delete-dialog-revision');
  assert.equal(calls.at(-1)!.body.expectedRevision, 'delete-dialog-revision');
});
test('Queued saves snapshot data and source at invocation, including when another save is pending', async () => {
  let release: (value?: unknown) => void;
  const gate = new Promise(resolve => (release = resolve)),
    { api, calls } = client(
      service(async call => {
        if (call.endpoint === 'current' && call.method === 'PUT') {
          if (call.body.data.title === 'First') await gate;
          return {
            data: { revision: call.body.data.title, data: call.body.data, librarySource: call.body.librarySource },
          };
        }
        return undefined;
      })
    );
  await api.init();
  const first = api.putCurrent({ title: 'First' }),
    data = { title: 'Second' },
    source = { id: 'design', revision: 'opened' };
  const second = api.putCurrent(data, source);
  data.title = 'Mutated later';
  source.revision = 'Mutated later';
  assert.equal(api.unsaved, true);
  release!();
  await Promise.all([first, second]);
  const puts = calls.filter(c => c.endpoint === 'current' && c.method === 'PUT');
  assert.equal(puts[1].body.data.title, 'Second');
  assert.equal(puts[1].body.expectedRevision, 'First');
  assert.equal(puts[1].body.librarySource.revision, 'opened');
  assert.equal(api.currentSource.revision, 'opened');
  assert.equal(api.unsaved, false);
});
test('A failed autosave prevents shutdown; a successful retry clears the unsaved state', async () => {
  let fail = true;
  const { api, calls } = client(
    service(call =>
      call.endpoint === 'current' && call.method === 'PUT'
        ? fail
          ? { status: 500, data: { error: 'Disk full' } }
          : { data: { revision: 'saved', data: call.body.data } }
        : undefined
    )
  );
  await api.init();
  await assert.rejects(api.putCurrent({ title: 'Keep my work' }), /Disk full/);
  await api.flush();
  assert.equal(api.unsaved, true);
  await assert.rejects(api.quit(), /kept running/);
  assert.equal(
    calls.some(c => c.endpoint === 'quit'),
    false
  );
  fail = false;
  await api.putCurrent({ title: 'Keep my work' });
  assert.equal(api.unsaved, false);
  await api.quit();
  assert.equal(calls.at(-1)!.endpoint, 'quit');
});
test('A conflict remains blocked until reload and cannot be cleared by a blind retry', async () => {
  const { api, calls } = client(
    service(call =>
      call.endpoint === 'packs' && call.method === 'PUT'
        ? { status: 409, data: { error: 'Changed in another window' } }
        : undefined
    )
  );
  await api.init();
  await assert.rejects(api.putPacks({ packs: [] }), /Changed/);
  const count = calls.length;
  await assert.rejects(api.putPacks({ packs: [] }), /Reload/);
  assert.equal(calls.length, count);
  assert.equal(api.unsaved, true);
  await assert.rejects(api.quit(), /kept running/);
});
test('Failed startup does not fall back to an empty writable browser workspace', async () => {
  const { api } = client(async () => ({ status: 500, data: { error: 'Unavailable' } }));
  await api.init();
  assert.equal(api.mode, 'unavailable');
  assert.equal(api.disk, true);
  await assert.rejects(api.putCurrent({ title: 'Example' }), /unavailable/i);
  assert.equal(api.unsaved, true);
});
test('Shutdown also drains saves appended while an earlier save is still pending', async () => {
  let releaseFirst: (value?: unknown) => void, releaseSecond: (value?: unknown) => void;
  const firstGate = new Promise(r => (releaseFirst = r)),
    secondGate = new Promise(r => (releaseSecond = r)),
    { api, calls } = client(
      service(async call => {
        if (call.endpoint === 'current' && call.method === 'PUT') {
          await (call.body.data.title === 'First' ? firstGate : secondGate);
          return { data: { revision: call.body.data.title, data: call.body.data } };
        }
        return undefined;
      })
    );
  await api.init();
  const first = api.putCurrent({ title: 'First' }),
    quit = api.quit(),
    second = api.putCurrent({ title: 'Second' });
  releaseFirst!();
  await first;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(
    calls.some(c => c.endpoint === 'quit'),
    false
  );
  releaseSecond!();
  await second;
  await quit;
  assert.equal(calls.at(-1)!.endpoint, 'quit');
  assert.equal(api.current.title, 'Second');
});

test('An older running helper is rejected with restart guidance before autosave can write', async () => {
  const { api, calls } = client(async () => ({ data: { storage: 'disk', token: 'old' } }));
  await api.init();
  assert.equal(api.mode, 'unavailable');
  assert.match(api.error, /Restart/);
  await assert.rejects(api.putCurrent({ title: 'Do not write to old helper' }), /Restart/);
  assert.equal(
    calls.some(c => c.method === 'PUT'),
    false
  );
});

test('Client waits for visible migration completion before reading saved data', async () => {
  let finish: (value?: unknown) => void,
    shown = false;
  const gate = new Promise(r => (finish = r)),
    { api, calls } = client(
      service(call =>
        call.endpoint === 'session'
          ? { data: { storage: 'disk', storageEngine: 'sqlite', token: 'test', startup: { phase: 'waiting' } } }
          : undefined
      ),
      {
        StorageUpgrade: {
          run: async () => {
            shown = true;
            await gate;
          },
        },
      }
    );
  const opening = api.init();
  while (!shown) await new Promise(r => setImmediate(r));
  assert.equal(
    calls.some(c => c.endpoint === 'current' || c.endpoint === 'packs'),
    false
  );
  finish!();
  await opening;
  assert.equal(api.mode, 'disk');
  assert.equal(
    calls.some(c => c.endpoint === 'current'),
    true
  );
});
test('Client startup failure blocks editor access but still lets users stop the helper', async () => {
  const { api, calls } = client(
    service(call =>
      call.endpoint === 'session'
        ? { data: { storage: 'disk', storageEngine: 'sqlite', token: 'test', startup: { phase: 'error' } } }
        : undefined
    ),
    {
      StorageUpgrade: {
        run: async () => {
          throw Error('Migration failed; source retained');
        },
      },
    }
  );
  await api.init();
  assert.equal(api.startupFailed, true);
  assert.equal(api.mode, 'unavailable');
  assert.equal(
    calls.some(c => c.endpoint === 'current' || c.endpoint === 'packs'),
    false
  );
  await api.quit();
  assert.equal(calls.at(-1)!.endpoint, 'quit');
});
