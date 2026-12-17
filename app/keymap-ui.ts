// The window where the user changes the Track Builder's keyboard shortcuts.
import * as Keymap from './keymap.ts';

type Host = { get(): Keymap.Bindings; set(b: Keymap.Bindings): void };

const mac = /Mac|iPhone|iPad/.test(navigator.platform);
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
/** A combo as keyboard keys; Ctrl shows as ⌘ on a Mac. */
export function kbd(key: string) {
  const span = el('span', 'km-combo');
  for (const k of Keymap.parts(key)) span.append(el('kbd', '', k === 'Ctrl' && mac ? '⌘' : k));
  return span;
}

export function open(host: Host) {
  let d = document.getElementById('keymap-dialog') as HTMLDialogElement | null;
  if (!d) {
    d = el('dialog');
    d.id = 'keymap-dialog';
    d.setAttribute('aria-labelledby', 'keymap-heading');
    document.body.append(d);
  }
  const dialog = d;
  let listening: { id: string; button: HTMLButtonElement } | null = null;
  const status = el('p', 'fine km-status');
  status.setAttribute('role', 'status');
  const stopListening = () => {
    if (listening) listening.button.textContent = '＋ Key';
    listening?.button.classList.remove('listening');
    listening = null;
  };
  const render = () => {
    const b = host.get(),
      list = el('div', 'km-list');
    let group = '';
    for (const a of Keymap.ACTIONS) {
      if (a.group !== group) {
        group = a.group;
        list.append(el('h3', 'km-group', group));
      }
      const row = el('div', 'km-row'),
        keys = el('div', 'km-keys');
      row.append(el('span', 'km-label', a.label), keys);
      for (const k of Keymap.keysOf(b, a.id)) {
        const chip = el('button', 'km-chip');
        chip.type = 'button';
        chip.title = 'Remove this key';
        chip.setAttribute('aria-label', `Remove ${k} from ${a.label}`);
        chip.append(kbd(k), el('span', 'km-x', '×'));
        chip.onclick = () => {
          host.set(Keymap.unassign(host.get(), a.id, k));
          status.textContent = `${k} no longer runs ${a.label}.`;
          render();
        };
        keys.append(chip);
      }
      const add = el('button', 'btn small km-add', '＋ Key');
      add.type = 'button';
      add.setAttribute('aria-label', 'Add a key for ' + a.label);
      add.onclick = () => {
        stopListening();
        listening = { id: a.id, button: add };
        add.textContent = 'Press a key…';
        add.classList.add('listening');
        status.textContent = `Press the keys for ${a.label}. Esc cancels.`;
      };
      keys.append(add);
      if (b[a.id]) {
        const back = el('button', 'btn small quiet', 'Default');
        back.type = 'button';
        back.title = 'Back to ' + (a.defaults.join(' or ') || 'no key');
        back.onclick = () => {
          host.set(Keymap.reset(host.get(), a.id));
          render();
        };
        keys.append(back);
      }
      list.append(row);
    }
    const head = el('div', 'dialog-heading'),
      title = el('h2', '', 'Keyboard shortcuts'),
      close = el('button', 'btn square', '×');
    title.id = 'keymap-heading';
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.onclick = () => dialog.close();
    head.append(title, close);
    const intro = el(
        'p',
        'fine',
        'Shortcuts work in the Track Builder when you are not typing in a field. A key belongs to one action; giving it to another moves it. ? and Space keep their meaning.'
      ),
      foot = el('div', 'dialog-actions'),
      resetAll = el('button', 'btn quiet', 'Reset all to defaults'),
      done = el('button', 'btn primary', 'Done');
    resetAll.type = done.type = 'button';
    resetAll.onclick = () => {
      host.set(Keymap.reset(host.get()));
      status.textContent = 'Every shortcut is back to its default.';
      render();
    };
    done.onclick = () => dialog.close();
    foot.append(resetAll, done);
    dialog.replaceChildren(head, intro, list, status, foot);
  };
  dialog.onkeydown = e => {
    if (!listening) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
      stopListening();
      status.textContent = 'Cancelled.';
      return;
    }
    const key = Keymap.combo(e);
    if (!key) return; // a modifier on its own: wait for the key
    const target = listening;
    try {
      const out = Keymap.assign(host.get(), target.id, key),
        label = Keymap.ACTIONS.find(a => a.id === target.id)!.label;
      host.set(out.bindings);
      stopListening();
      render();
      status.textContent = out.taken
        ? `${key} now runs ${label}, instead of ${out.taken}.`
        : `${key} now runs ${label}.`;
    } catch (err) {
      status.textContent = (err as Error).message;
    }
  };
  dialog.onclose = stopListening;
  render();
  if (!dialog.open) dialog.showModal();
}
