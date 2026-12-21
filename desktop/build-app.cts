'use strict';
// Bundles the app's ES modules into the two scripts index.html loads:
//   app/theme.bundle.js   the theme, applied in <head> before the page is drawn (entry: app/theme.ts)
//   app/circuit.bundle.js everything else (entry: app/main.ts, which imports the modules in order)
// The bundles are plain scripts, so Circuit also opens straight from disk (file://), where browsers
// refuse ES modules. It also writes desktop/preload.cjs from desktop/preload.cts: Electron runs the
// preload in a sandbox that cannot strip types. All of these are generated and not kept in git.
//   node desktop/build-app.cts           build once
//   node desktop/build-app.cts --watch   rebuild on every change
const path = require('node:path');
const esbuild = require('esbuild');

const app = path.resolve(__dirname, '..', 'app');
const preload = {
  entryPoints: [path.join(__dirname, 'preload.cts')],
  outfile: path.join(__dirname, 'preload.cjs'),
  bundle: false,
  format: 'cjs',
  platform: 'node',
  target: 'node22',
  logLevel: 'warning',
};
const options = {
  entryPoints: [
    { in: path.join(app, 'theme.ts'), out: 'theme.bundle' },
    { in: path.join(app, 'main.ts'), out: 'circuit.bundle' },
    // The geometry library (Manifold) with its WebAssembly inside, loaded after the page has started.
    { in: path.join(app, 'geometry-engine.ts'), out: 'geometry.bundle' },
  ],
  loader: { '.wasm': 'binary' },
  outdir: app,
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['chrome120', 'firefox120', 'safari16'],
  // geometry.ts has a command-line part that runs only under Node (import.meta.main), never in the page.
  define: { 'import.meta.main': 'false' },
  external: ['node:*'],
  sourcemap: 'linked',
  legalComments: 'none',
  logLevel: 'warning',
};

async function main() {
  if (process.argv.includes('--watch')) {
    const context = await esbuild.context(options);
    await context.watch();
    await (await esbuild.context(preload)).watch();
    console.log('Watching app/ — the bundles rebuild on every change.');
    return;
  }
  await esbuild.build(preload);
  const result = await esbuild.build({ ...options, metafile: true });
  const outputs = (Object.entries(result.metafile.outputs) as [string, { bytes: number }][]).filter(([file]) =>
    file.endsWith('.js')
  );
  for (const [file, info] of outputs)
    console.log(`${path.relative(path.dirname(app), file)}  ${(info.bytes / 1024).toFixed(0)} KB`);
}
main().catch(error => {
  console.error(error.message);
  process.exit(1);
});
