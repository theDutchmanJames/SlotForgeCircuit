// The Track Builder's keyboard shortcuts: every action with its default keys, the keys the user
// chose instead (saved in this browser profile), and the action a key press stands for.
// A combo is written the way it is shown: 'Ctrl+Shift+Z', 'Shift+R', 'Delete', '+'.

export type Action = { id: string; label: string; group: string; defaults: string[] };

export const ACTIONS: Action[] = [
  { id: 'undo', label: 'Undo', group: 'Edit', defaults: ['Ctrl+Z'] },
  { id: 'redo', label: 'Redo', group: 'Edit', defaults: ['Ctrl+Y', 'Ctrl+Shift+Z'] },
  { id: 'selectAll', label: 'Select all pieces', group: 'Edit', defaults: ['Ctrl+A'] },
  { id: 'escape', label: 'Clear selection', group: 'Edit', defaults: ['Escape'] },
  { id: 'copy', label: 'Copy selection', group: 'Edit', defaults: ['Ctrl+C'] },
  { id: 'cut', label: 'Cut selection', group: 'Edit', defaults: ['Ctrl+X'] },
  { id: 'paste', label: 'Paste', group: 'Edit', defaults: ['Ctrl+V'] },
  { id: 'duplicate', label: 'Duplicate selection', group: 'Edit', defaults: ['Ctrl+D'] },
  { id: 'remove', label: 'Delete selection', group: 'Edit', defaults: ['Delete', 'Backspace'] },
  { id: 'rotate', label: 'Rotate', group: 'Pieces', defaults: ['R'] },
  { id: 'rotateBack', label: 'Rotate back', group: 'Pieces', defaults: ['Shift+R'] },
  { id: 'mirror', label: 'Mirror', group: 'Pieces', defaults: ['M'] },
  { id: 'nudgeLeft', label: 'Move left 1 mm', group: 'Pieces', defaults: ['ArrowLeft'] },
  { id: 'nudgeRight', label: 'Move right 1 mm', group: 'Pieces', defaults: ['ArrowRight'] },
  { id: 'nudgeUp', label: 'Move up 1 mm', group: 'Pieces', defaults: ['ArrowUp'] },
  { id: 'nudgeDown', label: 'Move down 1 mm', group: 'Pieces', defaults: ['ArrowDown'] },
  { id: 'nudgeLeftFar', label: 'Move left 10 mm', group: 'Pieces', defaults: ['Shift+ArrowLeft'] },
  { id: 'nudgeRightFar', label: 'Move right 10 mm', group: 'Pieces', defaults: ['Shift+ArrowRight'] },
  { id: 'nudgeUpFar', label: 'Move up 10 mm', group: 'Pieces', defaults: ['Shift+ArrowUp'] },
  { id: 'nudgeDownFar', label: 'Move down 10 mm', group: 'Pieces', defaults: ['Shift+ArrowDown'] },
  { id: 'toggleSnap', label: 'Snap on or off', group: 'Pieces', defaults: ['S'] },
  { id: 'fitSelection', label: 'Zoom to selection (or the whole track)', group: 'View', defaults: ['F'] },
  { id: 'fitTrack', label: 'Fit track', group: 'View', defaults: ['Shift+F'] },
  { id: 'zoomIn', label: 'Zoom in', group: 'View', defaults: ['+', '='] },
  { id: 'zoomOut', label: 'Zoom out', group: 'View', defaults: ['-'] },
  { id: 'toggle3d', label: '3D view on or off', group: 'View', defaults: ['3'] },
  { id: 'toggleSidebars', label: 'Hide or show both sidebars', group: 'View', defaults: ['H'] },
  { id: 'measure', label: 'Measure distance / angle', group: 'Measure', defaults: ['Shift+M'] },
  { id: 'measurePieces', label: 'Measure between two pieces', group: 'Measure', defaults: ['Shift+P'] },
  { id: 'deleteLastMeasurement', label: 'Delete last measurement', group: 'Measure', defaults: ['Shift+Backspace'] },
  { id: 'newTab', label: 'New track tab', group: 'Tracks', defaults: ['Ctrl+T'] },
  { id: 'nextTab', label: 'Next track tab', group: 'Tracks', defaults: ['Ctrl+Tab'] },
  { id: 'previousTab', label: 'Previous track tab', group: 'Tracks', defaults: ['Ctrl+Shift+Tab'] },
  { id: 'closeTab', label: 'Close track tab', group: 'Tracks', defaults: [] },
  { id: 'newTrack', label: 'New track', group: 'Tracks', defaults: ['Ctrl+N'] },
  { id: 'open', label: 'Open track file', group: 'Tracks', defaults: ['Ctrl+O'] },
  { id: 'openInTab', label: 'Open track file in a new tab', group: 'Tracks', defaults: ['Ctrl+Shift+O'] },
  { id: 'save', label: 'Export track file', group: 'Tracks', defaults: ['Ctrl+S'] },
];

/** Keys that keep their meaning: ? shows the shortcuts, F1 opens Help, Space pans the view. */
const RESERVED_FOR: Record<string, string> = {
  '?': '? shows the shortcut list.',
  F1: 'F1 opens Help.',
  Space: 'Space pans the view.',
};
export const RESERVED = new Set(Object.keys(RESERVED_FOR));
const KEY = 'slotforge.keymap.v1';
const MAX_KEYS = 3;
const byId = new Map(ACTIONS.map(a => [a.id, a]));

type KeyEventLike = Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey'>;

/** The combo of a key press, or '' for a modifier key on its own. */
export function combo(e: KeyEventLike): string {
  let key = e.key;
  if (!key || ['Control', 'Shift', 'Alt', 'Meta', 'OS', 'Dead', 'Unidentified'].includes(key)) return '';
  if (key === ' ') key = 'Space';
  if (key === 'Esc') key = 'Escape';
  if (key === 'Del') key = 'Delete';
  if (key.length === 1) key = key.toUpperCase();
  // A printed character other than a letter already shows Shift (+ rather than =).
  const printed = key.length === 1 && !/[A-Z0-9]/.test(key);
  return [e.ctrlKey || e.metaKey ? 'Ctrl' : '', e.altKey ? 'Alt' : '', e.shiftKey && !printed ? 'Shift' : '', key]
    .filter(Boolean)
    .join('+');
}

export type Bindings = Record<string, string[]>;

/** The user's changes only: actions not listed keep their default keys. */
export function read(raw: unknown): Bindings {
  const out: Bindings = Object.create(null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, v] of Object.entries(raw))
    if (byId.has(id) && Array.isArray(v))
      out[id] = [...new Set(v.filter((k): k is string => typeof k === 'string' && k.length > 0 && k.length <= 40))]
        .filter(k => !RESERVED.has(k))
        .slice(0, MAX_KEYS);
  return out;
}
export function load(): Bindings {
  try {
    return read(JSON.parse(localStorage.getItem(KEY) as string));
  } catch {
    return Object.create(null);
  }
}
export function save(b: Bindings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(b));
  } catch {}
}

/** The keys of one action: the user's choice, or its defaults. */
export function keysOf(b: Bindings, id: string): string[] {
  return b[id] ?? byId.get(id)?.defaults ?? [];
}

/** The action a combo runs, or null. */
export function actionFor(b: Bindings, key: string): string | null {
  if (!key) return null;
  for (const a of ACTIONS) if (keysOf(b, a.id).includes(key)) return a.id;
  return null;
}

/** Gives a combo to an action. Any other action that had it loses it; its label is returned. */
export function assign(b: Bindings, id: string, key: string): { bindings: Bindings; taken: string | null } {
  if (!byId.has(id)) throw Error('Unknown action.');
  if (!key) throw Error('Press a key.');
  if (RESERVED.has(key)) throw Error(RESERVED_FOR[key]);
  const next: Bindings = { ...b },
    owner = actionFor(b, key);
  let taken: string | null = null;
  if (owner && owner !== id) {
    next[owner] = keysOf(b, owner).filter(k => k !== key);
    taken = byId.get(owner)!.label;
  }
  const mine = keysOf(next, id).filter(k => k !== key);
  next[id] = [...mine, key].slice(-MAX_KEYS);
  return { bindings: next, taken };
}
export function unassign(b: Bindings, id: string, key: string): Bindings {
  return { ...b, [id]: keysOf(b, id).filter(k => k !== key) };
}
export function reset(b: Bindings, id?: string): Bindings {
  if (!id) return Object.create(null);
  const { [id]: _drop, ...rest } = b;
  return rest;
}

/** A combo as separate keys for display: 'Ctrl+Shift+Z' → ['Ctrl', 'Shift', 'Z']; '+' stays '+'. */
export function parts(key: string): string[] {
  const out = key.split('+').filter(Boolean);
  if (key.endsWith('+')) out.push('+');
  const arrows: Record<string, string> = { Left: '←', Right: '→', Up: '↑', Down: '↓' };
  return out.map(k => k.replace(/^Arrow(\w+)$/, (_m, d: string) => arrows[d] || d));
}
