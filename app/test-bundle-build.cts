'use strict';
// Child process for test-bundle.cts: bundles one module (stdin: { entry, globals }) and writes the
// script to stdout. Plugins need esbuild's asynchronous API, which a synchronous helper cannot await.
import type { Plugin } from 'esbuild';
const esbuild: typeof import('esbuild') = require('esbuild');

let input = '';
process.stdin.on('data', data => (input += data));
process.stdin.on('end', async () => {
  const { entry, globals } = JSON.parse(input);
  const sandboxGlobals: Plugin = {
    name: 'sandbox-globals',
    setup(build) {
      build.onResolve({ filter: /.*/ }, args =>
        args.path in globals ? { path: args.path, namespace: 'sandbox' } : undefined
      );
      build.onLoad({ filter: /.*/, namespace: 'sandbox' }, args => ({
        contents: `module.exports = globalThis[${JSON.stringify(globals[args.path])}] || {};`,
        loader: 'js',
      }));
    },
  };
  const out = await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: '__module',
    platform: 'browser',
    define: { 'import.meta.main': 'false' },
    external: ['node:*'],
    logLevel: 'silent',
    plugins: [sandboxGlobals],
  });
  process.stdout.write(out.outputFiles[0].text);
});
