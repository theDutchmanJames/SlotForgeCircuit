// Help & Guides, as in SlotForge Anvil and Frame: a start page, guides grouped by page, search, and the Help
// drawer at the right with the guide for the page or panel in use. "? Help F1" beside a page's title (or F1)
// opens the drawer, which follows you while it is open. The guides themselves are in app/guides/.
import START from './guides/start.ts';
import type { Guide } from './guides/start.ts';
import BUILDER from './guides/builder.ts';
import WOOD from './guides/wood.ts';
import PACKS from './guides/packs.ts';
import FILES from './guides/files.ts';

/** A group of guides: its title, the line on its tile on the start page, and its guides. */
export interface GuideGroup {
  id: string;
  title: string;
  words: string;
  topics: Guide[];
}
export type GuideTopic = Guide & { group: GuideGroup };
/** What the app tells Help. */
export interface GuideOptions {
  /** The guide for the page or panel in use. */
  here(): string;
  /** Goes to the page or panel a guide is about (its `tool`). */
  openTool(tool: string): void;
  /** For each first step, whether it is done. */
  done(): boolean[];
  shortcuts(): void;
  welcome(): void;
}

export const GROUPS: GuideGroup[] = [
  { id: 'start', title: 'Getting started', words: 'Your first track, finding your way and saving', topics: START },
  { id: 'builder', title: 'Track Builder', words: 'Placing, joining, measuring and checking', topics: BUILDER },
  { id: 'wood', title: 'Routed and FreeForm', words: 'Wooden tracks, tables and drawing a slot', topics: WOOD },
  { id: 'packs', title: 'Track Packs', words: 'Brands, your own pieces and what you own', topics: PACKS },
  { id: 'files', title: 'Files and settings', words: 'Library, export, backups and preferences', topics: FILES },
];
export const TOPICS: GuideTopic[] = GROUPS.flatMap(g => g.topics.map(t => ({ ...t, group: g })));
const byId = new Map(TOPICS.map(t => [t.id, t]));

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: string) => s.replace(/[&<>"']/g, c => ESCAPES[c]);
const plain = (s: string) =>
  s
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
const normal = (s: string) =>
  plain(s)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
const INDEX = TOPICS.map(t => ({
  t,
  title: normal(t.title),
  key: normal([t.title, t.note, t.words, t.body, t.group.title].join(' ')),
}));

/** The guides that hold every word, best title match first. */
export function search(query: string): GuideTopic[] {
  const q = normal(query),
    terms = q.split(' ').filter(Boolean);
  if (!terms.length) return [];
  const score = (title: string) =>
    title === q ? 3 : title.includes(q) ? 2 : terms.some(w => title.includes(w)) ? 1 : 0;
  return INDEX.filter(x => terms.every(w => x.key.includes(w)))
    .sort((a, b) => score(b.title) - score(a.title) || a.t.title.localeCompare(b.t.title))
    .map(x => x.t);
}
// The query is reduced to letters and digits first, so it is safe inside the pattern.
function marked(text: string, query: string) {
  const terms = normal(query)
    .split(' ')
    .filter(w => w.length > 1);
  if (!terms.length) return esc(text);
  return text
    .split(new RegExp(`(${terms.join('|')})`, 'gi'))
    .map((part, i) => (i % 2 ? `<mark>${esc(part)}</mark>` : esc(part)))
    .join('');
}
function snippet(t: GuideTopic, query: string) {
  const text = plain(t.note + ' ' + t.body),
    low = text.toLowerCase(),
    at = normal(query)
      .split(' ')
      .map(w => low.indexOf(w))
      .find(n => n >= 0),
    from = Math.max(0, (at ?? 0) - 50);
  return (from ? '…' : '') + text.slice(from, from + 150) + (from + 150 < text.length ? '…' : '');
}

/** The start page's steps: title, line, and the guide each one opens. */
export const FIRST_STEPS: [title: string, line: string, id: string][] = [
  ['Place some pieces', 'Choose your track pack on the left, then click pieces to add them.', 'piece-list'],
  ['Close the loop', 'Join the last two ends to get lap lengths and Live preview.', 'close-loop'],
  ['Mark the power base', 'Right-click a piece and choose Power base here.', 'power'],
  ['Count what you own', 'Set You own in Track Packs to get a shopping list.', 'you-own'],
  ['Save it', 'Save to Library keeps the track to come back to.', 'saving'],
];

export function createGuides(opts: GuideOptions) {
  const state = { topic: 'home', query: '', open: new Set<string>(), recent: [] as string[], here: '' };
  const side = { topic: '', query: '' };
  let box: HTMLDialogElement | null = null,
    drawer: HTMLElement | null = null;
  const remember = (id: string) => {
    if (byId.has(id)) state.recent = [id, ...state.recent.filter(x => x !== id)];
  };
  const chips = (ids: string[]) => {
    const chip = (id: string) =>
      `<button class="hg-chip" type="button" data-guide-topic="${id}">${esc(byId.get(id)!.title)} →</button>`;
    return `<div class="hg-chips">${ids.map(chip).join('')}</div>`;
  };

  function rail() {
    const current = state.query.trim() ? '' : state.topic,
      on = (id: string) => (id === current ? ' aria-current="page"' : '');
    const topic = (t: Guide) =>
      `<button type="button" class="hg-topic" data-guide-topic="${t.id}"${on(t.id)}>${esc(t.title)}${
        t.id === state.here ? '<span class="hg-herek">this page</span>' : ''
      }</button>`;
    const group = (g: GuideGroup) => {
      const open = g.topics.some(t => t.id === current) || state.open.has(g.id);
      return `<details class="hg-group" data-guide-group="${g.id}"${open ? ' open' : ''}>
        <summary>${esc(g.title)}<em>${g.topics.length}</em></summary>${g.topics.map(topic).join('')}</details>`;
    };
    return `<button type="button" class="hg-topic hg-start" data-guide-topic="home"${on('home')}>Help home</button>
      ${GROUPS.map(group).join('')}
      <div class="hg-rail-foot">
        <button type="button" class="hg-topic" data-guide-do="shortcuts">Keyboard shortcuts<kbd>?</kbd></button>
        <button type="button" class="hg-topic" data-guide-do="welcome">Welcome screen</button>
      </div>`;
  }
  function home() {
    const flags = opts.done(),
      n = FIRST_STEPS.length,
      done = flags.filter(Boolean).length,
      next = flags.indexOf(false),
      recent = state.recent.slice(0, 6);
    const steps = FIRST_STEPS.map(([title, line, id], i) => {
      const mark = flags[i] ? '✓ Done' : i === next ? 'Next' : 'Step ' + (i + 1);
      return `<li class="${flags[i] ? 'done' : i === next ? 'next' : ''}"><button type="button" data-guide-topic="${id}">
        <i>${mark}</i><b>${esc(title)}</b><small>${esc(line)}</small></button></li>`;
    });
    const tiles = GROUPS.map(
      g => `<button type="button" class="hg-tile" data-guide-topic="${g.topics[0].id}">
        <b>${esc(g.title)}</b><em>${g.topics.length}</em><small>${esc(g.words)}</small></button>`
    );
    return `<div class="hg-home">
      <section class="hg-startcard">
        <span class="hg-k">Start here · ${done} of ${n} done</span>
        <h3 tabindex="-1">Your first track, step by step</h3>
        <div class="hg-progress" role="progressbar" aria-label="Your first track" aria-valuemin="0"
          aria-valuemax="${n}" aria-valuenow="${done}"><span style="width:${(done / n) * 100}%"></span></div>
        <ol class="hg-steps">${steps.join('')}</ol>
        <button type="button" class="btn quiet sm" data-guide-topic="first-track">Read the whole guide →</button>
      </section>
      ${recent.length ? `<div><span class="hg-k">You read lately</span>${chips(recent)}</div>` : ''}
      <div><span class="hg-k">Browse · ${TOPICS.length} guides</span><div class="hg-tiles">${tiles.join('')}</div></div>
    </div>`;
  }
  // A guide, in the Help window (full) or in the drawer.
  function article(t: GuideTopic, full: boolean) {
    const i = TOPICS.indexOf(t);
    const step = (x: GuideTopic | undefined, way: 'prev' | 'next') =>
      x
        ? `<button type="button" class="hg-step ${way}" data-guide-topic="${x.id}">
            <small>${way === 'prev' ? '← Before' : 'Next →'}</small>${esc(x.title)}</button>`
        : '<span></span>';
    return `<article class="hg-article">
      <div class="hg-crumb">Help / ${esc(t.group.title)}</div>
      <h3 tabindex="-1">${esc(t.title)}</h3>
      ${t.id === state.here ? '<span class="hg-here">About this page</span>' : ''}
      <div class="hg-plain"><b>In plain words</b><p>${esc(t.note)}</p></div>
      <div class="hg-body">${t.body}</div>
      ${
        full && t.tool
          ? `<div class="hg-actions"><button class="btn sm" type="button" data-guide-tool="${t.tool}">Show me ↗</button></div>`
          : ''
      }
      ${t.related.length ? `<span class="hg-k">Related guides</span>${chips(t.related)}` : ''}
      <nav class="hg-nextprev" aria-label="More guides">
        ${step(TOPICS[i - 1], 'prev')}${step(TOPICS[i + 1], 'next')}
      </nav>
    </article>`;
  }
  function hits(query: string) {
    const list = search(query);
    const hit = (t: GuideTopic) => `<button type="button" class="hg-hit" data-guide-topic="${t.id}">
      <strong>${marked(t.title, query)}</strong><small>${esc(t.group.title)}</small>
      <span>${marked(snippet(t, query), query)}</span></button>`;
    return `<div class="hg-crumb">Help / Search</div>
      <h3 tabindex="-1">Find an answer</h3>
      <p class="hg-muted" role="status">${list.length} ${list.length === 1 ? 'guide' : 'guides'} matching “${esc(query)}”</p>
      ${list.map(hit).join('') || '<p class="hg-muted">Try other words, or browse the list.</p>'}`;
  }
  const input = (root: Element) => root.querySelector('input[type=search]') as HTMLInputElement;

  // ---------------------------------------------------------------- the Help window
  function draw(focus = false) {
    if (!box) return;
    const reader = box.querySelector('.hg-reader') as HTMLElement,
      t = byId.get(state.topic);
    box.querySelector('.hg-rail')!.innerHTML = rail();
    reader.innerHTML = state.query.trim() ? hits(state.query) : t ? article(t, true) : home();
    reader.scrollTop = 0;
    if (focus) reader.querySelector('h3')?.focus({ preventScroll: true });
  }
  function go(id: string) {
    state.query = input(box!).value = '';
    state.topic = byId.has(id) ? id : 'home';
    remember(state.topic);
    draw(true);
  }
  function build() {
    const d = document.createElement('dialog');
    d.id = 'guides-dialog';
    d.className = 'hg-dialog';
    d.setAttribute('aria-label', 'Help and Guides');
    d.innerHTML = `<section class="hg-hub">
      <header class="hg-header">
        <div class="hg-heading"><span class="hg-k">SlotForge Circuit</span><h2>Help &amp; Guides</h2>
          <p>From a box of track to a circuit you can build.</p></div>
        <label class="hg-search"><span class="hg-k">Find an answer</span>
          <input type="search" maxlength="200" placeholder="Search Help, such as bridge or shopping list"></label>
        <button type="button" class="btn quiet hg-close" aria-label="Close Help">✕</button>
      </header>
      <div class="hg-shell"><nav class="hg-rail" aria-label="Guides"></nav><div class="hg-reader"></div></div>
    </section>`;
    d.addEventListener('click', e => {
      const at = e.target as Element;
      if (at === d || at.closest('.hg-close')) return d.close();
      const b = at.closest<HTMLElement>('[data-guide-topic],[data-guide-tool],[data-guide-do]');
      if (!b) return;
      if (b.dataset.guideTopic) return go(b.dataset.guideTopic);
      d.close();
      if (b.dataset.guideTool) opts.openTool(b.dataset.guideTool);
      else if (b.dataset.guideDo === 'shortcuts') opts.shortcuts();
      else opts.welcome();
    });
    d.addEventListener(
      'toggle',
      e => {
        const g = e.target as HTMLDetailsElement;
        if (!g.dataset?.guideGroup) return;
        if (g.open) state.open.add(g.dataset.guideGroup);
        else state.open.delete(g.dataset.guideGroup);
      },
      true
    );
    input(d).addEventListener('input', () => {
      state.query = input(d).value;
      draw();
    });
    document.body.append(d);
    return d;
  }
  function open(id = 'home') {
    state.here = opts.here();
    closeDrawer();
    box ||= build();
    if (!box.open) box.showModal();
    go(id);
  }

  // ---------------------------------------------------------------- the drawer
  function drawDrawer(focus = false) {
    const body = drawer!.querySelector('.hg-dbody') as HTMLElement,
      t = byId.get(side.topic);
    body.innerHTML = side.query.trim() ? hits(side.query) : t ? article(t, false) : '';
    body.scrollTop = 0;
    if (focus) body.querySelector('h3')?.focus({ preventScroll: true });
  }
  function buildDrawer() {
    const d = document.createElement('aside');
    d.id = 'guides-drawer';
    d.className = 'hg-drawer';
    d.setAttribute('aria-label', 'Help for this page');
    d.hidden = true;
    d.innerHTML = `<header class="hg-dhead">
        <label class="hg-search"><span class="hg-k">Search Help</span>
          <input type="search" maxlength="200" placeholder="Search Help"></label>
        <button type="button" class="hg-key" title="Close (Esc)" aria-label="Close Help">Esc</button>
      </header>
      <div class="hg-dbody"></div>
      <footer class="hg-dfoot"><span><kbd>F1</kbd> help for this page</span>
        <button type="button" class="btn sm hg-dopen">Open in Help ↗</button></footer>`;
    d.addEventListener('click', e => {
      const at = e.target as Element;
      if (at.closest('.hg-key')) return closeDrawer();
      if (at.closest('.hg-dopen')) return open(side.query.trim() ? 'home' : side.topic);
      const b = at.closest<HTMLElement>('[data-guide-topic]');
      if (b) show(b.dataset.guideTopic!);
    });
    input(d).addEventListener('input', () => {
      side.query = input(d).value;
      drawDrawer();
    });
    document.body.append(d);
    return d;
  }
  function show(id: string, focus = true) {
    side.topic = id;
    side.query = input(drawer!).value = '';
    remember(id);
    drawDrawer(focus);
  }
  // The drawer sits under the app's header.
  function place() {
    const bottom = document.querySelector('.sf-header')?.getBoundingClientRect().bottom ?? 0;
    drawer!.style.setProperty('--hg-top', Math.max(0, Math.round(bottom)) + 'px');
  }
  const drawerOpen = () => !!drawer && !drawer.hidden;
  function openDrawer(id = opts.here()) {
    drawer ||= buildDrawer();
    state.here = opts.here();
    place();
    drawer.hidden = false;
    document.body.classList.add('hg-drawer-open');
    show(id);
  }
  function closeDrawer() {
    if (!drawerOpen()) return;
    const inside = drawer!.contains(document.activeElement);
    drawer!.hidden = true;
    document.body.classList.remove('hg-drawer-open');
    if (inside)
      [...document.querySelectorAll<HTMLElement>('.hg-pill')]
        .find(p => p.getClientRects().length)
        ?.focus({ preventScroll: true });
  }
  // While the drawer is open it follows the page or panel in use, unless you are searching.
  function follow() {
    if (!drawerOpen()) return;
    const id = opts.here();
    if (id === state.here) return;
    state.here = id;
    if (!side.query.trim()) show(id, false);
  }
  /** The "? Help F1" button beside a page's title. */
  function pill() {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'hg-pill';
    b.title = 'Help for this page (F1)';
    b.innerHTML = '<span class="hg-q" aria-hidden="true">?</span>Help<kbd>F1</kbd>';
    b.onclick = () => (drawerOpen() ? closeDrawer() : openDrawer());
    return b;
  }

  document.addEventListener(
    'keydown',
    e => {
      if (document.querySelector('dialog[open]')) {
        if (e.key === 'F1') e.preventDefault();
        return;
      }
      if (e.key === 'F1' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        if (drawerOpen()) closeDrawer();
        else openDrawer();
      } else if (e.key === 'Escape' && drawerOpen() && !document.querySelector('.menu-popover:not([hidden])')) {
        // The first Escape closes Help; the next one clears the selection as usual.
        e.preventDefault();
        e.stopPropagation();
        closeDrawer();
      }
    },
    true
  );
  const later = () => void setTimeout(follow);
  document.addEventListener('click', later);
  document.addEventListener('keyup', later);
  addEventListener('hashchange', later);
  addEventListener('resize', () => {
    if (drawerOpen()) place();
  });
  return { open, openDrawer, closeDrawer, pill };
}
