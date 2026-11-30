'use strict';
// Bundles the app's ES modules into the two scripts index.html loads:
//   app/theme.bundle.js   the theme, applied in <head> before the page is drawn (entry: app/theme.js)
//   app/circuit.bundle.js everything else (entry: app/main.js, which imports the modules in order)
// The bundles are plain scripts, so Circuit also opens straight from disk (file://), where browsers
// refuse ES modules. They are generated and not kept in git.
//   node desktop/build-app.cjs           build once
//   node desktop/build-app.cjs --watch   rebuild on every change
const path = require('node:path');
const esbuild = require('esbuild');

const app = path.resolve(__dirname, '..', 'app');
const options = {
  entryPoints: [
    { in: path.join(app, 'theme.js'), out: 'theme.bundle' },
    { in: path.join(app, 'main.js'), out: 'circuit.bundle' },
  ],
  outdir: app,
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['chrome120', 'firefox120', 'safari16'],
  // geometry.cjs has a command-line part that needs Node; it never runs in the page.
  external: ['node:*'],
  sourcemap: 'linked',
  legalComments: 'none',
  logLevel: 'warning',
};

async function main() {
  if (process.argv.includes('--watch')) {
    const context = await esbuild.context(options);
    await context.watch();
    console.log('Watching app/ — the bundles rebuild on every change.');
    return;
  }
  const result = await esbuild.build({ ...options, metafile: true });
  const outputs = Object.entries(result.metafile.outputs).filter(([file]) => file.endsWith('.js'));
  for (const [file, info] of outputs)
    console.log(`${path.relative(path.dirname(app), file)}  ${(info.bytes / 1024).toFixed(0)} KB`);
}
main().catch(error => {
  console.error(error.message);
  process.exit(1);
});
