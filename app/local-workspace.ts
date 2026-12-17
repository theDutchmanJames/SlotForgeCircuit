import * as StorageUpgrade from './storage-upgrade.ts';
import type * as DesignLibrary from './design-library.ts';

// What the local app's /api endpoints send back (app/serve.cts, app/sqlite-store.cts).
/** A saved drawing or custom library as stored: checked by the layout and pack code when read. */
// any: saved drawings and libraries from the local server (saved storage), checked when read
type RawData = any;
/** Where the current drawing came from in the Track Library (checked by DesignLibrary.validateSource). */
// any: saved with the drawing (saved storage), checked by DesignLibrary.validateSource
export type LibrarySource = Record<string, any> | null;
export interface MigrationResult {
  migrated: boolean;
  tracks: number;
  packs: number;
  pieces: number;
  current: boolean;
}
export interface StartupStatus {
  phase: 'waiting' | 'running' | 'ready' | 'error';
  error: string | null;
  result: MigrationResult | null;
}
export interface Session {
  storage: 'disk';
  storageEngine: string;
  version: string;
  instanceId: string;
  dataDirectory: string;
  token: string;
  startup?: StartupStatus;
}
/** The current drawing or the custom library, as the server keeps it. */
export interface Revisioned {
  revision: string;
  updatedAt: string;
  data: RawData;
  librarySource?: LibrarySource;
}
export interface SavedDesign {
  id: string;
  revision: string;
  updatedAt: string;
  layout: RawData;
  favourite?: true;
}
/** A Track Library card: the server makes it with DesignLibrary.summarize. */
export type DesignSummary = ReturnType<typeof DesignLibrary.summarize>;
export type TrashedDesign = DesignSummary & { deletedAt: string };
export interface DesignPage {
  items: DesignSummary[];
  total: number;
  offset: number;
  limit: number;
}
export type PageOptions = { query?: string; offset?: number; limit?: number };
export interface DesignPreview {
  svg: string;
  revision: string;
}
export interface WorkspaceTransfer {
  format: 'slotforge.workspace-transfer';
  version: 1;
  createdAt: string;
  current: RawData;
  customLibrary: RawData;
  designs: RawData[];
}
export interface ImportResult {
  tracksAdded: number;
  tracksSkipped: number;
  packsAdded: number;
}
/** A save the page delays until editing pauses. */
export interface DeferredSave {
  pending(): boolean;
  run(): void;
}
/** Sends one request to the local app and returns its JSON reply. */
export type Request = <T = unknown>(endpoint: string, method?: string, value?: unknown) => Promise<T>;
type StoreKey = 'current' | 'packs';

let mode: 'browser' | 'disk' | 'unavailable' = 'browser',
  session: Session | null = null,
  startupError = '',
  startupFailed = false,
  current: Revisioned | null = null,
  packs: Revisioned | null = null,
  tail: Promise<unknown> = Promise.resolve(),
  pending = 0;
const blocked = new Set<StoreKey>(),
  saveErrors = new Map<StoreKey, Error>(),
  // Saves the page has scheduled but not started yet (see deferred()); flush() starts them.
  deferredSaves = new Set<DeferredSave>();
async function request<T = unknown>(endpoint: string, method = 'GET', value?: unknown): Promise<T> {
  if (mode === 'unavailable' && !(startupFailed && endpoint === 'quit')) throw Error(startupError);
  const response = await fetch('/api/' + endpoint, {
    method,
    headers: {
      'X-SlotForge-Client': '1',
      ...(session ? { 'X-SlotForge-Token': session.token } : {}),
      ...(value !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(value !== undefined ? { body: JSON.stringify(value) } : {}),
    signal: AbortSignal.timeout(
      ['import-workspace', 'export-workspace', 'previous-workspace'].includes(endpoint) ? 300000 : 20000
    ),
  });
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw Error('The local app returned an invalid response. Reload through its launcher.');
  }
  if (!response.ok) {
    throw Object.assign(Error(data?.error || 'Local disk request failed.'), { status: response.status });
  }
  return data;
}
function queue<T>(fn: () => Promise<T>): Promise<T> {
  pending++;
  const result = tail.then(fn, fn).finally(() => pending--);
  tail = result.catch(() => {});
  return result;
}
// Registers a save the page delays until editing pauses: { pending(): boolean, run(): void }.
// flush() (and so quit, export and import) starts it at once, and unsaved reports it.
function deferred(save: DeferredSave) {
  deferredSaves.add(save);
}
async function flush() {
  for (const save of deferredSaves) if (save.pending()) save.run();
  for (;;) {
    const waiting = tail;
    await waiting;
    if (waiting === tail) return;
  }
}
async function init() {
  if (!/^https?:$/.test(location.protocol)) return;
  try {
    const response = await fetch('/api/session', {
      headers: { 'X-SlotForge-Client': '1' },
      signal: AbortSignal.timeout(4000),
    });
    if (response.status === 404) return;
    if (!response.ok) throw Error('Local storage service is unavailable.');
    session = (await response.json()) as Session;
    if (session.storage !== 'disk') throw Error('Unexpected local storage service.');
    if (session.storageEngine !== 'sqlite')
      throw Error('Restart Circuit’s local helper to finish the SQLite update, then reload this page.');
    mode = 'disk';
    if (session.startup) {
      try {
        await StorageUpgrade.run(session.startup, request);
      } catch (e) {
        startupFailed = true;
        throw e;
      }
    }
    [current, packs] = await Promise.all([request<Revisioned | null>('current'), request<Revisioned | null>('packs')]);
  } catch (e) {
    mode = 'unavailable';
    startupError = 'Disk storage unavailable: ' + (e as Error).message;
  }
}
function put(key: StoreKey, data: RawData, librarySource: LibrarySource = null): Promise<Revisioned> {
  const copy = structuredClone(data),
    source = structuredClone(librarySource);
  return queue(async () => {
    if (blocked.has(key)) throw Error('Another window changed this file. Reload before saving, or export your work.');
    try {
      const previous = key === 'current' ? current : packs,
        result = await request<Revisioned>(key, 'PUT', {
          data: copy,
          expectedRevision: previous?.revision || null,
          ...(key === 'current' ? { librarySource: source } : {}),
        });
      if (key === 'current') current = result;
      else packs = result;
      saveErrors.delete(key);
      return result;
    } catch (e) {
      saveErrors.set(key, e as Error);
      if ((e as Error & { status?: number }).status === 409) blocked.add(key);
      throw e;
    }
  });
}
async function list() {
  return request<SavedDesign[]>('designs');
}
async function summaries() {
  return request<DesignSummary[]>('design-summaries');
}
async function page(options: PageOptions) {
  return request<DesignPage>('design-page?' + new URLSearchParams(options as Record<string, string>));
}
async function preview(id: string) {
  return request<DesignPreview>('design-preview/' + encodeURIComponent(id));
}
async function get(id: string) {
  return request<SavedDesign>('designs/' + encodeURIComponent(id));
}
function putDesign(data: RawData, expectedRevision: string | null = null) {
  const copy = structuredClone(data);
  return queue(() => request<SavedDesign>('designs', 'PUT', { data: copy, expectedRevision }));
}
function remove(id: string, expectedRevision: string | null = null) {
  return queue(() => request<{ removed: true }>('designs/' + encodeURIComponent(id), 'DELETE', { expectedRevision }));
}
function favourite(id: string, on: boolean) {
  return queue(() => request<{ favourite: boolean }>('design-favourite', 'POST', { id, on }));
}
function trash() {
  return request<TrashedDesign[]>('design-trash');
}
function restore(id: string, deletedAt: string) {
  return queue(() => request<SavedDesign>('design-restore', 'POST', { id, deletedAt }));
}
function purge(id: string | null, deletedAt: string | null) {
  return queue(() => request<{ removed: number }>('design-purge', 'POST', { id, deletedAt }));
}
// One object, not named exports: mode, disk, current … are read live through getters.
const LocalWorkspace = {
  init,
  get mode() {
    return mode;
  },
  get disk() {
    return mode !== 'browser';
  },
  get error() {
    return startupError;
  },
  get startupFailed() {
    return startupFailed;
  },
  get directory() {
    return session?.dataDirectory || '';
  },
  get current(): RawData {
    return current?.data || null;
  },
  get currentSource(): LibrarySource {
    return structuredClone(current?.librarySource || null);
  },
  get packs(): RawData {
    return packs?.data || null;
  },
  get unsaved() {
    return pending > 0 || saveErrors.size > 0 || [...deferredSaves].some(save => save.pending());
  },
  deferred,
  putCurrent: (data: RawData, source: LibrarySource) => put('current', data, source),
  putPacks: (data: RawData) => put('packs', data),
  // The track tabs: on disk with the workspace, or in this browser when there is no disk.
  async tabs(): Promise<unknown> {
    if (mode === 'disk') return request('tabs');
    try {
      return JSON.parse(localStorage.getItem('slotforge.track-tabs.v1') as string);
    } catch {
      return null;
    }
  },
  putTabs(value: unknown): Promise<unknown> {
    if (mode === 'disk') return queue(() => request('tabs', 'PUT', value));
    localStorage.setItem('slotforge.track-tabs.v1', JSON.stringify(value));
    return Promise.resolve(value);
  },
  list,
  summaries,
  page,
  preview,
  get,
  putDesign,
  remove,
  favourite,
  trash,
  restore,
  purge,
  flush,
  quit: async () => {
    await flush();
    if (saveErrors.size)
      throw Error(
        'Some changes could not be saved. Download a workspace backup before reloading; the local app has been kept running.'
      );
    return request<{ stopped: true }>('quit', 'POST', {});
  },
  previousBundle: () => request<WorkspaceTransfer>('previous-workspace'),
  exportBundle: async () => {
    await flush();
    return request<WorkspaceTransfer>('export-workspace');
  },
  /** `value`: a workspace-transfer file as read from disk (raw); the server checks it. */
  importBundle: async (value: unknown) => {
    await flush();
    return request<ImportResult>('import-workspace', 'POST', value);
  },
};
export default LocalWorkspace;
