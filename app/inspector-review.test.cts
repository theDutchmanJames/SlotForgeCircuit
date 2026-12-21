const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  vm: typeof import('node:vm') = require('node:vm');
test('Timing folder warns about a removed timing piece and recovers when undo restores it', () => {
  const source = require('./test-source.cts').appSource('app.ts'),
    code = require('./test-source.cts').functionSource(source, 'updateTimingControls'),
    // The stand-in elements the sandboxed code changes.
    fields = new Map<
      string,
      { textContent: string; disabled?: boolean; classList: Record<string, unknown>; replaceChildren(): void }
    >(),
    el = (id: string) => {
      if (!fields.has(id))
        fields.set(id, {
          textContent: '',
          classList: {
            toggle(this: Record<string, boolean>, name: string, on: boolean) {
              this[name] = on;
            },
          },
          replaceChildren() {},
        });
      return fields.get(id);
    };
  const piece = { id: 'start' },
    ref = { pieceId: 'start', fraction: 0.5 },
    // any: the vm sandbox fills this in
    state: Record<string, any> = {
      items: [piece],
      defs: {},
      integrationState: { startFinish: ref, direction: 1 },
      network: { routes: [] },
      $: el,
      defOf: () => ({ name: 'Start straight', geometry: { lanePaths: [{}] } }),
      F: { withJoints: (items: unknown[]) => items },
      I: { compatibility: () => ({ issues: [] as unknown[] }) },
      document: { body: { dataset: { section: 'builder' } } },
    };
  vm.createContext(state);
  vm.runInContext(code, state);
  state.updateTimingControls();
  assert.equal(el('timing-badge')!.textContent, 'Set');
  state.items = [];
  state.updateTimingControls();
  assert.equal(el('timing-badge')!.textContent, 'Choose piece');
  assert.equal(el('timing-badge')!.classList['has-issues'], true);
  assert.equal(el('timing-position')!.disabled, true);
  assert.equal(state.integrationState.startFinish, ref);
  state.items = [piece];
  state.updateTimingControls();
  assert.equal(el('timing-badge')!.textContent, 'Set');
  assert.equal(el('timing-badge')!.classList['has-issues'], false);
  assert.equal(el('timing-position')!.disabled, false);
  state.integrationState.startFinish = null;
  state.updateTimingControls();
  assert.equal(el('timing-badge')!.textContent, 'Not set');
  assert.equal(el('timing-badge')!.classList['has-issues'], false);
});
