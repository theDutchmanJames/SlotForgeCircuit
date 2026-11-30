import type { SqliteStoreModule } from './sqlite-store.cts';
import type { WorkerRequest, WorkerReply } from './disk-store.cts';
import type { StorageError } from './legacy-disk-store.cts';
const { parentPort, workerData }: typeof import('node:worker_threads') = require('node:worker_threads'),
  store: SqliteStoreModule = require('./sqlite-store.cts');
let queue = Promise.resolve(),
  waiting = 0;
parentPort!.on('message', (message: WorkerRequest) => {
  waiting++;
  queue = queue.then(async () => {
    let reply: WorkerReply;
    try {
      reply = { id: message.id, value: await store.run(workerData.directory, message.method, message.args) };
    } catch (e) {
      const storageFailure =
        (e as StorageError).code || /database|Original retained/i.test((e as StorageError).message);
      reply = {
        id: message.id,
        error: {
          message:
            storageFailure && !(e as StorageError).status
              ? 'Cannot access the SQLite workspace. Original retained. ' + (e as StorageError).message
              : (e as StorageError).message,
          status: (e as StorageError).status || (storageFailure ? 500 : 400),
        },
      };
    }
    // Requests queued behind this one reuse the open database; with none waiting it is closed
    // before the answer goes out, so the caller never finds the file still held open.
    if (--waiting === 0) store.release(workerData.directory);
    parentPort!.postMessage(reply);
  });
});
