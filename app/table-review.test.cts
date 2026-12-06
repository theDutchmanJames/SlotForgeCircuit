const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  vm: typeof import('node:vm') = require('node:vm'),
  T: typeof import('./table-shape.ts') = require('./table-shape.ts');
function scaleHarness(mode = 'boards', locked = false) {
  const source = require('./test-source.cts').appSource('table-shape-editor.ts'),
    code = source.slice(source.indexOf(' function scale('), source.indexOf(' function open('));
  const fields = {
      shape: { value: mode },
      corner: { value: 'top-right' },
      'cut-length': { value: 20 },
      'cut-width': { value: 40 },
    },
    boards = {
      type: 'boards',
      version: 1,
      boards: [{ id: 'a', name: 'A', x: 0, y: 0, lengthMm: 100, widthMm: 100, locked }],
    };
  // any: the vm sandbox fills this in
  const state: Record<string, any> = {
    T,
    boards,
    $: (id: keyof typeof fields) => fields[id],
    size: () => ({ lengthMm: 200, widthMm: 200 }),
    render: () => {},
    fields,
  };
  vm.createContext(state);
  vm.runInContext(code, state);
  return state;
}
test('Scaling a rectangle does not scale a hidden board arrangement or reject its locks', () => {
  for (const locked of [false, true]) {
    const h = scaleHarness('rectangle', locked),
      before = JSON.stringify(h.boards);
    h.scale(2);
    assert.equal(JSON.stringify(h.boards), before);
  }
});
test('Failed L-table scaling preserves both cut-out dimensions for the caller to roll back outer dimensions', () => {
  const h = scaleHarness('l');
  assert.throws(() => h.scale(0.1), /at least 10/);
  assert.equal(h.fields['cut-length'].value, 20);
  assert.equal(h.fields['cut-width'].value, 40);
  h.scale(2);
  // Inputs hold text, as in the page.
  assert.equal(h.fields['cut-length'].value, '40');
  assert.equal(h.fields['cut-width'].value, '80');
});
test('Visible board scaling respects locks and changes every physical dimension together', () => {
  assert.throws(() => scaleHarness('boards', true).scale(2), /Unlock/);
  const h = scaleHarness();
  h.scale(2);
  assert.equal(h.boards.boards[0].lengthMm, 200);
  assert.equal(h.boards.boards[0].widthMm, 200);
  for (const factor of [0, -1, NaN, Infinity]) assert.throws(() => h.scale(factor));
});
test('Rejected Table Designer save leaves board state and undo history unchanged', () => {
  const source = require('./test-source.cts').appSource('table-designer.ts'),
    start = source.indexOf('save: () => {'),
    body = source.indexOf('{', start),
    code =
      'const save = ' + source.slice(start + 'save: '.length, require('./test-source.cts').closeOf(source, body)) + ';';
  const a = { id: 'a', name: 'A', x: 0, y: 0, lengthMm: 100, widthMm: 100, locked: false },
    b = { ...a, id: 'b', name: 'B', x: 100 },
    fields = {
      name: { value: 'A changed' },
      x: { value: '50' },
      y: { value: '0' },
      lengthMm: { value: '100' },
      widthMm: { value: '100' },
    };
  // any: the vm sandbox fills this in
  const state: Record<string, any> = {
    B: T.Boards,
    boards: [a, b],
    board: () => state.boards[0],
    field: (k: keyof typeof fields) => fields[k],
    shape: () => ({ type: 'boards', version: 1, boards: state.boards }),
    error: {},
    commit: () => {
      state.commits++;
    },
    dialog: {
      close: () => {
        state.closed = true;
      },
    },
    commits: 0,
  };
  vm.createContext(state);
  vm.runInContext(code + 'save();', state);
  assert.match(state.error.textContent, /overlaps/);
  assert.deepEqual(state.boards, [a, b]);
  assert.equal(state.commits, 0);
  assert.equal(state.closed, undefined);
  fields.x.value = '0';
  vm.runInContext('save();', state);
  assert.equal(state.commits, 1);
  assert.equal(state.closed, true);
});
test('Closing or reopening the CAD dialog cancels pending panel exports without corrupting new dialog controls', async () => {
  const source = require('./test-source.cts').appSource('cad-export-ui.ts'),
    code = source.slice(
      source.indexOf(' async function allPanels('),
      source.indexOf(" dialog.addEventListener('close'")
    );
  for (const cancel of ['closed', 'reopened']) {
    let resume: () => void;
    const elements = new Map<string, { checked: boolean; disabled: boolean; textContent: string }>(),
      el = (id: string) => {
        if (!elements.has(id)) elements.set(id, { checked: false, disabled: false, textContent: '' });
        return elements.get(id);
      };
    // any: the vm sandbox fills this in
    const state: Record<string, any> = {
      structuredClone,
      exportGeneration: 0,
      snapshot: { title: 'Old track' },
      read: () => ({}),
      $: el,
      dialog: { open: true },
      setTimeout: (fn: () => void) => {
        resume = fn;
      },
      root: {
        TablePanelExport: {
          prepare: () => {
            throw Error('Cancelled export must not run');
          },
        },
      },
    };
    vm.createContext(state);
    vm.runInContext(code, state);
    const promise = state.allPanels();
    assert.equal(el('cad-panels-zip')!.disabled, true);
    state.exportGeneration++;
    state.dialog.open = cancel === 'reopened';
    el('cad-panels-zip')!.disabled = false;
    el('cad-panels-pdf')!.disabled = false;
    el('cad-export-status')!.textContent = 'New dialog';
    resume!();
    await promise;
    assert.equal(el('cad-panels-zip')!.disabled, false);
    assert.equal(el('cad-export-status')!.textContent, 'New dialog');
    assert.equal(el('cad-panel-error')!.textContent, '');
  }
});
