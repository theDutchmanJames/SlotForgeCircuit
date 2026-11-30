// Only legacy JSON workspaces wait for the browser's visible upgrade screen.
// The existing verified migration remains the single writer of saved data.
import type { WorkspaceStore } from './disk-store.cts';
import type { MigrationResult } from './sqlite-store.cts';
const fs: typeof import('node:fs') = require('node:fs'),
  path: typeof import('node:path') = require('node:path');
export type StartupPhase = 'waiting' | 'running' | 'ready' | 'error';
export type StorageStartup = ReturnType<typeof createStorageStartup>;
/** What `require('./storage-startup.cts')` returns. */
export type StorageStartupModule = { createStorageStartup: typeof createStorageStartup };
function createStorageStartup(store: WorkspaceStore) {
  const exists = (name: string) => fs.existsSync(path.join(store.directory, name));
  if (exists('workspace.sqlite') || exists('sqlite-storage.json') || !exists('workspace.json')) return null;
  let phase: StartupPhase = 'waiting',
    error: string | null = null,
    result: MigrationResult | null = null,
    task: Promise<void> | null = null,
    acknowledged = false;
  const status = () => ({ phase, error, result });
  return {
    status,
    get acknowledged() {
      return acknowledged;
    },
    acknowledge() {
      if (phase !== 'ready') throw Error('The upgrade has not finished.');
      acknowledged = true;
      return status();
    },
    start() {
      if (!task) {
        phase = 'running';
        task = store.init().then(
          () => {
            result = store.migrationResult;
            phase = 'ready';
          },
          e => {
            error = e.message;
            phase = 'error';
          }
        );
      }
      return status();
    },
    async close() {
      if (task) await task;
      await store.close();
    },
  };
}
module.exports = { createStorageStartup };
