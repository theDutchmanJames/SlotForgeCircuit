const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict');

test('Linux can match the running window to its launcher, and so show the app icon in the dock', () => {
  const p = require('../package.json');
  // Electron names its windows after desktopName; the launcher is a file named after the program.
  // electron-builder writes desktopName into the launcher as StartupWMClass.
  assert.equal(p.desktopName, p.build.executableName + '.desktop');
  assert.equal(p.build.linux.syncDesktopName, true);
});
