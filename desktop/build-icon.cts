'use strict';
// Renders app/icon.svg to desktop/build/icon-1024.png for macOS, and to
// desktop/build/icons/<size>x<size>.png for Linux. Linux desktops look up app
// icons in the standard hicolor sizes (up to 512 px), so a lone 1024 px icon
// shows as a blank one there. Run: npm run icons
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const size = 1024;
const svg = fs.readFileSync(path.join(__dirname, '..', 'app', 'icon.svg'), 'utf8');
const output = path.join(__dirname, 'build', 'icon-1024.png'),
  linux = path.join(__dirname, 'build', 'icons'),
  sizes = [512, 256, 128, 96, 64, 48, 32, 24, 16];

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: size,
    height: size,
    show: false,
    transparent: true,
    frame: false,
    useContentSize: true,
    webPreferences: { offscreen: true },
  });
  const html = `<html><body style="margin:0;background:transparent"><img style="width:${size}px;height:${size}px;display:block" src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}"></body></html>`;
  await win.loadURL('data:text/html;base64,' + Buffer.from(html).toString('base64'));
  await new Promise(r => setTimeout(r, 300));
  const image = (await win.webContents.capturePage({ x: 0, y: 0, width: size, height: size })).resize({
    width: size,
    height: size,
    quality: 'best',
  });
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, image.toPNG());
  console.log(`Wrote ${output} (${image.getSize().width}x${image.getSize().height})`);
  fs.mkdirSync(linux, { recursive: true });
  for (const s of sizes)
    fs.writeFileSync(path.join(linux, `${s}x${s}.png`), image.resize({ width: s, height: s, quality: 'best' }).toPNG());
  console.log(`Wrote ${sizes.length} Linux icon sizes to ${linux}`);
  app.quit();
});
