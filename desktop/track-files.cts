'use strict';
// Track files on the desktop: open from the OS (double-click, Open with, Dock),
// native Open/Save dialogs, and a recent-files list.
//
// Track files are JSON. ".slotforge" is the desktop file type that Windows,
// macOS and Linux can associate with Circuit (they match only the last
// extension, so ".slotforge.json" counts as plain JSON there). Both open fine.
import type { App, BrowserWindow, Dialog, IpcMain, Session } from 'electron';
const fs: typeof import('node:fs') = require('node:fs');
const path: typeof import('node:path') = require('node:path');

const TRACK = /\.slotforge(\.json)?$|\.json$/i;
const MAX_BYTES = 5 * 1024 * 1024; // Same limit as the app's own import.
const MAX_RECENT = 8;

function createTrackFiles({ app, dialog, ipcMain, getWindow, log, automated = false }: TrackFilesOptions) {
  const store = path.join(app.getPath('userData'), 'recent-files.json');
  let state: { recent: string[]; lastFolder: string | null } = { recent: [], lastFolder: null };
  try {
    const saved = JSON.parse(fs.readFileSync(store, 'utf8'));
    if (Array.isArray(saved.recent))
      state.recent = saved.recent.filter((p: unknown): p is string => typeof p === 'string');
    if (typeof saved.lastFolder === 'string') state.lastFolder = saved.lastFolder;
  } catch {}
  const persist = () => {
    try {
      fs.mkdirSync(path.dirname(store), { recursive: true });
      fs.writeFileSync(store, JSON.stringify(state, null, 2));
    } catch (e) {
      log('Could not save recent files: ' + (e as Error).message);
    }
  };
  // Where Open and Save windows start: the folder used last, or Documents when it is gone. A missing folder
  // stays remembered, so a USB drive or network folder works again once it is back.
  function startFolder() {
    const last = state.lastFolder;
    try {
      if (last && path.isAbsolute(last) && fs.statSync(last).isDirectory()) return last;
    } catch {}
    return app.getPath('documents');
  }
  function remember(file: string) {
    const full = path.resolve(file);
    // Windows and macOS ignore case in file names; Linux does not.
    const same =
      process.platform === 'linux' ? (p: string) => p === full : (p: string) => p.toLowerCase() === full.toLowerCase();
    state.recent = [full, ...state.recent.filter(p => !same(p))].slice(0, MAX_RECENT);
    state.lastFolder = path.dirname(full);
    persist();
    try {
      if (/\.slotforge$/i.test(full)) app.addRecentDocument(full); // Jump list / Dock menu
    } catch {}
  }
  function read(file: string) {
    const full = path.resolve(file),
      size = fs.statSync(full).size;
    if (size > MAX_BYTES) throw Error('Choose a track file smaller than 5 MB.');
    return { name: path.basename(full), path: full, text: fs.readFileSync(full, 'utf8') };
  }

  // Files can arrive before the page is ready; hand them over once it asks.
  let ready = false;
  const queue: SF.DesktopFile[] = [];
  function deliver(file: string) {
    let payload: SF.DesktopFile;
    try {
      payload = read(file);
      remember(file);
    } catch (e) {
      payload = { name: path.basename(String(file)), error: 'Could not open this file: ' + (e as Error).message };
    }
    const win = getWindow();
    if (ready && win) {
      win.webContents.send('track:open', payload);
      if (win.isMinimized()) win.restore();
      win.focus();
    } else queue.push(payload);
  }
  // Track files named on a command line (Windows/Linux double-click or "Open with").
  function fromArgs(argv: string[]) {
    return argv.filter(a => !a.startsWith('-') && TRACK.test(a) && fs.existsSync(a));
  }

  ipcMain.on('track:ready', event => {
    ready = true;
    while (queue.length) event.sender.send('track:open', queue.shift());
  });
  ipcMain.handle('track:open-dialog', async () => {
    const result = await dialog.showOpenDialog(getWindow()!, {
      title: 'Open track file',
      defaultPath: startFolder(),
      properties: ['openFile'],
      filters: [
        { name: 'SlotForge track', extensions: ['slotforge', 'json'] },
        { name: 'All files', extensions: ['*'] },
      ],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    try {
      const payload = read(result.filePaths[0]);
      remember(result.filePaths[0]);
      return payload;
    } catch (e) {
      return { error: 'Could not open this file: ' + (e as Error).message };
    }
  });
  ipcMain.handle('track:recent', () => {
    state.recent = state.recent.filter(p => fs.existsSync(p));
    return state.recent.map(p => ({ path: p, name: path.basename(p), folder: path.dirname(p) }));
  });
  ipcMain.handle('track:open-recent', (_e, file) => {
    if (!state.recent.includes(file)) return { error: 'That file is no longer in the recent list.' };
    try {
      const payload = read(file);
      remember(file);
      return payload;
    } catch (e) {
      state.recent = state.recent.filter(p => p !== file);
      persist();
      return { error: 'Could not open this file: ' + (e as Error).message };
    }
  });
  ipcMain.handle('track:clear-recent', () => {
    state.recent = [];
    persist();
    try {
      app.clearRecentDocuments();
    } catch {}
    return [];
  });

  // Saving: every download gets a native Save dialog that starts in the last folder.
  // Track files default to ".slotforge" (double-click to open) with ".slotforge.json" for SlotForge Timing.
  function handleDownloads(session: Session) {
    session.on('will-download', (_event, item) => {
      const name = item.getFilename(),
        track = /\.slotforge\.json$/i.test(name),
        ext = path.extname(name).slice(1).toLowerCase(),
        folder = startFolder();
      if (automated) {
        // Interface tests save into the run's own throwaway folder without a dialog.
        const downloads = process.env.SLOTFORGE_TEST_DOWNLOADS || app.getPath('temp');
        item.setSavePath(path.join(downloads, 'circuit-ui-' + Date.now() + '-' + name));
      } else {
        item.setSaveDialogOptions({
          title: track ? 'Save track file' : 'Save ' + ext.toUpperCase() + ' file',
          defaultPath: path.join(folder, track ? name.replace(/\.slotforge\.json$/i, '.slotforge') : name),
          filters: track
            ? [
                { name: 'SlotForge track', extensions: ['slotforge'] },
                { name: 'Track JSON for SlotForge Timing', extensions: ['json'] },
              ]
            : [
                { name: ext.toUpperCase() + ' file', extensions: [ext] },
                { name: 'All files', extensions: ['*'] },
              ],
        });
      }
      item.once('done', (_e, done) => {
        if (done !== 'completed') return;
        const saved = item.getSavePath();
        if (!saved) return;
        if (track || /\.slotforge$/i.test(saved)) remember(saved);
        else {
          state.lastFolder = path.dirname(saved);
          persist();
        }
      });
    });
  }

  return { deliver, fromArgs, handleDownloads, remember };
}

module.exports = { createTrackFiles, TRACK };
export interface TrackFilesOptions {
  app: App;
  dialog: Dialog;
  ipcMain: IpcMain;
  getWindow: () => BrowserWindow | null;
  log: (message: string) => void;
  /** Automated runs save downloads without a dialog. */
  automated?: boolean;
}
export type TrackFiles = ReturnType<typeof createTrackFiles>;
/** What `require('./track-files.cts')` returns. */
export type TrackFilesModule = { createTrackFiles: typeof createTrackFiles; TRACK: RegExp };
