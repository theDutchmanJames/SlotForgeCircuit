// SQLite operations run in a worker; the local HTTP server stays responsive.
import type { Worker as StorageThread } from 'node:worker_threads';
import type {
  LegacyStoreModule,
  WorkspaceState,
  WorkspaceTransfer,
  CurrentRecord,
  PacksRecord,
  DesignRecord,
  ImportResult,
  Release,
} from './legacy-disk-store.cts';
import type { MigrationResult } from './sqlite-store.cts';
const path: typeof import('node:path') = require('node:path'),
  { Worker }: typeof import('node:worker_threads') = require('node:worker_threads'),
  L: LegacyStoreModule = require('./legacy-disk-store.cts');
const MAX = 256 * 1024 * 1024;
class DiskStore {
  declare migrationResult: MigrationResult | null;
  declare closed: boolean;
  declare sequence: number;
  declare pending: Map<number, { resolve: (value: unknown) => void; reject: (error: unknown) => void }>;
  declare worker: StorageThread | null;
  declare queue: Promise<void>;
  declare file: string;
  declare engine: string;
  declare directory: string;
  // The operations, each run in the worker by sqlite-store.cts (set up below the class).
  declare read: () => Promise<WorkspaceState>;
  declare current: () => Promise<CurrentRecord | null>;
  declare packs: () => Promise<PacksRecord | null>;
  declare list: () => Promise<DesignRecord[]>;
  declare summaries: () => Promise<DesignSummary[]>;
  declare page: (options?: { offset?: unknown; limit?: unknown; query?: unknown }) => Promise<LibraryPage>;
  declare preview: (id: string) => Promise<{ svg: string; revision: string }>;
  declare get: (id: string) => Promise<DesignRecord>;
  declare putCurrent: (
    data: unknown,
    expectedRevision: string | null,
    librarySource?: unknown
  ) => Promise<CurrentRecord>;
  declare putPacks: (data: unknown, expectedRevision: string | null) => Promise<PacksRecord>;
  declare putDesign: (data: unknown, expectedRevision: string | null) => Promise<DesignRecord>;
  declare remove: (id: string, expectedRevision: string | null) => Promise<{ removed: boolean }>;
  declare favourite: (id: string, on: boolean) => Promise<{ favourite: boolean }>;
  declare trash: () => Promise<(DesignSummary & { deletedAt: string })[]>;
  declare restore: (id: string, deletedAt: string) => Promise<DesignRecord>;
  declare purge: (id: string | null, deletedAt: string) => Promise<{ removed: number }>;
  declare exportBundle: () => Promise<WorkspaceTransfer>;
  declare previousBundle: () => Promise<WorkspaceTransfer>;
  declare importBundle: (bundle: unknown) => Promise<ImportResult>;
  declare history: () => Promise<{ seq: number; created: string }[]>;
  declare tabs: () => Promise<unknown>;
  declare putTabs: (value: unknown) => Promise<unknown>;
  constructor(directory: string) {
    this.directory = path.resolve(directory);
    this.engine = 'sqlite';
    this.file = path.join(this.directory, 'workspace.sqlite');
    this.queue = Promise.resolve();
    this.worker = null;
    this.pending = new Map();
    this.sequence = 0;
    this.closed = false;
  }
  async init() {
    this.migrationResult = (await this.call('init')) as MigrationResult | null;
    return this;
  }
  call(method: string, ...args: unknown[]): Promise<unknown> {
    if (this.closed) return Promise.reject(Error('Storage is closing. Start Circuit again before saving.'));
    if (!this.worker) {
      const worker = new Worker(path.join(__dirname, 'storage-worker.cts'), {
        workerData: { directory: this.directory },
      });
      this.worker = worker;
      const failed = (error: Error) => {
        if (this.worker !== worker) return;
        this.worker = null;
        for (const p of this.pending.values()) p.reject(error);
        this.pending.clear();
        worker.unref();
      };
      worker.on('error', failed);
      worker.on('exit', () => {
        if (this.worker === worker)
          failed(Error('Storage worker stopped. Reload before retrying; download unsaved work first.'));
      });
      worker.on('message', (message: WorkerReply) => {
        const p = this.pending.get(message.id);
        if (!p) return;
        this.pending.delete(message.id);
        if (message.error) p.reject(Object.assign(Error(message.error.message), { status: message.error.status }));
        else p.resolve(message.value);
        if (!this.pending.size) worker.unref();
      });
      worker.unref();
    }
    const id = ++this.sequence,
      worker = this.worker;
    worker.ref();
    const task = new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try {
        worker.postMessage({ id, method, args } satisfies WorkerRequest);
      } catch (e) {
        this.pending.delete(id);
        if (!this.pending.size) worker.unref();
        reject(e);
      }
    });
    this.queue = Promise.allSettled([this.queue, task]).then(() => {});
    return task;
  }
  async close() {
    this.closed = true;
    await this.queue;
    const worker = this.worker;
    this.worker = null;
    if (worker) await worker.terminate();
  }
  lock(): Promise<Release> {
    return new L.DiskStore(this.directory).lock();
  }
}
for (const method of [
  'read',
  'tabs',
  'putTabs',
  'current',
  'packs',
  'list',
  'summaries',
  'page',
  'preview',
  'get',
  'putCurrent',
  'putPacks',
  'putDesign',
  'remove',
  'favourite',
  'trash',
  'restore',
  'purge',
  'exportBundle',
  'previousBundle',
  'importBundle',
  'history',
] as const)
  DiskStore.prototype[method] = function (this: DiskStore, ...args: unknown[]): Promise<never> {
    // The worker answers with what the method declared above promises; never fits every one of them.
    return this.call(method, ...args) as Promise<never>;
  };
module.exports = { DiskStore, home: L.home, MAX };
/** A saved track's card in the Track Library. */
export type DesignSummary = ReturnType<typeof import('./design-library.ts').summarize>;
export type LibraryPage = { items: DesignSummary[]; total: number; offset: number; limit: number };
/** A request to the storage worker, and its answer. */
export type WorkerRequest = { id: number; method: string; args: unknown[] };
export type WorkerReply = { id: number; value?: unknown; error?: { message: string; status: number } };
/** The SQLite workspace, its operations run in the storage worker. */
export type WorkspaceStore = DiskStore;
/** What `require('./disk-store.cts')` returns. */
export type DiskStoreModule = { DiskStore: typeof DiskStore; home: LegacyStoreModule['home']; MAX: number };
