// Loopback-only app server. Disk APIs are enabled only with an explicit store.
import type { IncomingMessage, ServerResponse, OutgoingHttpHeaders } from 'node:http';
import type { WorkspaceStore, DiskStoreModule } from './disk-store.cts';
import type { StorageError } from './legacy-disk-store.cts';
import type { StorageStartup, StorageStartupModule } from './storage-startup.cts';
const http: typeof import('node:http') = require('node:http'),
  fs: typeof import('node:fs') = require('node:fs'),
  path: typeof import('node:path') = require('node:path');
const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.zip': 'application/zip',
  '.txt': 'text/plain; charset=utf-8',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8', // source maps of the bundles, for developer tools
};
function createHandler(directory: string, options: HandlerOptions = {}) {
  // Native realpath matches fs.promises.realpath below, including expanded Windows 8.3 short names.
  const root = fs.realpathSync.native(directory),
    store = options.store,
    token = require('node:crypto').randomBytes(32).toString('hex');
  const instanceId = store ? require('node:crypto').createHash('sha256').update(store.directory).digest('hex') : null;
  const permitted = (file: string) => {
    const relative = path.relative(root, file);
    return (
      relative !== '..' &&
      !relative.startsWith('..' + path.sep) &&
      !path.isAbsolute(relative) &&
      !relative.split(path.sep).some(p => p.startsWith('.'))
    );
  };
  return async (req: IncomingMessage, res: ServerResponse) => {
    const end = (status: number, message = '', headers: OutgoingHttpHeaders = {}) =>
      res.writeHead(status, headers).end(req.method === 'HEAD' ? '' : message);
    try {
      const host = req.headers.host || '';
      if (
        !/^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(host) ||
        (options.port && host.split(':')[1] !== String(options.port))
      )
        return end(403, 'Local requests only');
      if (req.headers.origin && req.headers.origin !== `http://${host}`)
        return end(403, 'Cross-origin request rejected');

      const url = new URL(req.url!, `http://${host}`),
        decoded = decodeURIComponent(url.pathname);
      if (decoded.includes('\0') || decoded.includes(':')) return end(400, 'Invalid path');
      if (decoded.startsWith('/api/')) {
        const json = (status: number, value: unknown) =>
          end(status, JSON.stringify(value), {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
          });
        if (!store) return json(404, { error: 'Disk storage is not enabled.' });
        if (options.closing)
          return json(503, { error: 'Circuit is stopping. Start the local app again before saving.' });
        if (req.headers['sec-fetch-site'] === 'cross-site') return json(403, { error: 'Same-origin requests only.' });
        // Stable compatibility identifier: existing launchers use this for reuse.
        if (decoded === '/api/health' && req.method === 'GET')
          return json(200, {
            app: 'SlotForgeTrackBuilder',
            storageEngine: store.engine || 'json',
            version: require('./integration.ts').VERSION,
            instanceId,
            buildId: options.buildId || null,
          });
        if (decoded === '/api/session' && req.method === 'GET') {
          if (req.headers['x-slotforge-client'] !== '1') return json(403, { error: 'App client header required.' });
          return json(200, {
            storage: 'disk',
            storageEngine: store.engine || 'json',
            version: require('./integration.ts').VERSION,
            instanceId,
            dataDirectory: store.directory,
            token,
            ...(options.startup && !options.startup.acknowledged ? { startup: options.startup.status() } : {}),
          });
        }
        if (req.headers['x-slotforge-token'] !== token)
          return json(403, { error: 'Open the app through its local launcher.' });
        const write = !['GET', 'HEAD'].includes(req.method!);
        if (
          write &&
          (req.headers.origin !== `http://${host}` ||
            !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))
        )
          return json(403, { error: 'Same-origin JSON requests only.' });
        try {
          let body;
          if (write) {
            const chunks = [];
            let size = 0;
            for await (const chunk of req) {
              size += chunk.length;
              if (size > require('./disk-store.cts').MAX)
                throw Object.assign(Error('Import exceeds 256 MiB.'), { status: 413 });
              chunks.push(chunk);
            }
            try {
              body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            } catch {
              throw Object.assign(Error('Invalid JSON.'), { status: 400 });
            }
          }
          if (decoded === '/api/storage-startup' && options.startup) {
            if (req.method === 'GET') return json(200, options.startup.status());
            if (req.method === 'POST')
              return json(200, body?.acknowledge === true ? options.startup.acknowledge() : options.startup.start());
          }
          if (options.startup && options.startup.status().phase !== 'ready' && decoded !== '/api/quit')
            return json(503, { error: 'The saved workspace is not ready. Finish the startup upgrade before editing.' });
          if (decoded === '/api/current' && req.method === 'GET') return json(200, await store.current());
          if (decoded === '/api/current' && req.method === 'PUT')
            return json(200, await store.putCurrent(body.data, body.expectedRevision, body.librarySource));
          if (decoded === '/api/tabs' && req.method === 'GET') return json(200, await store.tabs());
          if (decoded === '/api/tabs' && req.method === 'PUT') return json(200, await store.putTabs(body));
          if (decoded === '/api/packs' && req.method === 'GET') return json(200, await store.packs());
          if (decoded === '/api/packs' && req.method === 'PUT')
            return json(200, await store.putPacks(body.data, body.expectedRevision));
          if (decoded === '/api/design-summaries' && req.method === 'GET') return json(200, await store.summaries());
          if (decoded === '/api/design-page' && req.method === 'GET')
            return json(200, await store.page(Object.fromEntries(url.searchParams)));
          if (decoded.startsWith('/api/design-preview/') && req.method === 'GET')
            return json(200, await store.preview(decoded.slice(20)));
          if (decoded === '/api/design-favourite' && req.method === 'POST')
            return json(200, await store.favourite(String(body?.id || ''), body?.on === true));
          if (decoded === '/api/design-trash' && req.method === 'GET') return json(200, await store.trash());
          if (decoded === '/api/design-restore' && req.method === 'POST')
            return json(200, await store.restore(String(body?.id || ''), String(body?.deletedAt || '')));
          if (decoded === '/api/design-purge' && req.method === 'POST')
            return json(
              200,
              await store.purge(body?.id == null ? null : String(body.id), String(body?.deletedAt || ''))
            );
          if (decoded === '/api/designs' && req.method === 'GET') return json(200, await store.list());
          if (decoded === '/api/designs' && req.method === 'PUT')
            return json(200, await store.putDesign(body.data, body.expectedRevision));
          if (decoded.startsWith('/api/designs/') && req.method === 'GET')
            return json(200, await store.get(decoded.slice(13)));
          if (decoded.startsWith('/api/designs/') && req.method === 'DELETE')
            return json(200, await store.remove(decoded.slice(13), body.expectedRevision));
          if (decoded === '/api/quit' && req.method === 'POST' && options.onQuit) {
            options.closing = true;
            const result = json(200, { stopped: true });
            setImmediate(() => options.onQuit!());
            return result;
          }
          if (decoded === '/api/export-workspace' && req.method === 'GET') return json(200, await store.exportBundle());
          if (decoded === '/api/previous-workspace' && req.method === 'GET')
            return json(200, await store.previousBundle());
          if (decoded === '/api/import-workspace' && req.method === 'POST')
            return json(200, await store.importBundle(body));
          return json(404, { error: 'Unknown app endpoint.' });
        } catch (e) {
          return json((e as StorageError).status || 400, { error: (e as StorageError).message });
        }
      }
      if (!['GET', 'HEAD'].includes(req.method!)) return end(405, 'Read-only files', { Allow: 'GET, HEAD' });
      const file = path.resolve(root, '.' + decoded);
      if (!permitted(file)) return end(403);
      const actual = decoded.endsWith('/') ? path.join(file, 'index.html') : file;
      const type = types[path.extname(actual).toLowerCase()];
      if (!type) return end(404, 'Not found');
      // Resolve links so junctions and symlinks cannot escape the workspace.
      let resolved;
      try {
        resolved = await fs.promises.realpath(actual);
      } catch {
        return end(404, 'Not found');
      }
      if (!permitted(resolved)) return end(403);
      let data;
      try {
        data = await fs.promises.readFile(resolved);
      } catch {
        return end(404, 'Not found');
      }
      res.writeHead(200, {
        'Content-Type': type,
        'Content-Length': data.length,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-origin',
      });
      res.end(req.method === 'HEAD' ? undefined : data);
      return undefined;
    } catch {
      return end(400, 'Bad request');
    }
  };
}
if (require.main === module) {
  const port = Number(process.env.SLOTFORGE_PORT || 8173);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error('SLOTFORGE_PORT must be an integer from 1 to 65535');
  (async () => {
    const { DiskStore, home }: DiskStoreModule = require('./disk-store.cts'),
      store = new DiskStore(process.env.SLOTFORGE_DATA_DIR || path.join(home(), 'data'));
    let live;
    try {
      live = await (await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(800) })).json();
    } catch {}
    if (
      live?.app === 'SlotForgeTrackBuilder' &&
      live.instanceId === require('node:crypto').createHash('sha256').update(store.directory).digest('hex')
    )
      throw Error(
        'Circuit is already running for this data folder. Stop that local app before restarting or updating; no migration was started.'
      );
    const startup = (require('./storage-startup.cts') as StorageStartupModule).createStorageStartup(store);
    if (!startup) await store.init();
    const options: HandlerOptions = { store, port, startup },
      server = http.createServer(createHandler(path.resolve(__dirname, '..'), options));
    options.onQuit = async () => {
      if (startup) await startup.close();
      else await store.close();
      server.close();
      server.closeIdleConnections();
    };
    server.on('error', e => {
      console.error(e.message);
      process.exitCode = 1;
    });
    server.listen(port, '127.0.0.1', () =>
      console.log(`SlotForge Circuit: http://127.0.0.1:${port}/app/\nUser data: ${store.directory}`)
    );
  })().catch(e => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
module.exports = { createHandler };
// Handler options. `closing` is set by the handler itself once /api/quit is accepted.
export interface HandlerOptions {
  store?: WorkspaceStore;
  port?: number | string;
  buildId?: string;
  startup?: StorageStartup | null;
  onQuit?: () => unknown;
  closing?: boolean;
}
/** What `require('./serve.cts')` returns. */
export type ServeModule = { createHandler: typeof createHandler };
