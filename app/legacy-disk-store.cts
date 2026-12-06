// User data is separate from app versions. A complete, validated workspace is
// replaced atomically; older versions and deleted designs remain recoverable.
import type { CustomPack } from './custom-packs.ts';
const fs: typeof import('node:fs/promises') = require('node:fs/promises'),
  path: typeof import('node:path') = require('node:path'),
  os: typeof import('node:os') = require('node:os'),
  crypto: typeof import('node:crypto') = require('node:crypto'),
  I: typeof import('./integration.ts') = require('./integration.ts'),
  CP: typeof import('./custom-packs.ts') = require('./custom-packs.ts'),
  DL: typeof import('./design-library.ts') = require('./design-library.ts');

/** A layout as stored: validated by integration.prepare, without the prepared geometry. */
export type SavedLayout = ReturnType<typeof I.prepare>;
/** The custom track packs as stored (custom-packs serialize). */
export type PackLibraryData = ReturnType<typeof CP.serialize>;
/** The saved Track Library design the autosave was opened from. */
export type LibrarySource = { id: string; revision: string };
export interface CurrentRecord {
  revision: string;
  updatedAt: string;
  data: SavedLayout;
  librarySource?: LibrarySource;
}
export interface PacksRecord {
  revision: string;
  updatedAt: string;
  data: PackLibraryData;
}
export interface DesignRecord {
  id: string;
  revision: string;
  updatedAt: string;
  layout: SavedLayout;
  favourite?: boolean;
  importSignature?: string;
}
export type TrashRecord = DesignRecord & { deletedAt: string };
export interface WorkspaceState {
  format: 'slotforge.disk-workspace';
  version: 1;
  revision: string;
  current: CurrentRecord | null;
  packs: PacksRecord | null;
  designs: DesignRecord[];
  trash: TrashRecord[];
}
/** A portable workspace backup (Storage > Download workspace backup). */
export interface WorkspaceTransfer {
  format: 'slotforge.workspace-transfer';
  version: 1;
  createdAt: string;
  current: SavedLayout | null;
  customLibrary: PackLibraryData;
  designs: SavedLayout[];
}
export type ImportResult = { tracksAdded: number; tracksSkipped: number; packsAdded: number };
/** An error with the HTTP status the server answers with. */
export type StorageError = Error & { status?: number; code?: string };
/** Releases the write lock. */
export type Release = () => Promise<void>;
/** What `require('./legacy-disk-store.cts')` returns. */
export type LegacyStoreModule = {
  DiskStore: typeof DiskStore;
  home: typeof home;
  MAX: number;
  cleanLayout: typeof cleanLayout;
  validate: typeof validate;
  layoutSignature: typeof layoutSignature;
  packSignature: typeof packSignature;
};
/** What a `mutate` step returns when nothing needs writing. */
type Unchanged<T> = { [NO_WRITE]: true; value: T };

const NO_WRITE = Symbol('no-write'),
  MAX = 50 * 1024 * 1024,
  clone = <T,>(x: T): T => structuredClone(x),
  revision = () => crypto.randomUUID();
// The write lock names the program that holds it (SlotForgeCircuit.exe, electron, node…).
const PROGRAM = path.basename(process.execPath),
  NO_LINKS = new Set(['EPERM', 'ENOTSUP', 'ENOSYS', 'EINVAL', 'EXDEV']);
// The program now running as `pid`, or null when that cannot be found out (then the lock is
// treated as held, the safe choice). Only asked when a lock is found in the way.
function programOf(pid: number): string | null {
  try {
    const { spawnSync } = require('node:child_process');
    if (process.platform === 'win32') {
      const out = spawnSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], {
        encoding: 'utf8',
        timeout: 5000,
        windowsHide: true,
      }).stdout;
      const name = /^"([^"]+)","(\d+)"/m.exec(out || '');
      return name && Number(name[2]) === pid ? name[1] : null;
    }
    // Linux: /proc names the real program; ps reports thread names such as "MainThread".
    if (process.platform === 'linux') {
      try {
        return path.basename(
          require('node:fs')
            .readlinkSync(`/proc/${pid}/exe`)
            .replace(/ \(deleted\)$/, '')
        );
      } catch {}
    }
    const out = spawnSync('ps', ['-o', 'comm=', '-p', String(pid)], { encoding: 'utf8', timeout: 5000 }).stdout;
    return out?.trim() ? path.basename(out.trim()) : null;
  } catch {
    return null;
  }
}
// Linux shortens program names to 15 characters; Windows ignores case.
function sameProgram(a: string, b: string) {
  const clean = (s: string) =>
    s
      .toLowerCase()
      .replace(/\.exe$/, '')
      .slice(0, 15);
  return clean(a) === clean(b);
}
// Circuit retains the original installation path so upgrades find saved work.
function home(platform = process.platform, env = process.env, user = os.homedir()) {
  if (env.SLOTFORGE_HOME) return path.resolve(env.SLOTFORGE_HOME);
  return platform === 'win32'
    ? path.join(env.LOCALAPPDATA || path.join(user, 'AppData', 'Local'), 'SlotForgeTrackBuilder')
    : platform === 'darwin'
      ? path.join(user, 'Library', 'Application Support', 'SlotForgeTrackBuilder')
      : path.join(env.XDG_DATA_HOME || path.join(user, '.local', 'share'), 'SlotForgeTrackBuilder');
}
function error(message: string, status = 400) {
  const e: Error & { status?: number } = Error(message);
  e.status = status;
  return e;
}
function cleanLayout(raw: unknown): SavedLayout {
  if (Buffer.byteLength(JSON.stringify(raw)) > 5 * 1024 * 1024) throw error('A layout exceeds the 5 MiB limit.');
  return I.prepare(raw, undefined, false);
}
function layoutSignature(value: SavedLayout) {
  const t: Partial<SavedLayout['timing']> = value.timing || {};
  return I.hash(
    I.canonical({
      title: value.title,
      pieces: value.pieces,
      definitions: value.definitions,
      profile: value.profile,
      workspace: value.workspace || null,
      timing: { startFinish: t.startFinish || null, direction: t.direction || 1, routeLabels: t.routeLabels || {} },
    })
  );
}
function packSignature(value: ReturnType<typeof CP.exportPack>) {
  return I.hash(I.canonical({ ...value, pieces: value.pieces.map(({ id, ...rest }) => rest) }));
}
// any: the workspace file read from disk (saved storage), checked here
function validate(state: any): WorkspaceState {
  if (
    state?.format !== 'slotforge.disk-workspace' ||
    state.version !== 1 ||
    !Array.isArray(state.designs) ||
    state.designs.length > 200 ||
    !Array.isArray(state.trash)
  )
    throw error('Invalid workspace file. The original has been retained.', 500);
  const ids = new Set();
  for (const r of state.designs) {
    if (
      !r ||
      typeof r.id !== 'string' ||
      ids.has(r.id) ||
      typeof r.revision !== 'string' ||
      r.layout?.design?.id !== r.id
    )
      throw error('Invalid saved track record.', 500);
    ids.add(r.id);
    cleanLayout(r.layout);
  }
  if (state.current) cleanLayout(state.current.data);
  if (state.packs) CP.read(state.packs.data);
  return state;
}
class DiskStore {
  declare queue: Promise<unknown>;
  declare file: string;
  declare directory: string;
  constructor(directory: string) {
    this.directory = path.resolve(directory);
    this.file = path.join(this.directory, 'workspace.json');
    this.queue = Promise.resolve();
  }
  async init() {
    await fs.mkdir(this.directory, { recursive: true, mode: 0o700 });
    if ((await fs.lstat(this.directory)).isSymbolicLink())
      throw error('The data directory must not be a symbolic link.', 500);
    await fs.mkdir(path.join(this.directory, 'backups'), { mode: 0o700, recursive: true });
    await fs.writeFile(
      path.join(this.directory, 'ABOUT-YOUR-DATA.txt'),
      'SlotForge Circuit user data\nworkspace.json holds autosave, saved tracks and custom packs.\nbackups/ retains the 20 previous successful workspace versions.\nThe app never replaces an unreadable workspace with an empty one.\nStop all SlotForge launchers before restoring a backup as workspace.json.\nApp updates use a separate app/ folder and do not replace this directory.\nBack up this entire data folder to another disk for protection against disk loss.\n',
      { mode: 0o600 }
    );
    return this;
  }
  async read(): Promise<WorkspaceState> {
    try {
      const stat = await fs.lstat(this.file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX)
        throw error('Workspace file is invalid or too large. Original retained.', 500);
      return validate(JSON.parse(await fs.readFile(this.file, 'utf8')));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT')
        return {
          format: 'slotforge.disk-workspace',
          version: 1,
          revision: revision(),
          current: null,
          packs: null,
          designs: [],
          trash: [],
        };
      if ((e as StorageError).status) throw e;
      throw error('Cannot read workspace.json. Original retained; restore a copy from backups.', 500);
    }
  }
  async lock(): Promise<Release> {
    const file = path.join(this.directory, '.write-lock'),
      token = revision(),
      checked = new Map<number, string | null>();
    let linkable = true;
    // The lock is written whole into a temporary file and then linked into place, which fails
    // if a lock is already there: a crash can no longer leave an empty or half-written lock.
    const temp = path.join(this.directory, '.write-lock-' + token + '.tmp');
    await fs.writeFile(temp, JSON.stringify({ pid: process.pid, program: PROGRAM, token }), {
      mode: 0o600,
      flag: 'wx',
    });
    try {
      for (let i = 0; i < 100; i++) {
        try {
          if (linkable) await fs.link(temp, file);
          else {
            // FAT and exFAT drives (USB sticks) have no hard links: create, then fill.
            const handle = await fs.open(file, 'wx', 0o600);
            try {
              await handle.writeFile(await fs.readFile(temp));
            } catch (e) {
              await handle.close().catch(() => {});
              await fs.unlink(file).catch(() => {});
              throw e;
            }
            await handle.close();
          }
          return async () => {
            try {
              const value = JSON.parse(await fs.readFile(file, 'utf8'));
              if (value.token === token) await fs.unlink(file);
            } catch {}
          };
        } catch (e) {
          if (linkable && NO_LINKS.has((e as NodeJS.ErrnoException).code!)) {
            linkable = false;
            i--;
            continue;
          }
          if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
        }
        try {
          const before = await fs.lstat(file),
            text = await fs.readFile(file, 'utf8');
          let value;
          try {
            value = JSON.parse(text);
          } catch {}
          let abandoned = false;
          if (Number.isInteger(value?.pid) && value.pid > 0) {
            try {
              process.kill(value.pid, 0);
              // Windows soon gives a finished process's number to another program. A lock
              // whose number now belongs to a different program was left by a crash.
              if (typeof value.program === 'string') {
                if (!checked.has(value.pid)) checked.set(value.pid, programOf(value.pid));
                const now = checked.get(value.pid) as string | null; // set just above
                abandoned = now !== null && !sameProgram(now, value.program);
              }
            } catch (check) {
              abandoned = (check as NodeJS.ErrnoException).code === 'ESRCH';
            }
          }
          // Older copies of Circuit created the lock first and filled it after, so a crash in
          // between could leave an empty or partial file. Allow time for a live writer to finish.
          else abandoned = before.isFile() && Date.now() - before.mtimeMs > 30000;
          if (abandoned) {
            const after = await fs.lstat(file);
            if (
              before.dev === after.dev &&
              before.ino === after.ino &&
              before.mtimeMs === after.mtimeMs &&
              before.size === after.size &&
              text === (await fs.readFile(file, 'utf8'))
            ) {
              await fs.unlink(file);
              continue;
            }
          }
        } catch {}
        await new Promise(r => setTimeout(r, 25));
      }
    } finally {
      await fs.unlink(temp).catch(() => {});
    }
    throw error('Another SlotForge window is writing files. Please retry.', 409);
  }
  mutate<T>(fn: (state: WorkspaceState) => T | Unchanged<T>): Promise<T> {
    const run = async () => {
      const release = await this.lock();
      try {
        const state = await this.read(),
          result = (await fn(state)) as T & Partial<Unchanged<T>>;
        if (result?.[NO_WRITE]) return clone(result.value as T);
        state.revision = revision();
        state.trash = state.trash.slice(-20);
        let text = JSON.stringify(state, null, 2) + '\n';
        while (Buffer.byteLength(text) > MAX && state.trash.length) {
          state.trash.shift();
          text = JSON.stringify(state, null, 2) + '\n';
        }
        if (Buffer.byteLength(text) > MAX)
          throw error('The workspace exceeds 50 MiB. Export or remove some library tracks.');
        const temp = path.join(this.directory, '.workspace-' + revision() + '.tmp');
        let backup;
        try {
          try {
            backup = path.join(this.directory, 'backups', Date.now() + '-' + revision() + '.json');
            await fs.copyFile(this.file, backup);
          } catch (e) {
            if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
          }
          const handle = await fs.open(temp, 'wx', 0o600);
          try {
            await handle.writeFile(text);
            await handle.sync();
          } finally {
            await handle.close();
          }
          await fs.rename(temp, this.file);
          try {
            const dir = await fs.open(this.directory, 'r');
            try {
              await dir.sync();
            } finally {
              await dir.close();
            }
          } catch {}
          const names = (await fs.readdir(path.join(this.directory, 'backups')))
            .filter(n => /^\d+-[\w-]+\.json$/.test(n))
            .sort();
          for (const name of names.slice(0, -20))
            await fs.unlink(path.join(this.directory, 'backups', name)).catch(() => {});
          return clone(result);
        } catch (e) {
          await fs.unlink(temp).catch(() => {});
          throw e;
        }
      } finally {
        await release();
      }
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => {});
    return next;
  }
  check(record: { revision: string } | null | undefined, expected: string | null | undefined) {
    if ((record?.revision || null) !== (expected ?? null))
      throw error(
        'This file changed in another window. Reload before saving, or export your current work as JSON.',
        409
      );
  }
  async current() {
    return clone((await this.read()).current);
  }
  async packs() {
    return clone((await this.read()).packs);
  }
  async list() {
    return clone((await this.read()).designs).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  async get(id: string) {
    const r = (await this.read()).designs.find(r => r.id === id);
    if (!r) throw error('This track is no longer in the library.', 404);
    return clone(r);
  }
  async putCurrent(raw: unknown, expected: string | null, librarySource: unknown = null) {
    const data = cleanLayout(raw),
      source = DL.validateSource(librarySource, data.design.id);
    return this.mutate(s => {
      if (
        s.current &&
        I.canonical(s.current.data) === I.canonical(data) &&
        I.canonical(s.current.librarySource || null) === I.canonical(source)
      )
        return { [NO_WRITE]: true, value: s.current };
      this.check(s.current, expected);
      return (s.current = {
        revision: revision(),
        updatedAt: new Date().toISOString(),
        data,
        ...(source ? { librarySource: source } : {}),
      });
    });
  }
  async putPacks(raw: unknown, expected: string | null) {
    const data = CP.serialize(CP.read(raw));
    return this.mutate(s => {
      if (s.packs && I.canonical(s.packs.data) === I.canonical(data)) return { [NO_WRITE]: true, value: s.packs };
      this.check(s.packs, expected);
      return (s.packs = { revision: revision(), updatedAt: new Date().toISOString(), data });
    });
  }
  async putDesign(raw: unknown, expected: string | null) {
    const layout = cleanLayout(raw),
      id = layout.design.id;
    return this.mutate(s => {
      const index = s.designs.findIndex(r => r.id === id);
      this.check(s.designs[index], expected);
      if (index < 0 && s.designs.length >= 200) throw error('The Track Library supports 200 saved tracks.');
      const r = { id, revision: revision(), updatedAt: new Date().toISOString(), layout };
      if (index < 0) s.designs.push(r);
      else s.designs[index] = r;
      return r;
    });
  }
  remove(id: string, expected: string | null) {
    return this.mutate(s => {
      const i = s.designs.findIndex(r => r.id === id);
      if (i < 0) throw error('This track is no longer in the library.', 404);
      this.check(s.designs[i], expected);
      s.trash.push({ ...s.designs[i], deletedAt: new Date().toISOString() });
      s.designs.splice(i, 1);
      return { removed: true };
    });
  }
  async exportBundle(): Promise<WorkspaceTransfer> {
    const s = await this.read();
    return {
      format: 'slotforge.workspace-transfer',
      version: 1,
      createdAt: new Date().toISOString(),
      current: s.current?.data || null,
      customLibrary: s.packs?.data || CP.serialize(CP.empty()),
      designs: s.designs.map(r => r.layout),
    };
  }
  // any: an untrusted workspace-transfer file sent by the page, checked here
  async importBundle(raw: any): Promise<ImportResult> {
    if (
      raw?.format !== 'slotforge.workspace-transfer' ||
      raw.version !== 1 ||
      !Array.isArray(raw.designs) ||
      raw.designs.length > 200
    )
      throw error('Choose a SlotForge workspace-transfer JSON file.');
    const imported = raw.designs.map(cleanLayout),
      current = raw.current ? cleanLayout(raw.current) : null,
      packs = CP.read(raw.customLibrary);
    return this.mutate(s => {
      let added = 0,
        skipped = 0,
        packCount = 0;
      for (const layout of [...imported, ...(current ? [current] : [])]) {
        const signature = layoutSignature(layout);
        if (s.designs.some(r => r.importSignature === signature || layoutSignature(r.layout) === signature)) {
          skipped++;
          continue;
        }
        let value = layout;
        if (s.designs.some(r => r.id === value.design.id))
          value = DL.prepare(value, value.title.slice(0, 89) + ' (imported)', true);
        if (s.designs.length >= 200) throw error('Import would exceed 200 saved tracks. No changes were written.');
        s.designs.push({
          id: value.design.id,
          revision: revision(),
          updatedAt: new Date().toISOString(),
          layout: value,
          importSignature: signature,
        });
        added++;
      }
      const target = CP.read(s.packs?.data);
      for (const p of packs.packs) {
        const pack = CP.exportPack(p);
        if (target.packs.some((t: CustomPack) => packSignature(CP.exportPack(t)) === packSignature(pack))) continue;
        target.packs.push({ ...CP.importPack(pack, target), inLibrary: p.inLibrary });
        packCount++;
      }
      if (packCount)
        s.packs = { revision: revision(), updatedAt: new Date().toISOString(), data: CP.serialize(target) };
      return { tracksAdded: added, tracksSkipped: skipped, packsAdded: packCount };
    });
  }
}
module.exports = { DiskStore, home, MAX, cleanLayout, validate, layoutSignature, packSignature };
