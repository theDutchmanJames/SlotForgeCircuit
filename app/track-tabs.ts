// Track tabs: several tracks open in the Track Builder at once, one tab each, like a project.
// The track in front is the builder's own (saved as the current track, as always); the others are
// kept here with their own undo steps and view, and saved with the workspace so they come back.

export type Layout = Record<string, unknown> & { design?: { id: string } };
export type Source = { id: string; revision: string } | null;
export type Tab = {
  id: string;
  title: string;
  /** The track as last saved from this tab. For the tab in front it can be out of date. */
  data: Layout | null;
  source: Source;
  history: string[];
  future: string[];
  view: { x: number; y: number; w: number } | null;
};
export type Saved = {
  active: string;
  tabs: { id: string; title: string; data: Layout | null; librarySource: Source }[];
};

export interface TabsHost {
  /** The track in the builder now. */
  capture(): { data: Layout; source: Source; title: string };
  /** The name of the track in the builder (cheap: render() reads it often). */
  title(): string;
  /** Shows a track in the builder (null: a new empty track), without an undo step. */
  load(data: Layout | null, source: Source): void;
  undo: { get(): { history: string[]; future: string[] }; set(h: { history: string[]; future: string[] }): void };
  view: { get(): { x: number; y: number; w: number }; set(v: { x: number; y: number; w: number } | null): void };
  /** The same track as a separate copy, with a new design id. */
  copy(data: Layout, title: string): Layout;
  save(value: Saved): Promise<unknown>;
  say(message: string, error?: boolean): void;
  /** Called after the tab in front changes. */
  changed(): void;
}

export const MAX_TABS = 20;
const uid = () => 'tab-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/** Reads the saved tabs; anything unexpected gives no tabs. */
export function read(raw: unknown): Saved | null {
  const v = raw as Saved | null;
  if (!v || typeof v !== 'object' || !Array.isArray(v.tabs) || !v.tabs.length) return null;
  const tabs = v.tabs
    .filter(t => t && typeof t.id === 'string' && /^[\w-]{1,100}$/.test(t.id))
    .slice(0, MAX_TABS)
    .map(t => ({
      id: t.id,
      title: typeof t.title === 'string' && t.title.trim() ? t.title.slice(0, 100) : 'Untitled circuit',
      data: t.data && typeof t.data === 'object' ? t.data : null,
      librarySource: t.librarySource && typeof t.librarySource === 'object' ? t.librarySource : null,
    }));
  if (!tabs.length) return null;
  return { active: tabs.some(t => t.id === v.active) ? v.active : tabs[0].id, tabs };
}

export function start(host: TabsHost, strip: HTMLElement, saved: unknown) {
  const s = read(saved);
  let tabs: Tab[] = s
    ? s.tabs.map(t => ({ ...t, source: t.librarySource, history: [], future: [], view: null }))
    : [{ id: uid(), title: host.title(), data: null, source: null, history: [], future: [], view: null }];
  let active = s ? s.active : tabs[0].id;
  // The builder opened the current track; it belongs to the tab that was in front.
  const front = tabs.find(t => t.id === active)!;
  front.title = host.title();

  const current = () => tabs.find(t => t.id === active)!;
  let saving: Promise<unknown> = Promise.resolve();
  function persist() {
    // The tab in front is saved as the builder's current track; its copy here is a fallback.
    const here = host.capture(),
      value: Saved = {
        active,
        tabs: tabs.map(t =>
          t.id === active
            ? { id: t.id, title: here.title, data: here.data, librarySource: here.source }
            : { id: t.id, title: t.title, data: t.data, librarySource: t.source }
        ),
      };
    saving = saving
      .catch(() => {})
      .then(() => host.save(value))
      .catch(e => host.say('Track tabs were not saved: ' + (e as Error).message, true));
    return saving;
  }
  /** Keeps the builder's track in its tab before another comes to the front. */
  function stash() {
    const t = current(),
      here = host.capture(),
      undo = host.undo.get();
    Object.assign(t, {
      data: here.data,
      source: here.source,
      title: here.title,
      history: undo.history,
      future: undo.future,
      view: host.view.get(),
    });
  }
  function show(t: Tab) {
    host.load(t.data, t.source);
    host.undo.set({ history: t.history, future: t.future });
    host.view.set(t.view);
    active = t.id;
    render();
    host.changed();
  }
  function switchTo(id: string) {
    if (id === active) return;
    const t = tabs.find(x => x.id === id);
    if (!t) return;
    stash();
    show(t);
    persist();
  }
  function add(duplicate = false) {
    if (tabs.length >= MAX_TABS) return host.say(`Up to ${MAX_TABS} track tabs can be open.`, true);
    stash();
    const from = current(),
      title = duplicate ? (from.title + ' copy').slice(0, 100) : 'Untitled circuit',
      t: Tab = {
        id: uid(),
        title,
        data: duplicate && from.data ? host.copy(from.data, title) : null,
        source: null,
        history: [],
        future: [],
        view: duplicate ? from.view : null,
      };
    tabs.splice(tabs.indexOf(from) + 1, 0, t);
    show(t);
    persist();
    host.say(duplicate ? `${from.title} copied into a new tab.` : 'New track tab.');
  }
  /** Opens a track (a file, or one from the Track Library) in a new tab in front. */
  function open(data: Layout, source: Source, title: string) {
    if (tabs.length >= MAX_TABS) {
      host.say(`Up to ${MAX_TABS} track tabs can be open. Close one first.`, true);
      return false;
    }
    stash();
    const t: Tab = { id: uid(), title, data, source, history: [], future: [], view: null };
    tabs.splice(tabs.indexOf(current()) + 1, 0, t);
    show(t);
    persist();
    return true;
  }
  function close(id: string) {
    if (tabs.length === 1) return host.say('This is the only track tab.');
    const at = tabs.findIndex(t => t.id === id);
    if (at < 0) return;
    const t = tabs[at];
    if (id === active) {
      const next = tabs[at + 1] || tabs[at - 1];
      tabs.splice(at, 1);
      show(next);
    } else tabs.splice(at, 1);
    render();
    persist();
    host.say(`Closed ${t.title}. Saved tracks stay in the Track Library.`);
  }
  function step(by: number) {
    const at = tabs.findIndex(t => t.id === active);
    switchTo(tabs[(at + by + tabs.length) % tabs.length].id);
  }
  function move(id: string, by: number) {
    const at = tabs.findIndex(t => t.id === id),
      to = at + by;
    if (at < 0 || to < 0 || to >= tabs.length) return;
    [tabs[at], tabs[to]] = [tabs[to], tabs[at]];
    render();
    persist();
  }

  function render() {
    const here = host.title();
    strip.replaceChildren();
    for (const t of tabs) {
      const on = t.id === active,
        tab = document.createElement('div'),
        open = document.createElement('button'),
        x = document.createElement('button');
      tab.className = 'track-tab' + (on ? ' active' : '');
      open.type = x.type = 'button';
      open.className = 'track-tab-open';
      open.setAttribute('role', 'tab');
      open.setAttribute('aria-selected', String(on));
      open.tabIndex = on ? 0 : -1;
      open.dataset.tab = t.id;
      open.textContent = on ? here : t.title;
      open.title = (on ? here : t.title) + (on ? '' : ' · click to switch');
      open.onclick = () => switchTo(t.id);
      open.onauxclick = e => {
        if (e.button === 1) close(t.id);
      };
      x.className = 'track-tab-close';
      x.textContent = '×';
      x.title = 'Close this tab';
      x.setAttribute('aria-label', 'Close ' + (on ? here : t.title));
      x.hidden = tabs.length === 1;
      x.onclick = () => close(t.id);
      tab.append(open, x);
      strip.append(tab);
    }
    const plus = document.createElement('button'),
      copy = document.createElement('button');
    plus.type = copy.type = 'button';
    plus.className = 'track-tab-add';
    plus.textContent = '＋';
    plus.title = 'New track tab';
    plus.setAttribute('aria-label', 'New track tab');
    plus.onclick = () => add(false);
    copy.className = 'track-tab-add';
    copy.textContent = '⧉';
    copy.title = 'Copy this track into a new tab';
    copy.setAttribute('aria-label', 'Copy this track into a new tab');
    copy.onclick = () => add(true);
    strip.append(plus, copy);
  }
  strip.addEventListener('keydown', e => {
    const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
    if (!tab) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      if (e.altKey) move(tab.dataset.tab!, e.key === 'ArrowRight' ? 1 : -1);
      else step(e.key === 'ArrowRight' ? 1 : -1);
      strip.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    } else if (e.key === 'Delete') close(tab.dataset.tab!);
  });
  render();
  return {
    add: () => add(false),
    open,
    duplicate: () => add(true),
    step,
    closeActive: () => close(active),
    /** Redraws the tab names (the track in front was renamed). */
    render,
    /** Saves the tab list now (the track in front changed a lot, such as a new track opened). */
    persist,
    get count() {
      return tabs.length;
    },
  };
}
