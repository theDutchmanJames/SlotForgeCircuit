const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  vm: typeof import('node:vm') = require('node:vm'),
  CP: typeof import('./custom-packs.ts') = require('./custom-packs.ts'),
  F: typeof import('./core.ts') = require('./core.ts'),
  I: typeof import('./integration.ts') = require('./integration.ts');
import type { CustomLibrary } from './custom-packs.ts';
/** A stand-in page element: only what the deletion code touches. */
interface FakeNode {
  disabled: boolean;
  textContent: string;
  closed?: boolean;
  close(): void;
}
function library(): CustomLibrary {
  const d = F.Routed.definition(F.Routed.settings(), { type: 'straight', lengthMm: 900 }),
    first = CP.addRouted(CP.empty(), d, { packName: 'Routed pieces' }),
    second = CP.addRouted(first.library, d, { packId: first.pack.id });
  return second.library;
}
test('Deleting selected pack pieces leaves other packs, dimensions and the input library intact', () => {
  const lib = library(),
    pack = lib.packs[1],
    before = CP.serialize(lib),
    id = pack.pieces[0].id,
    next = CP.removePieces(lib, pack.id, [id]);
  assert.deepEqual(CP.serialize(lib), before);
  assert.equal(next.packs[1].pieces.length, 1);
  assert.equal(next.packs[1].pieces[0].id, pack.pieces[1].id);
  assert.deepEqual(next.packs[0], lib.packs[0]);
  assert.deepEqual(CP.read(CP.serialize(next)), next);
});
test('Deleting every piece keeps the named pack available and empty after reload', () => {
  const lib = library(),
    pack = lib.packs[1],
    next = CP.removePieces(
      lib,
      pack.id,
      pack.pieces.map(d => d.id)
    ),
    restored = CP.read(CP.serialize(next));
  assert.equal(restored.packs[1].pieces.length, 0);
  assert.equal(restored.packs[1].name, pack.name);
  assert.equal(restored.activePackId, pack.id);
  assert.equal(CP.exportPack(restored.packs[1]).pieces.length, 0);
});
test('Stale selections and incorrect pack IDs cannot delete unrelated pieces', () => {
  const lib = library(),
    p = lib.packs[1],
    before = CP.serialize(lib);
  for (const [pack, ids] of [
    ['missing', [p.pieces[0].id]],
    ['custom', [p.pieces[0].id]],
    [p.id, []],
    [p.id, [p.pieces[0].id, 'missing']],
    [p.id, [p.pieces[0].id, p.pieces[0].id]],
  ] as [string, string[]][])
    assert.throws(() => CP.removePieces(lib, pack, ids));
  assert.deepEqual(CP.serialize(lib), before);
});
test('Tracks embed their definitions and stay importable after the source piece is deleted', () => {
  const lib = library(),
    p = lib.packs[1],
    d = p.pieces[0],
    raw = I.prepare({
      format: 'slotforge.layout',
      version: 1,
      title: 'Keep this track',
      pieces: [{ ...F.pose(d), id: 'placed' }],
      definitions: [d],
    }),
    before = structuredClone(raw);
  CP.removePieces(lib, p.id, [d.id]);
  const imported = I.importLayout(raw);
  assert.deepEqual(raw, before);
  assert.deepEqual(imported.definitions[d.id].parameters, d.parameters);
  assert.equal(imported.pieces.length, 1);
});
test('Deletion commits only after successful storage and keeps definitions for builder undo', async () => {
  const source = require('./test-source.cts').appSource('app.ts'),
    code =
      source.slice(
        source.indexOf('function writeBrowserPacks('),
        source.indexOf('async function saveRoutedDefinition(')
      ) +
      source.slice(
        source.indexOf('async function confirmDeletePackPieces('),
        source.indexOf('function renderCustomLibrary(')
      );
  for (const disk of [false, true])
    for (const fail of [false, true]) {
      const lib = library(),
        p = lib.packs[1],
        defs = Object.fromEntries(p.pieces.map(d => [d.id, d])),
        before = CP.serialize(lib),
        nodes = new Map<string, FakeNode>(),
        get = (id: string) => {
          if (!nodes.has(id))
            nodes.set(id, {
              disabled: false,
              textContent: '',
              close() {
                this.closed = true;
              },
            });
          return nodes.get(id);
        };
      let writes = 0;
      const write = () => {
        writes++;
        if (fail) throw Error('Storage unavailable');
      };
      // any: the vm sandbox fills this in
      const state: Record<string, any> = {
        CP,
        customLibrary: lib,
        customs: p.pieces,
        defs,
        deletePackPieces: { packId: p.id, ids: [p.pieces[0].id] },
        deletePackBusy: false,
        customPieceSelection: new Set([p.pieces[0].id]),
        browserPackUnsaved: false,
        browserPackBaseline: 'before',
        DS: { disk, putPacks: async () => write() },
        localStorage: { setItem: write, getItem: () => 'before' },
        $: get,
        populatePacks() {},
        renderPackControls() {},
        renderCustomLibrary() {},
        renderTrackPacks() {},
        catalogue() {},
        say() {},
      };
      vm.createContext(state);
      vm.runInContext(code, state);
      await state.confirmDeletePackPieces();
      assert.equal(writes, 1);
      assert.deepEqual(
        Object.keys(defs),
        p.pieces.map(d => d.id)
      );
      assert.equal(state.deletePackBusy, false);
      if (fail) {
        assert.deepEqual(CP.serialize(state.customLibrary), before);
        assert.match(get('delete-pack-pieces-error')!.textContent, /not deleted/);
        assert.equal(get('delete-pack-pieces-dialog')!.closed, undefined);
      } else {
        assert.equal(state.customLibrary.packs[1].pieces.length, 1);
        assert.equal(get('delete-pack-pieces-dialog')!.closed, true);
      }
    }
});
function deletionContext({ disk = false, stored = 'before' as string | null, renderError = false } = {}) {
  const lib = library(),
    p = lib.packs[1],
    nodes = new Map<string, FakeNode>(),
    get = (id: string) => {
      if (!nodes.has(id))
        nodes.set(id, {
          disabled: false,
          textContent: '',
          close() {
            this.closed = true;
          },
        });
      return nodes.get(id);
    };
  const source = require('./test-source.cts').appSource('app.ts'),
    code =
      source.slice(
        source.indexOf('function writeBrowserPacks('),
        source.indexOf('async function saveRoutedDefinition(')
      ) +
      source.slice(
        source.indexOf('async function confirmDeletePackPieces('),
        source.indexOf('function renderCustomLibrary(')
      );
  // any: the vm sandbox fills this in
  const state: Record<string, any> = {
    CP,
    customLibrary: lib,
    customs: p.pieces,
    deletePackPieces: { packId: p.id, ids: [p.pieces[0].id] },
    deletePackBusy: false,
    customPieceSelection: new Set(),
    browserPackUnsaved: false,
    browserPackBaseline: 'before',
    stored,
    writes: 0,
    messages: [],
    DS: {
      disk,
      putPacks: async () => {
        state.writes++;
      },
    },
    localStorage: {
      getItem: () => state.stored,
      setItem: (_k: string, v: string) => {
        state.writes++;
        state.stored = v;
      },
    },
    $: get,
    populatePacks() {
      if (renderError) throw Error('Display failure');
    },
    renderPackControls() {},
    renderCustomLibrary() {},
    renderTrackPacks() {},
    catalogue() {},
    say: (m: string) => state.messages.push(m),
  };
  vm.createContext(state);
  vm.runInContext(code, state);
  return state;
}
test('An older browser tab cannot delete over pack changes saved by another tab', async () => {
  for (const stored of ['newer-library', null]) {
    const s = deletionContext({ stored }),
      before = CP.serialize(s.customLibrary);
    await s.confirmDeletePackPieces();
    assert.equal(s.writes, 0);
    assert.equal(s.stored, stored);
    assert.deepEqual(CP.serialize(s.customLibrary), before);
    assert.match(s.$('delete-pack-pieces-error').textContent, /Another browser tab/);
    assert.equal(s.$('delete-pack-pieces-dialog').closed, undefined);
  }
});
test('A successful browser pack write advances the baseline; a failed write leaves it intact', async () => {
  const s = deletionContext();
  s.writeBrowserPacks(CP.serialize(s.customLibrary));
  assert.equal(s.browserPackBaseline, s.stored);
  const before = s.browserPackBaseline;
  s.localStorage.setItem = () => {
    throw Error('Full');
  };
  assert.throws(() => s.writeBrowserPacks({}), /Full/);
  assert.equal(s.browserPackBaseline, before);
});
test('Display errors after successful deletion report that it was saved, without leaving a retryable deletion', async () => {
  for (const disk of [false, true]) {
    const s = deletionContext({ disk, renderError: true });
    await s.confirmDeletePackPieces();
    assert.equal(s.writes, 1);
    assert.equal(s.customLibrary.packs[1].pieces.length, 1);
    assert.equal(s.deletePackPieces, null);
    assert.equal(s.$('delete-pack-pieces-dialog').closed, true);
    assert.match(s.messages[0], /deleted and saved.*display/);
    assert.equal(s.$('delete-pack-pieces-error').textContent, '');
    await s.confirmDeletePackPieces();
    assert.equal(s.writes, 1);
  }
});
test('Repeated confirmation during a pending disk write cannot submit deletion twice', async () => {
  const s = deletionContext({ disk: true });
  let resolve: (value?: unknown) => void;
  s.DS.putPacks = () => {
    s.writes++;
    return new Promise(r => (resolve = r));
  };
  const pending = s.confirmDeletePackPieces();
  await s.confirmDeletePackPieces();
  assert.equal(s.writes, 1);
  assert.equal(s.customLibrary.packs[1].pieces.length, 2);
  resolve!();
  await pending;
  assert.equal(s.customLibrary.packs[1].pieces.length, 1);
  assert.equal(s.deletePackBusy, false);
});
