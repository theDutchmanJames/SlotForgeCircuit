'use strict';
// Builds Circuit's layout runtime for SlotForge Timing (integration/slotforge-timing/runtime.ts) as plain
// JavaScript, since Timing loads it as page scripts and with require():
//   integration/slotforge-timing/runtime/slotforge-circuit-runtime.js   for a page: sets the globals
//   integration/slotforge-timing/runtime/slotforge-circuit-runtime.cjs  for Node: module.exports
// Generated, not kept in git; integration/slotforge-timing/package.py builds it into the hand-off.
//   node desktop/build-timing-runtime.cts
const path: typeof import('node:path') = require('node:path');
const esbuild: typeof import('esbuild') = require('esbuild');

const base = path.resolve(__dirname, '..', 'integration', 'slotforge-timing');
const common = {
  entryPoints: [path.join(base, 'runtime.ts')],
  bundle: true,
  // geometry.ts runs as a command only under Node (import.meta.main); never in the runtime.
  define: { 'import.meta.main': 'false' },
  external: ['node:*'],
  legalComments: 'none' as const,
  logLevel: 'warning' as const,
  banner: { js: '// SlotForge Circuit layout runtime for SlotForge Timing. Generated from TypeScript; do not edit.' },
};

async function main() {
  const out = path.join(base, 'runtime');
  await esbuild.build({
    ...common,
    outfile: path.join(out, 'slotforge-circuit-runtime.js'),
    format: 'iife',
    platform: 'browser',
    target: ['chrome120', 'firefox120', 'safari16'],
    globalName: '__slotforgeCircuitRuntime',
    // The same globals the copied runtime files set, so Timing's page needs no changes.
    footer: { js: 'Object.assign(globalThis, __slotforgeCircuitRuntime);' },
  });
  await esbuild.build({
    ...common,
    outfile: path.join(out, 'slotforge-circuit-runtime.cjs'),
    format: 'cjs',
    platform: 'node',
    target: 'node20',
  });
  // The update check (docs/update-check-handoff.md) as plain JavaScript for another app: the page part with
  // the same UpdateUI global as before, and the main-process part for require().
  await esbuild.build({
    ...common,
    entryPoints: [path.resolve(__dirname, '..', 'app', 'update-ui.ts')],
    outfile: path.join(out, 'update-ui.js'),
    format: 'iife',
    platform: 'browser',
    target: ['chrome120', 'firefox120', 'safari16'],
    globalName: 'UpdateUI',
    footer: undefined,
  });
  // update-check.cts uses only Node's own modules: the types are removed exactly as Node does when it runs it.
  const { stripTypeScriptTypes }: typeof import('node:module') = require('node:module');
  const fs: typeof import('node:fs') = require('node:fs');
  fs.writeFileSync(
    path.join(out, 'update-check.cjs'),
    common.banner.js + '\n' + stripTypeScriptTypes(fs.readFileSync(path.join(__dirname, 'update-check.cts'), 'utf8'))
  );
  console.log('Timing runtime: ' + path.relative(path.resolve(__dirname, '..'), out));
}
main().catch(error => {
  console.error(error.message);
  process.exit(1);
});
