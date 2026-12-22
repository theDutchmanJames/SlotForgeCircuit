type TestContext = import('node:test').TestContext;
type IncomingMessage = import('node:http').IncomingMessage;
type ServerResponse = import('node:http').ServerResponse;
type AddressInfo = import('node:net').AddressInfo;
const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  { EventEmitter } = require('node:events'),
  fs: typeof import('node:fs/promises') = require('node:fs/promises'),
  path: typeof import('node:path') = require('node:path'),
  os: typeof import('node:os') = require('node:os'),
  { spawn }: typeof import('node:child_process') = require('node:child_process'),
  { launch, openBrowser } = require('./launcher.cts'),
  W = require('./windows-start.cts');
const tidy: (dir: string) => string = require('../app/test-tidy.cts');
// What the fake spawn was asked to run.
type SpawnCall = { command: string; args: string[]; options: import('node:child_process').SpawnOptions };
function fakeSpawn(code = 0, error?: Error) {
  const calls: SpawnCall[] = [];
  return {
    calls,
    spawn(command: string, args: string[], options: import('node:child_process').SpawnOptions) {
      calls.push({ command, args, options });
      const child = new EventEmitter();
      child.unref = () => {};
      queueMicrotask(() => (error ? child.emit('error', error) : child.emit('exit', code)));
      return child;
    },
  };
}
test('Windows browser opening uses ShellExecute and waits for successful handoff', async () => {
  const f = fakeSpawn(),
    url = 'http://127.0.0.1:8173/app/';
  await openBrowser(url, { platform: 'win32', spawnProcess: f.spawn });
  const c = f.calls[0];
  assert.equal(c.command, 'powershell.exe');
  assert.deepEqual(c.args.slice(0, 3), ['-NoProfile', '-NonInteractive', '-EncodedCommand']);
  const code = Buffer.from(c.args[3], 'base64').toString('utf16le');
  assert.match(code, /Start-Process -FilePath 'http:\/\/127\.0\.0\.1:8173\/app\/'/);
  assert.equal(c.options.windowsHide, true);
  assert.doesNotMatch(code, /rundll32/);
  let finished = false,
    child = new EventEmitter();
  child.unref = () => {};
  const pending = openBrowser(url, { platform: 'win32', spawnProcess: () => child }).then(() => (finished = true));
  await Promise.resolve();
  assert.equal(finished, false);
  child.emit('exit', 0);
  await pending;
  assert.equal(finished, true);
});
test('Browser opener failures propagate and macOS/Linux use their native URL openers', async () => {
  for (const [platform, command] of [
    ['darwin', 'open'],
    ['linux', 'xdg-open'],
  ]) {
    const f = fakeSpawn();
    await openBrowser('http://127.0.0.1:8173/app/', { platform, spawnProcess: f.spawn });
    assert.equal(f.calls[0].command, command);
    assert.deepEqual(f.calls[0].args, ['http://127.0.0.1:8173/app/']);
  }
  const failed = fakeSpawn(7),
    missing = fakeSpawn(0, Error('Opener unavailable'));
  await assert.rejects(
    openBrowser('http://127.0.0.1:8173/app/', { platform: 'win32', spawnProcess: failed.spawn }),
    /code 7/
  );
  await assert.rejects(
    openBrowser('http://127.0.0.1:8173/app/', { platform: 'win32', spawnProcess: missing.spawn }),
    /unavailable/
  );
});
test('A Linux opener that stays attached to the browser is accepted without a false timeout failure', async () => {
  const child = new EventEmitter();
  let detached: boolean | undefined = false,
    unreferenced = false;
  child.unref = () => (unreferenced = true);
  await openBrowser('http://127.0.0.1:8173/app/', {
    platform: 'linux',
    spawnProcess: (_command: string, _args: string[], options: import('node:child_process').SpawnOptions) => {
      detached = options.detached;
      return child;
    },
  });
  assert.equal(detached, true);
  assert.equal(unreferenced, true);
});
test('macOS/Linux startup scripts preserve logs and quote special paths; Linux desktop fields stay literal', () => {
  const P = require('./posix-start.cts'),
    home = "/home/Name O'Brian/SlotForge 100% $test `track`",
    s = P.start(home + '/runtime/node'),
    d = P.desktop(home);
  assert.match(s, />>"\$ROOT\/data\/launcher\.log"/);
  assert.match(s, /\[ ! -x /);
  assert.match(s, /\[ ! -f "\$ROOT\/launcher\.cts" \]/);
  assert.ok(s.includes(P.quoteShell(home + '/runtime/node')));
  assert.match(s, /nohup /);
  assert.match(d, /Exec=\/bin\/sh "/);
  assert.match(d, /100%%/);
  assert.ok(d.includes('\\\\$test'));
  assert.ok(d.includes('\\\\`track\\\\`'));
  assert.equal(P.quoteDesktop('/home/test/a\\b'), '"/home/test/a' + '\\'.repeat(4) + 'b"');
  assert.match(d, /Terminal=false/);
});
test('macOS/Linux bootstrap runtime names and checksums match the pinned manifest', () => {
  const source = require('node:fs').readFileSync(path.join(__dirname, 'bootstrap.sh'), 'utf8'),
    manifest = require('./node-runtimes.json');
  for (const key of ['darwin-x64', 'darwin-arm64', 'linux-x64', 'linux-arm64']) {
    assert.ok(source.includes(key + ')'));
    assert.ok(source.includes(manifest.platforms[key].file));
    assert.ok(source.includes(manifest.platforms[key].sha256));
  }
  for (const file of ['bootstrap.sh', '../Install macOS.command', '../Install Linux.sh']) {
    const body = require('node:fs').readFileSync(path.join(__dirname, file), 'utf8');
    assert.ok(body.startsWith('#!/bin/sh\n'));
    assert.ok(!body.includes('\r'));
  }
});
test('Windows startup hides only the helper and reports missing runtime/launcher files', () => {
  const s = W.vbs('C:\\User files\\SlotForge Ω & games\\node.exe');
  assert.match(s, /SlotForge Ω & games/);
  assert.match(s, /FileExists\(node\)/);
  assert.match(s, /FileExists\(launcher\)/);
  assert.match(s, /sh\.Run\(q & node & q & " " & q & launcher & q, 0, False\)/);
  assert.match(s, /MsgBox/);
  assert.match(W.batch(), /wscript\.exe "%~dp0Start SlotForge\.vbs"/);
  assert.doesNotMatch(W.batch(), /Start-Process/);
});
async function fixture(t: TestContext) {
  const home = tidy(await fs.mkdtemp(path.join(os.tmpdir(), 'slotforge-launcher-test-'))),
    relative = 'app/test-build',
    app = path.join(home, relative),
    source = path.resolve(__dirname, '../app');
  await fs.mkdir(path.join(app, 'app'), { recursive: true });
  await fs.writeFile(path.join(home, 'active-app.json'), JSON.stringify({ directory: relative }));
  await fs.writeFile(path.join(app, '.ready.json'), '{}');
  for (const name of ['disk-store.cts', 'serve.cts', 'storage-startup.cts', 'integration.ts'])
    await fs.writeFile(
      path.join(app, 'app', name),
      'module.exports=require(' + JSON.stringify(path.join(source, name)) + ');'
    );
  t.after(async () => {
    assert.ok(home.startsWith(path.join(os.tmpdir(), 'slotforge-launcher-test-')));
    await fs.rm(home, { recursive: true, force: true });
  });
  return home;
}
test('Starting or reusing a server awaits browser handoff and records the usable address', async t => {
  const home = await fixture(t),
    opened: string[] = [],
    a = await launch(home, { port: 0, browserOpener: async (url: string) => opened.push(url) });
  t.after(async () => {
    a.server.closeAllConnections();
    await new Promise(r => a.server.close(r));
  });
  const port = +new URL(a.url).port;
  assert.equal((await (await fetch(a.url.replace('/app/', '/api/health'))).json()).app, 'SlotForgeTrackBuilder');
  const b = await launch(home, { port, browserOpener: async (url: string) => opened.push(url) });
  assert.equal(b.reused, true);
  assert.deepEqual(opened, [a.url, a.url]);
  const log = await fs.readFile(path.join(home, 'data/launcher.log'), 'utf8');
  assert.match(log, /App ready: http:\/\/127\.0\.0\.1:/);
  assert.equal(log.match(/handoff completed/g)!.length, 2);
});
test('Fatal startup errors leave a diagnostic log instead of disappearing silently', async t => {
  const home = await fixture(t);
  await fs.writeFile(path.join(home, 'active-app.json'), JSON.stringify({ directory: '../wrong-app' }));
  const child = spawn(process.execPath, [path.join(__dirname, 'launcher.cts'), '--home', home, '--no-open'], {
    windowsHide: true,
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let error = '';
  child.stderr.on('data', c => (error += c));
  const exit = await new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('exit', resolve);
  });
  assert.equal(exit, 1);
  assert.match(error, /Invalid installed app pointer/);
  assert.match(
    await fs.readFile(path.join(home, 'data/launcher.log'), 'utf8'),
    /Startup failed: Error: Invalid installed app pointer/
  );
});
test('A failed browser handoff keeps the app available and supplies an address and log', async t => {
  const home = await fixture(t),
    messages: string[] = [],
    a = await launch(home, {
      port: 0,
      browserOpener: async () => {
        throw Error('Browser association broken');
      },
      notifyUser: (_home: string, message: string) => messages.push(message),
    });
  t.after(async () => {
    a.server.closeAllConnections();
    await new Promise(r => a.server.close(r));
  });
  assert.equal(messages.length, 1);
  assert.ok(messages[0].includes(a.url));
  assert.ok(messages[0].includes('launcher.log'));
  assert.equal((await fetch(a.url.replace('/app/', '/api/health'))).status, 200);
  assert.match(
    await fs.readFile(path.join(home, 'data/launcher.log'), 'utf8'),
    /Browser handoff failed: Browser association broken/
  );
});

test('An older helper using the same data folder blocks migration before any files change', async t => {
  const home = await fixture(t),
    directory = path.join(home, 'data'),
    old = await new (require('../app/legacy-disk-store.cts').DiskStore)(directory).init();
  await old.putDesign(
    require('../app/integration.ts').prepare(
      require('../integration/slotforge-timing/fixtures/01-closed-oval.slotforge.json')
    ),
    null
  );
  const bytes = await fs.readFile(old.file),
    instanceId = require('node:crypto').createHash('sha256').update(directory).digest('hex'),
    server = require('node:http').createServer((_req: IncomingMessage, res: ServerResponse) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          app: 'SlotForgeTrackBuilder',
          version: require('../app/integration.ts').VERSION,
          buildId: 'app/test-build',
          instanceId,
        })
      );
    });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise(r => server.close(r));
  });
  const port = (server.address() as AddressInfo).port;
  await assert.rejects(launch(home, { port, open: false }), /No migration was started/);
  assert.deepEqual(await fs.readFile(old.file), bytes);
  await assert.rejects(
    fs.stat(path.join(directory, 'workspace.sqlite')),
    (e: NodeJS.ErrnoException) => e.code === 'ENOENT'
  );
});

test('Launcher opens a legacy workspace with a visible startup gate before converting any data', async t => {
  const home = await fixture(t),
    old = await new (require('../app/legacy-disk-store.cts').DiskStore)(path.join(home, 'data')).init(),
    raw = require('../app/integration.ts').prepare(
      require('../integration/slotforge-timing/fixtures/01-closed-oval.slotforge.json')
    );
  await old.putDesign(raw, null);
  const original = await fs.readFile(old.file),
    a = await launch(home, { port: 0, open: false });
  t.after(async () => {
    a.server.closeAllConnections();
    await new Promise(r => a.server.close(r));
  });
  const base = new URL(a.url).origin,
    session = await (await fetch(base + '/api/session', { headers: { 'X-SlotForge-Client': '1' } })).json();
  assert.equal(session.startup.phase, 'waiting');
  await assert.rejects(
    fs.stat(path.join(home, 'data/workspace.sqlite')),
    (e: NodeJS.ErrnoException) => e.code === 'ENOENT'
  );
  const headers = { 'X-SlotForge-Token': session.token, Origin: base, 'Content-Type': 'application/json' };
  await fetch(base + '/api/storage-startup', { method: 'POST', headers, body: '{}' });
  let status;
  for (let i = 0; i < 100; i++) {
    status = await (await fetch(base + '/api/storage-startup', { headers })).json();
    if (status.phase !== 'running') break;
    await new Promise(r => setTimeout(r, 20));
  }
  assert.equal(status.phase, 'ready');
  assert.equal(status.result.tracks, 1);
  assert.deepEqual(await fs.readFile(old.file), original);
  await fetch(base + '/api/quit', { method: 'POST', headers, body: '{}' });
  if (a.server.listening) await new Promise(r => a.server.once('close', r));
});
