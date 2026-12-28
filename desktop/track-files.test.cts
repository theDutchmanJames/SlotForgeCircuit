'use strict';
const test: typeof import('node:test') = require('node:test');
const assert: typeof import('node:assert/strict') = require('node:assert/strict');
const fs: typeof import('node:fs') = require('node:fs');
const os: typeof import('node:os') = require('node:os');
const path: typeof import('node:path') = require('node:path');
const { EventEmitter } = require('node:events');
const { createTrackFiles, TRACK } = require('./track-files.cts');

type TestContext = import('node:test').TestContext;

// An IPC handler or listener as Electron calls it: the event, then what the page sent.
// any: IPC: what the page sent, and what the handler answers
type Handler = (event: unknown, ...args: any[]) => any;
// What Circuit sends the window about a track file.
interface TrackMessage {
  name?: string;
  text?: string;
  error?: string;
}
// The stand-in desktop a test drives.
interface Desktop {
  dir: string;
  sent: { channel: string; payload: TrackMessage }[];
  win: { minimized: boolean; focused: number; webContents: { send(channel: string, payload: unknown): unknown } };
  recentDocs: string[];
  window: unknown;
  dialogAnswer: { canceled: boolean; filePaths: string[] };
  logged: string[];
  lastDialog?: { defaultPath?: string };
  app: Record<string, (...args: never[]) => unknown>;
  make?: () => import('./track-files.cts').TrackFiles;
  // any: IPC: what the handler answers
  invoke?: (channel: string, ...args: unknown[]) => Promise<any>;
  ready?: () => void;
  file?: (name: string, text?: string) => string;
  recent?: () => { recent: string[]; lastFolder: string };
}
// desktop() sets these right after making the object (they refer to it), so what it returns has them all.
type ReadyDesktop = Desktop & Required<Pick<Desktop, 'make' | 'invoke' | 'ready' | 'file' | 'recent'>>;

// A stand-in for Electron: records what Circuit sends to the window and lets a test answer dialogs.
function desktop(t: TestContext, { automated = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'circuit-track-files-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const sent: Desktop['sent'] = [],
    handlers: Record<string, Handler> = {},
    listeners: Record<string, Handler> = {},
    recentDocs: string[] = [],
    win = {
      minimized: false,
      focused: 0,
      webContents: {
        send: (channel: string, payload: unknown) => sent.push({ channel, payload: payload as TrackMessage }),
      },
      isMinimized() {
        return this.minimized;
      },
      restore() {
        this.minimized = false;
      },
      focus() {
        this.focused++;
      },
    };
  const env: Desktop = {
    dir,
    sent,
    win,
    recentDocs,
    window: null,
    dialogAnswer: { canceled: true, filePaths: [] },
    logged: [],
    app: {
      getPath: (name: string) => (name === 'temp' ? path.join(dir, 'temp') : dir),
      addRecentDocument: (file: string) => recentDocs.push(file),
      clearRecentDocuments: () => recentDocs.splice(0),
    },
  };
  env.make = () =>
    createTrackFiles({
      app: env.app,
      dialog: {
        showOpenDialog: async (_w: unknown, options: unknown) => (
          (env.lastDialog = options as Desktop['lastDialog']),
          env.dialogAnswer
        ),
      },
      ipcMain: {
        on: (channel: string, fn: Handler) => (listeners[channel] = fn),
        handle: (channel: string, fn: Handler) => (handlers[channel] = fn),
      },
      getWindow: () => env.window,
      log: (message: string) => env.logged.push(message),
      automated,
    });
  env.invoke = async (channel: string, ...args: unknown[]) => handlers[channel]({}, ...args);
  env.ready = () => listeners['track:ready']({ sender: win.webContents });
  env.file = (name: string, text = '{"title":"' + name + '"}') => {
    const full = path.join(dir, name);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, text);
    return full;
  };
  env.recent = () => JSON.parse(fs.readFileSync(path.join(dir, 'recent-files.json'), 'utf8'));
  return env as ReadyDesktop;
}

test('track file names the desktop app accepts', () => {
  for (const name of ['Club.slotforge', 'Club.slotforge.json', 'club.SLOTFORGE', 'export.json'])
    assert.ok(TRACK.test(name), name);
  for (const name of ['Club.slotforge.txt', 'notes.txt', 'picture.png', 'slotforge'])
    assert.ok(!TRACK.test(name), name);
});

test('command-line arguments: only existing track files are opened; switches and folders are ignored', t => {
  const env = desktop(t),
    real = env.file('Oval.slotforge'),
    files = env.make();
  assert.deepEqual(files.fromArgs(['--portable-data-dir=x', env.dir, real, path.join(env.dir, 'missing.slotforge')]), [
    real,
  ]);
});

test('recent files: newest first, no duplicates whatever the case, at most 8, kept for the next start', t => {
  const env = desktop(t),
    files = env.make(),
    paths = Array.from({ length: 10 }, (_, i) => env.file(`Track ${i}.slotforge`));
  for (const p of paths) files.remember(p);
  // Windows and macOS ignore case in file names, so another case is the same file; on Linux it is not.
  const again = process.platform === 'linux' ? paths[9] : paths[9].toUpperCase();
  files.remember(again);
  const saved = env.recent();
  assert.equal(saved.recent.length, 8);
  assert.equal(saved.recent[0], path.resolve(again), 'the same file is not listed twice');
  assert.equal(saved.recent.filter(p => p.toLowerCase() === paths[9].toLowerCase()).length, 1);
  assert.ok(!saved.recent.includes(paths[0]) && !saved.recent.includes(paths[1]), 'the oldest drop off');
  assert.equal(saved.lastFolder.toLowerCase(), env.dir.toLowerCase());
  assert.equal(env.recentDocs.length, 11, 'every .slotforge file goes to the jump list');
  // A new start reads the list back.
  env.make();
  return env.invoke('track:recent').then(list => assert.equal(list.length, 8));
});

test('a damaged recent-files list is ignored, and one that cannot be saved does not stop Circuit', async t => {
  const env = desktop(t);
  fs.writeFileSync(path.join(env.dir, 'recent-files.json'), '{ not json');
  const files = env.make();
  assert.deepEqual(await env.invoke('track:recent'), []);
  fs.rmSync(path.join(env.dir, 'recent-files.json'));
  fs.mkdirSync(path.join(env.dir, 'recent-files.json')); // a folder in the way: writing fails
  files.remember(env.file('Oval.slotforge'));
  assert.match(env.logged[0], /Could not save recent files/);
  const list = await env.invoke('track:recent');
  assert.equal(list[0].name, 'Oval.slotforge', 'the list still works for this session');
});

test('a file opened before the window is ready is handed over when it asks, then focuses the window', t => {
  const env = desktop(t),
    files = env.make(),
    first = env.file('First.slotforge'),
    second = env.file('Second.slotforge');
  files.deliver(first);
  env.window = env.win;
  files.deliver(second); // window exists, but the page has not said it is ready
  assert.equal(env.sent.length, 0);
  env.ready();
  assert.deepEqual(
    env.sent.map(s => s.payload.name),
    ['First.slotforge', 'Second.slotforge']
  );
  assert.equal(env.sent[0].payload.text, '{"title":"First.slotforge"}');
  env.win.minimized = true;
  files.deliver(first);
  assert.equal(env.sent.length, 3);
  assert.equal(env.win.minimized, false, 'a minimised window comes back');
  assert.equal(env.win.focused, 1);
});

test('files too big or unreadable arrive as a clear message instead of a crash', t => {
  const env = desktop(t),
    files = env.make(),
    big = env.file('Huge.slotforge', 'x'.repeat(5 * 1024 * 1024 + 1));
  env.window = env.win;
  env.ready();
  files.deliver(big);
  files.deliver(path.join(env.dir, 'Gone.slotforge'));
  assert.match(env.sent[0].payload.error!, /smaller than 5 MB/);
  assert.equal(env.sent[0].payload.text, undefined);
  assert.match(env.sent[1].payload.error!, /Could not open this file/);
  assert.ok(!fs.existsSync(path.join(env.dir, 'recent-files.json')), 'a failed file is not remembered');
});

test('the Open dialog starts in the last folder and returns the file, nothing when cancelled', async t => {
  const env = desktop(t),
    files = env.make(),
    file = env.file('Club/Oval.slotforge');
  assert.equal(await env.invoke('track:open-dialog'), null);
  assert.equal(env.lastDialog!.defaultPath, env.dir, 'no last folder yet: Documents');
  env.dialogAnswer = { canceled: false, filePaths: [file] };
  const opened = await env.invoke('track:open-dialog');
  assert.equal(opened.name, 'Oval.slotforge');
  assert.equal(opened.path, file);
  await env.invoke('track:open-dialog');
  assert.equal(env.lastDialog!.defaultPath, path.dirname(file), 'the next dialog starts where the file was');
  env.dialogAnswer = { canceled: false, filePaths: [path.join(env.dir, 'Missing.slotforge')] };
  assert.match((await env.invoke('track:open-dialog')).error, /Could not open/);
  assert.equal(files.fromArgs([file]).length, 1);
});

test('recent files: missing ones drop off, only listed ones open, and Clear empties the jump list', async t => {
  const env = desktop(t),
    files = env.make(),
    keep = env.file('Keep.slotforge'),
    gone = env.file('Gone.slotforge'),
    later = env.file('Later.slotforge');
  for (const f of [keep, gone, later]) files.remember(f);
  fs.rmSync(gone);
  assert.deepEqual(
    (await env.invoke('track:recent')).map((r: { name: string }) => r.name),
    ['Later.slotforge', 'Keep.slotforge']
  );
  assert.match(
    (await env.invoke('track:open-recent', env.file('Other.slotforge'))).error,
    /no longer in the recent list/
  );
  assert.equal((await env.invoke('track:open-recent', keep)).name, 'Keep.slotforge');
  fs.rmSync(later);
  assert.match((await env.invoke('track:open-recent', later)).error, /Could not open/);
  assert.ok(!env.recent().recent.includes(later), 'a file that failed to open leaves the list');
  assert.deepEqual(await env.invoke('track:clear-recent'), []);
  assert.deepEqual(env.recent().recent, []);
  assert.deepEqual(env.recentDocs, []);
});

test('downloads: track files are offered as .slotforge in the last folder; other files keep their type', t => {
  const env = desktop(t),
    files = env.make(),
    session = new EventEmitter();
  files.handleDownloads(session);
  const download = (name: string, savedAs: string, state = 'completed') => {
    const item = new EventEmitter();
    Object.assign(item, {
      getFilename: () => name,
      setSaveDialogOptions: (o: unknown) => (item.options = o),
      setSavePath: (p: string) => (item.path = p),
      getSavePath: () => savedAs,
    });
    session.emit('will-download', {}, item);
    item.emit('done', {}, state);
    return item;
  };
  for (const name of ['Club', 'Prints']) fs.mkdirSync(path.join(env.dir, name));
  const track = download('Club Oval.slotforge.json', path.join(env.dir, 'Club', 'Club Oval.slotforge'));
  assert.equal(track.options.title, 'Save track file');
  assert.equal(track.options.defaultPath, path.join(env.dir, 'Club Oval.slotforge'));
  assert.deepEqual(track.options.filters[0].extensions, ['slotforge']);
  assert.equal(env.recent().recent[0], path.join(env.dir, 'Club', 'Club Oval.slotforge'));
  const pdf = download('Report.pdf', path.join(env.dir, 'Prints', 'Report.pdf'));
  assert.equal(pdf.options.title, 'Save PDF file');
  assert.equal(pdf.options.defaultPath, path.join(env.dir, 'Club', 'Report.pdf'), 'starts in the last folder');
  assert.equal(env.recent().lastFolder, path.join(env.dir, 'Prints'));
  assert.equal(env.recent().recent.length, 1, 'a PDF is not a recent track');
  download('Other.slotforge.json', path.join(env.dir, 'x.slotforge'), 'cancelled');
  download('Other.slotforge.json', '');
  assert.equal(env.recent().recent.length, 1, 'cancelled or unsaved downloads are not remembered');
});

test('Save and Open start in the folder used last after a restart, and in Documents while it is gone', async t => {
  const env = desktop(t),
    prints = path.join(env.dir, 'Prints');
  fs.mkdirSync(prints);
  // A new start: only what is on disk is known. Returns where the Save window starts.
  const start = (savedAs = '') => {
    const session = new EventEmitter(),
      item = new EventEmitter();
    env.make().handleDownloads(session);
    Object.assign(item, {
      getFilename: () => 'Board.stl',
      setSaveDialogOptions: (o: unknown) => (item.options = o),
      getSavePath: () => savedAs,
    });
    session.emit('will-download', {}, item);
    item.emit('done', {}, savedAs ? 'completed' : 'cancelled');
    return path.dirname(item.options.defaultPath);
  };
  assert.equal(start(path.join(prints, 'Board.stl')), env.dir, 'nothing used yet: Documents');
  assert.equal(start(), prints);
  await env.invoke('track:open-dialog');
  assert.equal(env.lastDialog!.defaultPath, prints);
  fs.rmdirSync(prints);
  assert.equal(start(), env.dir);
  await env.invoke('track:open-dialog');
  assert.equal(env.lastDialog!.defaultPath, env.dir);
  fs.mkdirSync(prints);
  assert.equal(start(), prints, 'the folder is back, such as a USB drive');
  // Damaged settings never stop a save.
  for (const text of ['{', 'null', '{"lastFolder":5}', '{"lastFolder":"Prints"}']) {
    fs.writeFileSync(path.join(env.dir, 'recent-files.json'), text);
    assert.equal(start(), env.dir, text);
  }
});

test('interface tests save downloads into a throwaway folder without a dialog', t => {
  const given = process.env.SLOTFORGE_TEST_DOWNLOADS;
  delete process.env.SLOTFORGE_TEST_DOWNLOADS;
  t.after(() => {
    delete process.env.SLOTFORGE_TEST_DOWNLOADS;
    if (given !== undefined) process.env.SLOTFORGE_TEST_DOWNLOADS = given;
  });
  const env = desktop(t, { automated: true }),
    files = env.make(),
    session = new EventEmitter();
  files.handleDownloads(session);
  const item = new EventEmitter();
  Object.assign(item, {
    getFilename: () => 'Oval.slotforge.json',
    setSaveDialogOptions: () => assert.fail('no dialog in tests'),
    setSavePath: (p: string) => (item.path = p),
    getSavePath: () => item.path,
  });
  session.emit('will-download', {}, item);
  assert.ok(item.path.startsWith(path.join(env.dir, 'temp', 'circuit-ui-')));
  assert.ok(item.path.endsWith('-Oval.slotforge.json'));
  // The test runner names its own folder, which it removes when the run ends.
  process.env.SLOTFORGE_TEST_DOWNLOADS = path.join(env.dir, 'run');
  session.emit('will-download', {}, item);
  assert.ok(item.path.startsWith(path.join(env.dir, 'run', 'circuit-ui-')));
});
