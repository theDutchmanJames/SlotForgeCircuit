// One header template for the editor and every generated catalogue page.
const fs = require('node:fs'),
  path = require('node:path');
function themeTools(appPath: string, active?: string) {
  return `<div class="sf-header-tools"><a class="sf-settings-link sf-nav-link" data-section="settings" href="${appPath}#settings" aria-label="Settings"${active === 'settings' ? ' aria-current="page"' : ''}><span aria-hidden="true">⚙</span><span class="settings-label">Settings</span></a><div class="theme-switch" role="group" aria-label="Quick colour themes"><button type="button" data-theme-choice="light" aria-pressed="false"><span aria-hidden="true">☀</span> Light</button><button type="button" data-theme-choice="dark" aria-pressed="true"><span aria-hidden="true">☾</span> Dark</button></div><span class="sf-version">v${(require('../../app/integration.ts') as typeof import('../../app/integration.ts')).VERSION}</span></div>`;
}
function header(appPath: string, _packsPath: string, active = 'packs') {
  const links = [
    ['builder', 'Track Builder', appPath + '#builder'],
    ['routed', 'Routed Wood', appPath + '#routed'],
    ['freeform', 'FreeForm Drawing', appPath + '#freeform'],
    ['library', 'Track Library', appPath + '#library'],
    ['packs', 'Track Packs', appPath + '#packs'],
    ['export', 'Import &amp; Export', appPath + '#export'],
  ];
  const assets = appPath.replace(/[^/]+$/, '../designs/brand/');
  return `<header class="sf-header"><a class="sf-brand" href="${appPath}#builder" aria-label="SlotForge Circuit"><img class="sf-app-icon" src="${appPath.replace(/[^/]+$/, 'icon.svg')}" width="42" height="42" alt="" aria-hidden="true"><span class="sf-brand-copy"><span class="sf-wordmark"><img class="sf-logo-light" src="${assets}circuit-light.svg" width="511" height="90" alt=""><img class="sf-logo-dark" src="${assets}circuit-dark.svg" width="511" height="90" alt=""></span><small>DESIGN IT. BUILD IT. RACE IT.</small></span></a><nav aria-label="Main navigation">${links.map(([id, label, url]) => `<a class="sf-nav-link" data-section="${id}" href="${url}"${id === active ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>${themeTools(appPath, active)}</header>`;
}
function install(directory: string) {
  const file = path.join(directory, 'index.html'),
    app = path.relative(directory, path.resolve(__dirname, '../../app')).replaceAll('\\', '/'),
    packs = path.relative(directory, path.resolve(__dirname, '..')).replaceAll('\\', '/');
  let html = fs
    .readFileSync(file, 'utf8')
    .replace(
      /<header\b[^>]*>[\s\S]*?<\/header>/,
      header(app + '/index.html', (packs ? packs + '/' : '') + 'index.html')
    );
  if (!html.includes('rel="icon"'))
    html = html.replace('</head>', `<link rel="icon" type="image/svg+xml" href="${app}/icon.svg"></head>`);
  if (!html.includes('navigation.css'))
    html = html.replace('<main>', `<link rel="stylesheet" href="${app}/navigation.css"><main>`);
  html = themeAssets(html, app);
  fs.writeFileSync(file, html);
}
function themeAssets(html: string, app: string) {
  if (!html.includes('data-theme-choice'))
    html = html.replace(/<span class="sf-version">[^<]*<\/span>/, themeTools(app + '/index.html'));
  // The theme is one script built from app/theme.ts (with theme-model.ts): app/theme.bundle.js. Pages written
  // before that loaded theme-model.js and theme.js, which no longer exist; they are moved to the bundle.
  html = html.replace(/<script src="[^"]*\/theme-model\.js"><\/script>/, '');
  html = html.replace(/<script src="[^"]*\/theme\.js"><\/script>/, `<script src="${app}/theme.bundle.js"></script>`);
  if (!html.includes('/theme.bundle.js'))
    html = html.replace(/(<meta charset="utf-8">)/, `$1<script src="${app}/theme.bundle.js"></script>`);
  if (!html.includes('/theme.css')) {
    const css = `<link rel="stylesheet" href="${app}/theme.css">`;
    html = html.includes('</head>')
      ? html.replace('</head>', css + '</head>')
      : html.replace('<header', css + '<header');
  }
  return html;
}
module.exports = install;
module.exports.header = header;
module.exports.themeAssets = themeAssets;
