// First-run welcome and the keyboard shortcut overview (press ? anywhere).
import * as Keymap from './keymap.ts';

const SEEN = 'slotforge.welcome.v1';
const mod = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl';

// [description, ...key combinations]; a combination is a list of keys.
type ShortcutRow = [description: string, ...combos: string[][]];
const SHORTCUTS: { title: string; rows: ShortcutRow[] }[] = [
  {
    title: 'Everywhere',
    rows: [
      ['Show this list', ['?']],
      ['Help for this page', ['F1']],
      ['Close a dialog or menu', ['Esc']],
    ],
  },
  {
    title: 'Track Builder',
    rows: [
      ['Undo', [mod, 'Z']],
      ['Redo', [mod, 'Y'], [mod, 'Shift', 'Z']],
      ['Select all pieces', [mod, 'A']],
      ['Duplicate selection', [mod, 'D']],
      ['Rotate / rotate back', ['R'], ['Shift', 'R']],
      ['Mirror', ['M']],
      ['Delete selection', ['Delete'], ['Backspace']],
      ['Clear selection', ['Esc']],
      ['Zoom to selection (or the whole track)', ['F']],
      ['Hide or show both sidebars', ['H']],
      ['New track', [mod, 'N']],
      ['Open track file', [mod, 'O']],
      ['Export track file', [mod, 'S']],
    ],
  },
  {
    title: 'Canvas and mouse',
    rows: [
      ['Pan the view', ['Space', 'drag']],
      ['Zoom', ['mouse wheel']],
      ['Add to / remove from selection', ['Shift', 'click']],
      ['Select an area', ['drag on empty canvas']],
      ['Move without snapping', ['Shift', 'drag']],
      ['Piece actions', ['right-click']],
    ],
  },
  {
    title: 'FreeForm Drawing',
    rows: [
      ['Undo / redo', [mod, 'Z'], [mod, 'Y']],
      ['Draw / Edit / Insert', ['D'], ['E'], ['I']],
      ['Zoom to selected points', ['F']],
      ['Hide or show the settings', ['H']],
      ['Select all points', [mod, 'A']],
      ['Delete selected point', ['Delete']],
      ['Nudge a point 1 mm / 10 mm', ['arrow keys'], ['Shift', 'arrows']],
      ['Select several points', ['Shift', 'click']],
      ['Stop drawing or deselect', ['Esc']],
    ],
  },
];

/** The welcome screen's starts: builder, packs, routed and freeform, supplied by the app. */
export type WelcomeChoices = Record<string, () => void>;

// props: `class`, `data-…` attributes and any element property (type, onclick, ariaLabel …).
const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, unknown> = {},
  ...children: (Node | string | null)[]
) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v as string;
    else if (k.startsWith('data-')) node.setAttribute(k, v as string);
    else (node as unknown as Record<string, unknown>)[k] = v;
  }
  node.append(...children.filter(c => c != null));
  return node;
};
const keys = (combo: string[]) =>
  el(
    'span',
    {},
    ...combo.flatMap((k, i) => [i ? ' + ' : null, /^[a-z ]+$/.test(k) && k.length > 3 ? k : el('kbd', {}, k)])
  );

function dialog(id: string, cls: string, label: string) {
  let d = document.getElementById(id) as HTMLDialogElement;
  if (!d) {
    d = el('dialog', { id, class: cls });
    d.setAttribute('aria-label', label);
    d.addEventListener('click', e => {
      if (e.target === d || (e.target as Element).closest('[data-close-help]')) d.close();
    });
    document.body.append(d);
  }
  return d;
}

// Related guides under a thin line, as quiet pill chips (Help Reader).
const related = (links: [text: string, go: () => void][]) =>
  el(
    'div',
    { class: 'help-related-block' },
    el('h4', {}, 'Related'),
    el(
      'div',
      { class: 'help-related' },
      ...links.map(([text, go]) =>
        el(
          'button',
          {
            class: 'btn help-chip',
            type: 'button',
            onclick: () => {
              (
                document.querySelectorAll(
                  'dialog.help-dialog[open], dialog.welcome-dialog[open]'
                ) as NodeListOf<HTMLDialogElement>
              ).forEach(x => x.close());
              go();
            },
          },
          text
        )
      )
    )
  );
let welcomeChoices: WelcomeChoices = {};

/** The list as shown: the Track Builder keys are the user's own (keymap.ts). */
function currentShortcuts() {
  const b = Keymap.load(),
    rows: ShortcutRow[] = Keymap.ACTIONS.filter(a => Keymap.keysOf(b, a.id).length).map(a => [
      a.label,
      ...Keymap.keysOf(b, a.id).map(k => Keymap.parts(k).map(p => (p === 'Ctrl' ? mod : p))),
    ]);
  return SHORTCUTS.map(g => (g.title === 'Track Builder' ? { ...g, rows } : g));
}

function shortcuts() {
  const d = dialog('shortcut-dialog', 'help-dialog', 'Keyboard shortcuts');
  d.replaceChildren(
    el(
      'div',
      { class: 'dialog-heading' },
      el('div', {}, el('p', { class: 'help-crumb' }, 'Help'), el('h2', {}, 'Keyboard shortcuts')),
      el('button', { class: 'btn quiet', type: 'button', 'data-close-help': '1', ariaLabel: 'Close' }, '✕')
    ),
    el(
      'div',
      { class: 'help-plain' },
      el(
        'p',
        {},
        'Shortcuts work when you are not typing in a field. Press ',
        el('kbd', {}, '?'),
        ' anywhere to see this list.'
      )
    ),
    el(
      'div',
      { class: 'shortcut-groups' },
      ...currentShortcuts().map(group =>
        el(
          'section',
          {},
          el('h3', {}, group.title),
          ...group.rows.map(([label, ...combos]) =>
            el(
              'div',
              { class: 'shortcut-row' },
              el('span', {}, label),
              el('span', {}, ...combos.flatMap((c, i) => [i ? ' or ' : null, keys(c)]))
            )
          )
        )
      )
    ),
    related([['Welcome screen', () => welcome(welcomeChoices)]])
  );
  if (!d.open) d.showModal();
  return d;
}

const seen = () => {
  try {
    return localStorage.getItem(SEEN) === 'seen';
  } catch {
    return true;
  }
};
const markSeen = () => {
  try {
    localStorage.setItem(SEEN, 'seen');
  } catch {}
};

// choices: { builder, packs, routed, freeform } callbacks supplied by the app.
function welcome(go?: WelcomeChoices) {
  welcomeChoices = go || welcomeChoices;
  const d = dialog('welcome-dialog', 'welcome-dialog', 'Welcome to SlotForge Circuit');
  const card = (key: string, icon: string, title: string, text: string) =>
    el(
      'button',
      { type: 'button', class: 'empty-action', 'data-welcome': key },
      el('span', { class: 'empty-icon', ariaHidden: 'true' }, icon),
      el('strong', {}, title),
      el('span', {}, text)
    );
  d.replaceChildren(
    el(
      'div',
      { class: 'dialog-heading' },
      el('div', {}, el('p', { class: 'help-crumb' }, 'Help · Getting started'), el('h2', {}, 'Welcome to Circuit')),
      el('button', { class: 'btn quiet', type: 'button', 'data-close-help': '1', ariaLabel: 'Close' }, '✕')
    ),
    el(
      'div',
      { class: 'help-plain' },
      el('p', {}, 'What would you like to plan? Pick a start below; you can switch between them at any time.')
    ),
    el(
      'div',
      { class: 'empty-actions' },
      card('packs', '▭', 'Plastic track', 'Snap together pieces from Carrera, Scalextric, Ninco and more.'),
      card('routed', '◠', 'Routed wood', 'Design a routed track from straights and curves, ready for CAD.'),
      card('freeform', '✎', 'Draw freely', 'Draw one slot as a smooth curve and generate the other lanes.'),
      card('builder', '▶', 'Look at an example', 'Open the example circuit and watch cars drive it in Live Preview.')
    ),
    el(
      'div',
      { class: 'welcome-foot' },
      el(
        'span',
        {},
        'Tip: press ',
        el('kbd', {}, 'F1'),
        ' for help on any page, or ',
        el('kbd', {}, '?'),
        ' for keyboard shortcuts.'
      ),
      el('button', { class: 'btn quiet', type: 'button', 'data-close-help': '1' }, 'Skip')
    )
  );
  d.onclick = e => {
    const choice = (e.target as Element).closest<HTMLElement>('[data-welcome]')?.dataset.welcome;
    if (!choice) return;
    d.close();
    // The remembered choices: welcome() may be called without any before the app has supplied them.
    welcomeChoices[choice]?.();
  };
  markSeen(); // Shown once is enough; it stays available under Help.
  if (!d.open) d.showModal();
  return d;
}

// Shows the welcome once, unless another start-up dialog is already open.
function maybeWelcome(go?: WelcomeChoices) {
  welcomeChoices = go || welcomeChoices;
  if (seen() || document.querySelector('dialog[open]')) return null;
  return welcome(go);
}

// Long static help paragraphs show their first sentence and a "More" link.
// Paragraphs the app updates (with an id), errors and live status text are left alone.
const INLINE = new Set(['STRONG', 'EM', 'KBD', 'CODE', 'B', 'I', 'SPAN', 'A']);
function condense(root = document, minLength = 150) {
  let count = 0;
  for (const p of root.querySelectorAll('p')) {
    if (
      p.id ||
      p.dataset.condensed ||
      p.closest('[role="alert"], .error, [aria-live], [id^="welcome"], [id^="shortcut"]')
    )
      continue;
    if (![...p.childNodes].every(n => n.nodeType === 3 || INLINE.has(n.nodeName))) continue;
    if (p.textContent.trim().length < minLength) continue;
    // Find the end of the first sentence inside a text node.
    let cut: { node: Text; at: number } | null = null;
    for (const node of p.childNodes) {
      if (node.nodeType !== 3) continue;
      const m = /[.!?](\s+)(?=[A-Z0-9“"(])/.exec(node.textContent!);
      if (m) {
        cut = { node: node as Text, at: m.index + 1 };
        break;
      }
    }
    if (!cut) continue;
    const rest = cut.node.splitText(cut.at);
    const more = document.createElement('span');
    more.className = 'more-text';
    more.hidden = true;
    let n: ChildNode | null = rest;
    while (n) {
      const next: ChildNode | null = n.nextSibling;
      more.append(n);
      n = next;
    }
    if (!more.textContent.trim()) continue;
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'more-toggle';
    toggle.textContent = 'More';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.onclick = () => {
      const open = more.hidden;
      more.hidden = !open;
      toggle.textContent = open ? 'Less' : 'More';
      toggle.setAttribute('aria-expanded', String(open));
    };
    p.append(' ', toggle, more);
    p.dataset.condensed = 'true';
    count++;
  }
  return count;
}

if (typeof document !== 'undefined')
  document.addEventListener('keydown', e => {
    if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey) return;
    if ((e.target as Element).closest?.('input, select, textarea, [contenteditable="true"]')) return;
    if (document.querySelector('dialog[open]:not(#shortcut-dialog)')) return;
    e.preventDefault();
    shortcuts();
  });

export { shortcuts, welcome, maybeWelcome, condense, SHORTCUTS, currentShortcuts };
