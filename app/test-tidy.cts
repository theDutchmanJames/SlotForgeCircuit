'use strict';
// A test's own throwaway folder goes when its process ends, also when it failed or stopped early.
//   const work = tidy(fs.mkdtempSync(...));
const fs: typeof import('node:fs') = require('node:fs');
const { spawn }: typeof import('node:child_process') = require('node:child_process');
const options = { recursive: true, force: true, maxRetries: 10, retryDelay: 100 };
module.exports = function tidy(dir: string): string {
  process.on('exit', () => {
    if (!fs.existsSync(dir)) return;
    try {
      fs.rmSync(dir, { ...options, maxRetries: 0 });
    } catch {
      // Windows keeps a database that this process still has open; a small helper removes the folder just after.
      const script = `setTimeout(() => require('node:fs').rmSync(process.argv[1], ${JSON.stringify(options)}), 300)`;
      const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' };
      spawn(process.execPath, ['-e', script, dir], { detached: true, stdio: 'ignore', windowsHide: true, env }).unref();
    }
  });
  return dir;
};
export type {}; // (TypeScript: a module of its own)
