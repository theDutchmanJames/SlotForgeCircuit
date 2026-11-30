'use strict';
// Test helper: an app module bundled into a plain script, for tests that run a whole module in a
// node:vm sandbox with stand-in browser globals (fetch, document, window …). Each run gets a fresh
// copy of the module and its imports, as a page load would.
//   vm.runInNewContext(script('local-workspace.js', 'LocalWorkspace'), context)
//   context.LocalWorkspace  -> the module's default export, or its named exports when it has none
// `globals` swaps imported modules for objects the sandbox provides, so a test can stand in for them:
//   script('local-workspace.js', 'LocalWorkspace', { './storage-upgrade.js': 'StorageUpgrade' })
//   imports storage-upgrade.js as the sandbox's own StorageUpgrade (an empty object when it has none).
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const cache = new Map();
function script(file, globalName, globals = {}) {
  const key = JSON.stringify([file, globalName, globals]);
  if (!cache.has(key)) {
    // Plugins need esbuild's asynchronous API; a short child process keeps this function synchronous.
    const text = execFileSync(process.execPath, [path.join(__dirname, 'test-bundle-build.cjs')], {
      input: JSON.stringify({ entry: path.join(__dirname, file), globals }),
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
    cache.set(
      key,
      text + `\nglobalThis[${JSON.stringify(globalName)}] = 'default' in __module ? __module.default : __module;\n`
    );
  }
  return cache.get(key);
}
module.exports = { script };
