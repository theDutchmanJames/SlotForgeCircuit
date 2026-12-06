const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  fs: typeof import('node:fs') = require('node:fs'),
  vm: typeof import('node:vm') = require('node:vm'),
  path: typeof import('node:path') = require('node:path'),
  F: typeof import('./core.ts') = require('./core.ts'),
  R = F.Routed,
  I: typeof import('./integration.ts') = require('./integration.ts'),
  C: typeof import('./routed-checks.ts') = require('./routed-checks.ts'),
  CAD: typeof import('./cad-export.ts') = require('./cad-export.ts');
const source = (name: string): string => require('./test-source.cts').appSource(name);
const { functionSource } = require('./test-source.cts');
const { script } = require('./test-bundle.cts');
const close = (a: number, b: number, eps = 1e-5) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('Track Packs Configure opens Routed Wood for regenerated packs', () => {
  const app = source('app.ts');
  // A fake page element: only what renderWbPackBar touches.
  const element = () => ({
    children: [] as unknown[],
    dataset: {},
    style: { setProperty() {} },
    value: '',
    append(...nodes: unknown[]) {
      this.children.push(...nodes);
    },
    replaceChildren(...nodes: unknown[]) {
      this.children = nodes;
    },
    setAttribute() {},
  });
  for (const settings of [R.defaults, { ...R.defaults, laneCount: 4, constructionMode: 'table' }]) {
    const nodes = new Map(),
      get = (id: string) => {
        if (!nodes.has(id)) nodes.set(id, element());
        return nodes.get(id);
      },
      location = { href: 'http://127.0.0.1:8173/app/#packs' },
      pack = R.pack(settings);
    vm.runInNewContext(
      [functionSource(app, 'renderWbPackBar'), 'const wbOwn = p => customLibrary.packs.includes(p);'].join('\n') +
        ';renderWbPackBar(pack);',
      {
        $: get,
        document: { createElement: element },
        wbEl: (_tag: string, className: string, text: string) =>
          Object.assign(element(), { className, textContent: text }),
        F,
        pack,
        customLibrary: { packs: [] },
        location,
      }
    );
    interface PackBarNode {
      children?: PackBarNode[];
      textContent?: string;
      onclick?: () => void;
    }
    const descendants = (node: PackBarNode): PackBarNode[] => [node, ...(node.children || []).flatMap(descendants)],
      configure = descendants(get('wb-pack-bar')).find(n => n.textContent === 'Configure in Routed Wood');
    assert.ok(configure);
    configure.onclick!();
    const target = new URL(location.href, 'http://127.0.0.1:8173/app/');
    assert.equal(target.pathname, '/app/');
    assert.equal(target.hash, '#routed');
  }
});

test('Regenerating catalogue defaults cannot alter placed imported template IDs', () => {
  const routedPack = R.pack(R.settings()),
    old = F.validateDefinition(routedPack.pieces[0]),
    defs = { [old.id]: old },
    routedState = R.workspace({ settings: { ...R.defaults, laneCount: 3 } }),
    sync = functionSource(source('app.ts'), 'syncRoutedPack');
  vm.runInNewContext(sync + ';syncRoutedPack();', {
    Object,
    F,
    defs,
    routedPack,
    routedState,
    populatePacks() {},
    catalogue() {},
  });
  assert.equal(defs[old.id], old);
  assert.equal(old.geometry.lanePaths.length, 2);
  assert.equal(routedPack.pieces[0].geometry.lanePaths.length, 3);
});
test('Identical routed catalogue sections share inventory identity without changing earlier dimensions', () => {
  const app = source('app.ts'),
    defs = {},
    context: Record<string, any> = { F, defs }, // any: the vm sandbox fills this in
    code = ['exportDefinition', 'routedCatalogueDefinition'].map(name => functionSource(app, name)).join('\n');
  vm.runInNewContext(code, context);
  const d = R.pack(R.settings()).pieces[0],
    a = context.routedCatalogueDefinition(d),
    b = context.routedCatalogueDefinition(d);
  assert.equal(a, b);
  assert.notEqual(a.id, d.id);
  const wider = R.pack(R.settings({ ...R.defaults, laneCount: 3 })).pieces[0],
    c = context.routedCatalogueDefinition(wider);
  assert.notEqual(c.id, a.id);
  assert.equal(a.geometry.lanePaths.length, 2);
  assert.equal(c.geometry.lanePaths.length, 3);
  assert.equal(Object.keys(defs).length, 2);
});
test('Coincident straight and sampled straight surfaces are reported as overlapping', () => {
  const s = R.settings(),
    a = R.definition(s, { type: 'straight', lengthMm: 1000 }, 'a'),
    b = R.definition(
      s,
      {
        type: 'routed-spline',
        controlPointsMm: [
          [0, 0],
          [300, 0],
          [700, 0],
          [1000, 0],
        ],
      },
      'b'
    ),
    defs = { a, b },
    p = F.pose(a),
    q = F.join(F.pose(b), b, 0, { ...F.ports(p, defs)[0], angle: 0 });
  assert.ok(C.checks([p, q], defs, null).some(i => i.code === 'overlap'));
  const raw = {
      format: 'slotforge.layout',
      version: 1,
      title: 'Coincident representations',
      definitions: [a, b],
      pieces: [p, q],
    },
    m = CAD.build(raw, { table: false });
  assert.equal(m.paths.filter(p => p.layer === 'SLOT_CENTRES').length, 2);
  assert.equal(m.paths.filter(p => p.layer === 'SURFACE_EDGES').length, 1);
  assert.ok(m.messages.some(m => m.includes('duplicate path')));
});

// Exercise the actual form controller with a small DOM adapter. No browser or
// external test dependency is required; browser QA covers rendering separately.
function editor(profile = R.settings()) {
  const nodes = new Map(),
    windowEvents = new Map(),
    controls: Record<string, Element> = {};
  class Element {
    declare capture: number | null;
    declare _value: string;
    declare _id: string;
    declare attributes: Record<string, unknown>;
    declare classList: { add(): void };
    declare dataset: Record<string, string>;
    declare disabled: boolean;
    declare checked: boolean;
    declare readOnly?: boolean;
    declare name?: string;
    declare flow?: boolean;
    declare events: Record<string, (event?: unknown) => void>;
    declare children: unknown[];
    declare tagName: string;
    constructor(tag = 'div') {
      this.tagName = tag;
      this.children = [];
      this.events = {};
      this.value = '';
      this.checked = false;
      this.disabled = false;
      this.dataset = {};
      this.classList = { add() {} };
      this.attributes = {};
    }
    set id(v) {
      this._id = v;
      nodes.set(v, this);
    }
    get id() {
      return this._id;
    }
    set value(v) {
      this._value = String(v);
    }
    get value() {
      return this._value;
    }
    append(...children: unknown[]) {
      this.children.push(...children);
    }
    after() {}
    replaceChildren(...children: unknown[]) {
      this.children = children;
    }
    contains(child: unknown) {
      return this.children.includes(child);
    }
    querySelectorAll() {
      return Object.values(controls).filter(c => c.flow);
    }
    querySelector() {
      return new Element();
    }
    setAttribute(k: string, v: unknown) {
      this.attributes[k] = v;
    }
    addEventListener(name: string, callback: (event?: unknown) => void) {
      this.events[name] = callback;
    }
    focus() {}
    setPointerCapture(id: number) {
      this.capture = id;
    }
    hasPointerCapture(id: number) {
      return this.capture === id;
    }
    releasePointerCapture() {
      this.capture = null;
    }
    getScreenCTM() {
      return {
        inverse() {
          return {};
        },
      };
    }
  }
  for (const key of [
    'shape',
    'turn',
    'flowPreset',
    'lockTangents',
    'startDirection',
    'endDirection',
    'endX',
    'endY',
    'handle1X',
    'handle1Y',
    'handle2X',
    'handle2Y',
    'slotRadiusMm',
    'angleDeg',
  ]) {
    controls[key] = new Element('input');
    controls[key].name = key;
    controls[key].flow = !['shape', 'turn', 'slotRadiusMm', 'angleDeg'].includes(key);
  }
  for (const id of [
    'routed-section-form',
    'routed-curve-fields',
    'routed-section-preview',
    'routed-use-preset',
    'routed-handle-help',
  ]) {
    const node = new Element();
    node.id = id;
  }
  nodes.get('routed-section-form').elements = controls;
  controls.shape.value = 'routed-spline';
  controls.turn.value = 'right';
  controls.lockTangents.checked = true;
  let changes = 0;
  const root = {
      RoutedTracks: R,
      addEventListener: (name: string, callback: (event?: unknown) => void) => windowEvents.set(name, callback),
    },
    document = {
      getElementById: (id: string) => nodes.get(id),
      createElement: (tag: string) => new Element(tag),
      createElementNS: (_: string, tag: string) => new Element(tag),
    },
    DOMPoint = class {
      declare y: number;
      declare x: number;
      constructor(x: number, y: number) {
        this.x = x;
        this.y = y;
      }
      matrixTransform() {
        return this;
      }
    };
  // any: the vm sandbox fills this in
  const sandbox: Record<string, any> = {
    addEventListener: root.addEventListener,
    document,
    DOMPoint,
    Math,
    Number,
    Error,
    structuredClone,
  };
  vm.runInNewContext(script('routed-curve-editor.ts', 'RoutedCurveEditor'), sandbox);
  const api = sandbox.RoutedCurveEditor.init({ change: () => changes++ }),
    s = profile,
    shape = { type: 'routed-spline', controlPointsMm: R.Spline.preset('s-bend', s) };
  api.open(shape, s);
  api.render(R.definition(s, shape));
  return {
    api,
    controls,
    nodes,
    svg: nodes.get('routed-section-preview').children[0],
    windowEvents,
    changes: () => changes,
  };
}
test('Reading the preview never rewrites an exact coordinate during typing', () => {
  const e = editor();
  e.controls.handle1X.value = '4';
  const before = e.controls.handle1X.value;
  e.api.read();
  assert.equal(e.controls.handle1X.value, before);
});
for (const button of [false, true])
  test(
    (button ? 'Convert button' : 'Shape selector') +
      ' preserves a 45-degree circular corner and its physical handedness',
    () => {
      const s = R.settings({
          ...R.defaults,
          laneCount: 4,
          laneSpacingMm: 90,
          innerClearanceMm: 50,
          outerClearanceMm: 200,
        }),
        e = editor(s);
      e.controls.shape.value = 'curve';
      e.controls.slotRadiusMm.value = '600';
      e.controls.angleDeg.value = '45';
      e.controls.turn.value = 'right';
      e.api.open({ type: 'curve', slotRadiusMm: 600, angleDeg: 45 }, s);
      if (button) e.nodes.get('routed-curve-fields').children[0].onclick();
      else {
        e.controls.shape.value = 'routed-spline';
        e.api.activate();
      }
      assert.equal(e.controls.endDirection.value, '45');
      assert.equal(e.controls.turn.value, 'left');
      assert.equal(e.controls.flowPreset.value, 'custom');
      const converted = R.definition(s, e.api.read());
      assert.ok(converted.geometry.minRadiiMm[0] > 599 && converted.geometry.minRadiiMm[0] < 601);
      assert.ok(converted.geometry.minRadiiMm[3] > 869 && converted.geometry.minRadiiMm[3] < 871);
    }
  );
test('A failed routed pack write does not register a piece or replace the current library', async () => {
  const CP: typeof import('./custom-packs.ts') = require('./custom-packs.ts'),
    library = CP.empty(),
    defs = {},
    // any: the vm sandbox fills this in
    context: Record<string, any> = {
      CP,
      customLibrary: library,
      customs: [],
      defs,
      DS: {
        disk: true,
        putPacks: async () => {
          throw Error('Disk full');
        },
      },
      populatePacks() {},
      renderPackControls() {},
      renderCustomLibrary() {},
      renderPlugins() {},
      catalogue() {},
    };
  vm.runInNewContext(functionSource(source('app.ts'), 'saveRoutedDefinition'), context);
  const d = R.definition(R.settings(), { type: 'straight', lengthMm: 500 });
  await assert.rejects(() => context.saveRoutedDefinition(d, false, 'new', 'Bench sections'), /Disk full/);
  assert.equal(context.customLibrary, library);
  assert.equal(Object.keys(defs).length, 0);
});
interface SavedSection {
  definition: SF.PieceDefinition;
  packId: string;
  packName: string;
}
// any: `args` come out of the vm sandbox (whatever the editor passes on to saveDefinition)
function saveForm(write?: (saved: SavedSection, ...args: any[]) => Promise<unknown>) {
  const controls = [{ disabled: false }, { disabled: false }],
    // any: the vm sandbox fills this in (onsubmit, inert)
    form: Record<string, any> = {
      elements: { turn: { value: 'right' }, savePack: { value: 'new' }, newPackName: { value: 'Bench sections' } },
      querySelectorAll: () => controls,
    },
    error = { textContent: '' },
    calls: Record<string, number> = { save: 0, add: 0, close: 0 },
    saved = {
      definition: F.validateDefinition(R.definition(R.settings(), { type: 'straight', lengthMm: 500 }, 'custom:saved')),
      packId: 'custom-pack-saved',
      packName: 'Bench sections',
    },
    // any: the vm sandbox fills this in
    context: Record<string, any> = {
      saving: false,
      editing: null,
      bridge: null,
      lastSavedPack: null,
      draft: saved.definition,
      sectionPreview() {},
      F,
      C,
      location: { hash: '#routed' },
      h: {
        get: () => ({ items: [] as SF.PlacedPiece[], defs: {} }),
        // any: called from the vm sandbox
        saveDefinition: async (...args: any[]) => {
          calls.save++;
          return write ? write(saved, ...args) : saved;
        },
        choosePack() {},
        message() {},
        add() {
          calls.add++;
          return true;
        },
      },
      $: (id: string) =>
        id === 'routed-section-form' ? form : id === 'routed-section-dialog' ? { close: () => calls.close++ } : error,
    },
    app = source('routed-editor.ts'),
    start = app.indexOf("$('routed-section-form').onsubmit = async"),
    end = app.indexOf("for (const id of ['routed-add-section'", start);
  vm.runInNewContext(app.slice(start, end), context);
  return {
    form,
    controls,
    error,
    calls,
    context,
    event: (saveOnly: boolean) => ({
      preventDefault() {},
      submitter: { id: saveOnly ? 'routed-section-save' : 'routed-section-apply' },
    }),
  };
}
test('Save to pack persists a reusable section without placing it in the layout', async () => {
  const e = saveForm();
  await e.form.onsubmit(e.event(true));
  assert.equal(e.calls.save, 1);
  assert.equal(e.calls.add, 0);
  assert.equal(e.calls.close, 1);
  assert.equal(e.context.lastSavedPack, 'custom-pack-saved');
  assert.ok(e.controls.every(c => !c.disabled));
});
test('Adding a new section inside a saved routed pack inherits its profile without requiring a source piece', () => {
  const app = source('routed-editor.ts'),
    start = app.indexOf(' function openSection('),
    end = app.indexOf(' function sectionPreview()', start),
    fields = Object.fromEntries(
      ['foldOverride', 'constructionMode', 'sectionName', 'shape', 'lengthMm', 'slotRadiusMm', 'angleDeg', 'turn'].map(
        key => [key, { value: '' }]
      )
    ),
    nodes = new Map(),
    s = R.settings({ ...R.defaults, laneCount: 4, laneSpacingMm: 90 });
  for (const id of [
    'routed-section-profile',
    'routed-section-title',
    'routed-section-apply',
    'routed-save-note',
    'routed-section-form',
    'routed-section-dialog',
  ])
    nodes.set(id, {
      textContent: '',
      dataset: {},
      showModal() {
        this.open = true;
      },
    });
  nodes.get('routed-section-form').elements = fields;
  let preferred;
  // any: the vm sandbox fills this in
  const context: Record<string, any> = {
    F,
    R,
    editing: null,
    bridge: null,
    autoName: false,
    h: { get: () => ({ routed: R.workspace(), defs: {} }) },
    $: (id: string) => nodes.get(id),
    saveChoices: (id: string) => (preferred = id),
    squeezeOpen() {},
    sectionPreview() {},
    curveEditor: { open() {} },
  };
  vm.runInNewContext(app.slice(start, end), context);
  context.openSection(null, null, { packId: 'custom-pack-bench', profile: s });
  assert.equal(preferred, 'custom-pack-bench');
  assert.equal(JSON.parse(nodes.get('routed-section-form').dataset.profile).laneCount, 4);
  assert.equal(fields.turn.value, 'right');
  assert.equal(nodes.get('routed-section-dialog').open, true);
});
test('A pack storage failure leaves the section editor and measurements available', async () => {
  const e = saveForm(async () => {
    throw Error('Disk full');
  });
  await e.form.onsubmit(e.event(false));
  assert.equal(e.calls.add, 0);
  assert.equal(e.calls.close, 0);
  assert.match(e.error.textContent, /Disk full/);
  assert.equal(e.form.elements.newPackName.value, 'Bench sections');
  assert.equal(e.context.saving, false);
  assert.ok(e.controls.every(c => !c.disabled));
});
test('Repeated submit during a pending pack save adds exactly one saved section', async () => {
  let finish: (value?: unknown) => void;
  const pending = new Promise(resolve => (finish = resolve)),
    e = saveForm(async saved => {
      await pending;
      return saved;
    }),
    first = e.form.onsubmit(e.event(false));
  await e.form.onsubmit(e.event(false));
  assert.equal(e.calls.save, 1);
  assert.equal(e.context.saving, true);
  assert.equal(e.form.inert, true);
  finish!();
  await first;
  assert.equal(e.calls.add, 1);
  assert.equal(e.calls.close, 1);
  assert.equal(e.context.saving, false);
  assert.equal(e.form.inert, false);
});

interface ClosingModel {
  items: SF.PlacedPiece[];
  defs: SF.Definitions;
}
function closingForm(replace = false, write?: (model: ClosingModel) => Promise<void>) {
  const clean = F.validateLayout(
      require('../integration/slotforge-timing/routed-examples/closed-routed-oval.slotforge.json')
    ),
    model: ClosingModel = { items: clean.pieces.slice(1), defs: { ...clean.definitions } },
    id = replace ? model.items[0].id : null,
    connection = C.closeLoopDraft(model.items, model.defs, id);
  const e = saveForm(async (saved, draft) => {
    if (write) await write(model);
    return { ...saved, definition: F.validateDefinition({ ...draft, id: 'custom:closure' }) };
  });
  Object.assign(e.context, {
    bridge: connection,
    editing: id,
    draft: F.validateDefinition(
      R.definition(
        connection.settings,
        { type: 'routed-spline', controlPointsMm: connection.controlPointsMm },
        'routed:preview'
      )
    ),
  });
  e.form.elements.turn.value = connection.pose.flip ? 'left' : 'right';
  e.context.h.get = () => model;
  e.calls.commit = 0;
  e.context.h.commit = (result: { items: SF.PlacedPiece[]; definitions: SF.Definitions }) => {
    e.calls.commit++;
    model.items = result.items;
    model.defs = result.definitions;
  };
  return { ...e, model };
}
test('Closing form adds and saves a section, or reshapes without writing a reusable pack', async () => {
  for (const replace of [false, true]) {
    const e = closingForm(replace),
      count = e.model.items.length;
    await e.form.onsubmit(e.event(false));
    assert.equal(e.error.textContent, '');
    assert.equal(e.calls.commit, 1);
    assert.equal(e.calls.save, replace ? 0 : 1);
    assert.equal(e.calls.add, 0);
    assert.equal(e.model.items.length, count + (replace ? 0 : 1));
    assert.equal(I.network(e.model.items, e.model.defs).closed, true);
    assert.equal(e.calls.close, 1);
  }
});
test('Closing form Save to pack does not close or change the current layout', async () => {
  for (const replace of [false, true]) {
    const e = closingForm(replace),
      before = structuredClone(e.model);
    await e.form.onsubmit(e.event(true));
    assert.equal(e.calls.save, 1);
    assert.equal(e.calls.commit, 0);
    assert.equal(e.calls.add, 0);
    assert.deepEqual(e.model, before);
  }
});
test('Closing form retains the open layout on disk failure or a layout change during saving', async () => {
  const failed = closingForm(false, async () => {
      throw Error('Disk full');
    }),
    before = structuredClone(failed.model);
  await failed.form.onsubmit(failed.event(false));
  assert.match(failed.error.textContent, /Disk full/);
  assert.equal(failed.calls.commit, 0);
  assert.equal(failed.calls.close, 0);
  assert.deepEqual(failed.model, before);
  const stale = closingForm(false, async model => {
    model.items = model.items.map((p, i) => (i ? p : { ...p, x: p.x + 10 }));
  });
  await stale.form.onsubmit(stale.event(false));
  assert.match(stale.error.textContent, /layout changed/);
  assert.equal(stale.calls.commit, 0);
  assert.equal(stale.calls.close, 0);
  assert.equal(stale.context.saving, false);
});

test('Closing preview locks endpoints and directions while keeping the handles editable', () => {
  const e = editor(),
    shape = e.api.read();
  e.api.open(shape, R.settings(), true);
  e.api.render(R.definition(R.settings(), shape));
  for (const key of ['startDirection', 'endDirection', 'endX', 'endY']) assert.equal(e.controls[key].readOnly, true);
  assert.equal(e.controls.lockTangents.disabled, true);
  assert.match(e.nodes.get('routed-handle-help').textContent, /stay fixed/);
  const before = e.api.read().controlPointsMm;
  e.svg.events.keydown({
    key: 'ArrowRight',
    shiftKey: true,
    target: { dataset: { handle: '3' } },
    preventDefault() {},
  });
  assert.deepEqual(e.api.read().controlPointsMm, before);
  e.svg.events.keydown({
    key: 'ArrowRight',
    shiftKey: true,
    target: { dataset: { handle: '1' } },
    preventDefault() {},
  });
  assert.notDeepEqual(e.api.read().controlPointsMm[1], before[1]);
  assert.deepEqual(e.api.read().controlPointsMm[3], before[3]);
  e.api.open(shape, R.settings(), false);
  assert.equal(e.controls.endX.readOnly, false);
  assert.match(e.nodes.get('routed-handle-help').textContent, /square moves/);
});
test('The Track Pack Library reads disk packs without depending on browser storage', async () => {
  class Element {
    declare textContent: string;
    declare children: Element[];
    constructor() {
      this.children = [];
      this.textContent = '';
    }
    append(...v: Element[]) {
      this.children.push(...v);
    }
    replaceChildren(...v: Element[]) {
      this.children = v;
    }
  }
  const host = new Element(),
    events: Record<string, () => void> = {},
    workspace = {
      disk: true,
      error: '',
      init: async () => {},
      packs: {
        format: 'slotforge.custom-library',
        version: 2,
        packs: [{ id: 'custom-pack-routed', name: 'Disk routed sections', inLibrary: true, pieces: [{}] }],
      },
    },
    context = {
      window: { LocalWorkspace: workspace, addEventListener: (k: string, v: unknown) => (events[k] = v as () => void) },
      document: { getElementById: () => host, createElement: () => new Element() },
      localStorage: {
        getItem: () => {
          throw Error('Browser storage blocked');
        },
      },
      encodeURIComponent,
      JSON,
      Promise,
    };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../track-packs/custom-library.js'), 'utf8'), context);
  await new Promise(setImmediate);
  assert.equal(host.children[0].children[0].textContent, 'Disk routed sections');
  workspace.packs.version = 3;
  events.focus();
  await new Promise(setImmediate);
  assert.equal(host.children[0].children[0].textContent, 'Disk routed sections');
  workspace.error = 'Disk unavailable';
  events.focus();
  await new Promise(setImmediate);
  assert.match(host.children[0].textContent, /could not be read/);
});
test('Changing a direction rotates its handle while preserving handle length', () => {
  const e = editor(),
    before = e.api.read().controlPointsMm,
    h = Math.hypot(...before[1]);
  e.controls.startDirection.value = '90';
  const after = e.api.read().controlPointsMm;
  close(Math.hypot(...after[1]), h);
  close(after[1][0], 0);
  close(after[1][1], h);
});
test('Arrow keys follow screen directions on mirrored curves', () => {
  const e = editor();
  e.controls.turn.value = 'left';
  const before = Number(e.controls.endY.value);
  e.svg.events.keydown({ key: 'ArrowUp', shiftKey: false, target: { dataset: { handle: '3' } }, preventDefault() {} });
  close(Number(e.controls.endY.value), before + 1);
});
test('A cancelled pointer gesture restores the pre-drag handle values', () => {
  const e = editor(),
    before = e.controls.handle1X.value;
  e.svg.events.pointerdown({ button: 0, pointerId: 7, target: { dataset: { handle: '1' } }, preventDefault() {} });
  e.svg.events.pointermove({ pointerId: 7, clientX: 400, clientY: 0 });
  assert.notEqual(e.controls.handle1X.value, before);
  e.svg.events.pointercancel({ pointerId: 7 });
  assert.equal(e.controls.handle1X.value, before);
});
test('Losing window focus cancels a curve gesture without retaining partial edits', () => {
  const e = editor(),
    before = e.controls.handle1X.value;
  e.svg.events.pointerdown({ button: 0, pointerId: 9, target: { dataset: { handle: '1' } }, preventDefault() {} });
  e.svg.events.pointermove({ pointerId: 9, clientX: 450, clientY: 40 });
  e.windowEvents.get('blur')();
  assert.equal(e.controls.handle1X.value, before);
});
test('Ending a canvas gesture recalculates routed checks after clearing interaction state', () => {
  const app = source('app.ts'),
    start = app.indexOf('function finishDrag('),
    end = app.indexOf("$('canvas').addEventListener('pointerup'", start),
    reports: unknown[] = [],
    context = {
      drag: { type: 'piece', moved: true, pointerId: 1, snapshot: 'before' },
      history: [] as unknown[],
      future: [] as unknown[],
      selectedIds: new Set(['piece']),
      refresh() {},
      replaceGroup() {},
      flushMove() {},
      routedUI: { render: () => reports.push(context.drag) },
      $: () => ({ hasPointerCapture: () => false, textContent: '' }),
    };
  vm.runInNewContext(app.slice(start, end) + ';finishDrag();', context);
  assert.deepEqual(reports, [null]);
  assert.equal(context.history.length, 1);
});
test('A full layout rejects adding a section before checkpointing or discarding editor input', () => {
  const add = functionSource(source('app.ts'), 'add'),
    // any: the vm sandbox fills this in
    context: Record<string, any> = {
      items: Array(500),
      mirrorNew: false,
      CP: { preferredFlip: () => false },
      say() {},
    };
  vm.runInNewContext(add + ';result=add({});', context);
  assert.equal(context.result, false);
});
test('Large portable JSON omits only regenerable geometry and round-trips all source and timing data', () => {
  const X: typeof import('./track-exports.ts') = require('./track-exports.ts'),
    raw = structuredClone(
      require('../integration/slotforge-timing/routed-examples/closed-flowing-track.slotforge.json')
    ),
    before = I.prepare(raw),
    compact = X.portableJSON(raw, 32768),
    parsed = JSON.parse(compact.text);
  assert.equal(compact.geometryIncluded, false);
  assert.ok(compact.bytes <= 32768);
  assert.equal(parsed.preparedGeometry, undefined);
  assert.deepEqual(I.prepare(parsed), before);
  assert.deepEqual(raw, before);
  assert.throws(() => X.portableJSON(raw, 100), /import size limit/);
  assert.equal(X.portableJSON(raw).geometryIncluded, true);
});
test('CAD metadata remains available when the default drawing exceeds the vertex budget', () => {
  const s = R.settings({ ...R.defaults, laneCount: 1 }),
    d = R.definition(s, {
      type: 'routed-spline',
      controlPointsMm: [
        [0, 0],
        [10000, 0],
        [0, 10000],
        [10000, 10000],
      ],
    }),
    pieces = Array.from({ length: 500 }, (_, i) => ({
      ...F.pose(d),
      id: 'budget-' + i,
      x: (i % 25) * 12000,
      y: Math.floor(i / 25) * 12000,
    })),
    raw = { format: 'slotforge.layout', version: 1, title: 'Large CAD drawing', definitions: [d], pieces };
  assert.throws(() => CAD.build(raw), /million vertices/);
  const info = CAD.info(raw);
  assert.equal(info.routedSections, 500);
  assert.equal(info.title, raw.title);
  const slots = CAD.build(raw, { slots: true, slotEdges: false, conductors: false, surfaces: false, table: false });
  assert.ok(slots.paths.length > 0);
});
