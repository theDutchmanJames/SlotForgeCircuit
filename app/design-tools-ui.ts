import * as DesignTools from './design-tools.ts';
import * as Forge from './core.ts';
import * as Space from './space.ts';
import type { DesignIssue, GapSuggestion } from './design-tools.ts';
import type { PlanningData } from './planning-data.ts';
import type { SpaceGuide } from './core.ts';

/** A change the planning tools make to the layout; the editor checks it before keeping it. */
export interface DesignChange {
  items?: SF.PlacedPiece[];
  definitions?: SF.Definitions;
  planning?: PlanningData;
  /** The change may lock or unlock pieces. */
  allowLocks?: boolean;
}
/** What the reference-image window reads and changes (the builder, or the FreeForm editor). */
export interface ReferenceAccess {
  get(): { planning: PlanningData };
  commit(change: { planning: PlanningData }): void;
}
/** What the planning tools need from the Track Builder (app.ts). */
export interface DesignToolsHost {
  /** get(true) is for drawing only and leaves out the change token. */
  get(drawing?: boolean): {
    items: SF.PlacedPiece[];
    defs: SF.Definitions;
    selected: string[];
    planning: PlanningData;
    table: SpaceGuide | null;
    /** The Tune profile's car (PreviewCar.dimensions reads it). */
    car: unknown;
    packs: { pieces: SF.PieceDefinition[] }[];
    /** Identifies the layout a preview was made from. */
    token?: string;
  };
  /** Keeps a change; with a token, only if the layout has not changed since. */
  commit(change: DesignChange, token?: string): void;
  message(text: string, error?: boolean): void;
  focus(target: { point?: number[]; pieceIds?: string[] }): void;
  render(): void;
  convert(): void;
  download(name: string, text: string): void;
  /** The drawing point under the pointer. */
  world(e: MouseEvent): number[];
  /** How many of each piece the user owns, by inventory key: their stock in Track Packs. */
  owned(): Record<string, number>;
  /** Sets how many of one piece the user owns, for every track. */
  setOwned(key: string, count: number): void;
}

const F = Forge,
  T = DesignTools,
  $ = <K extends string>(id: K) => document.getElementById(id) as SF.ById<K>,
  node = <K extends keyof HTMLElementTagNameMap>(tag: K, text?: string | null, cls?: string) => {
    const e = document.createElement(tag);
    if (text) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
function init(h: DesignToolsHost) {
  const section = node('section', null, 'inspector-section');
  const folder = node('details', null, 'inspector-folder');
  folder.id = 'planning-tools';
  folder.append(node('summary', 'Planning tools'));
  const content = node('div', null, 'planning-tools-content');
  folder.append(content);
  section.append(folder);
  $('inspector-selection').after(section);
  const action = (name: string, fn: () => unknown, host: Element = content) => {
    const b = node('button', name, 'btn small');
    // The confirming action of a planning window is its main button; the tool list itself has none.
    if (host !== content && /^(Apply|Save|Add this|Download)/.test(name)) b.classList.add('primary');
    b.type = 'button';
    b.onclick = async () => {
      try {
        await fn();
      } catch (e) {
        if (dialog?.open) {
          let note = dialog.querySelector('[role=alert]');
          if (!note) {
            note = node('p');
            note.setAttribute('role', 'alert');
            dialog.append(note);
          }
          note.textContent = (e as Error).message;
        }
        h.message((e as Error).message, true);
      }
    };
    host.append(b);
    return b;
  };
  // 'points': click two points. 'pieces': click two pieces; the closest ends are measured.
  let measuring: false | 'points' | 'pieces' = false,
    first: number[] | null = null,
    firstPiece: string | null = null,
    focusPoint: number[] | null = null,
    curvature = false,
    envelope = false,
    driftMm = 0;
  function startMeasuring(mode: 'points' | 'pieces') {
    measuring = measuring === mode ? false : mode;
    first = null;
    firstPiece = null;
    measureButton.setAttribute('aria-pressed', String(measuring === 'points'));
    piecesButton.setAttribute('aria-pressed', String(measuring === 'pieces'));
    h.message(
      measuring === 'points'
        ? 'Click two points on the canvas. Escape cancels.'
        : measuring === 'pieces'
          ? 'Click two pieces: the closest ends are measured, centre to centre. Escape cancels.'
          : 'Measurement cancelled.'
    );
  }
  function stopMeasuring(message?: string) {
    measuring = false;
    first = null;
    firstPiece = null;
    measureButton.setAttribute('aria-pressed', 'false');
    piecesButton.setAttribute('aria-pressed', 'false');
    if (message) h.message(message);
  }
  const measureButton = action('Measure distance / angle', () => startMeasuring('points'));
  measureButton.id = 'measure-tool';
  const piecesButton = action('Measure between two pieces', () => startMeasuring('pieces'));
  piecesButton.id = 'measure-pieces-tool';
  action('Delete last measurement', deleteLastMeasurement).id = 'delete-last-measurement';
  action('Saved measurements…', measurements);
  action('Reference image…', reference);
  action('Fit track in my space…', fitSpace);
  action('Find problems…', problems);
  action('Owned pieces / shopping list…', inventory);
  action('Curvature colours', () => {
    curvature = !curvature;
    h.render();
  }).id = 'curvature-tool';
  action('Car clearance envelope…', carEnvelope);
  action('Gap assistant…', gap);
  action('Convert routed layout to FreeForm…', () => h.convert());
  content.append(
    node(
      'p',
      'For continuous spacing and smooth joins on routed sections, convert the layout to FreeForm first. Conversion has a preview and can be undone.',
      'fine'
    )
  );
  const legend = node(
    'p',
    'Slot radius: red <150 · orange <300 · yellow <600 · green <1,200 · blue ≥1,200 mm. Straight slots are blue.',
    'fine'
  );
  legend.hidden = true;
  content.append(legend);
  const selectionFolder = node('details', null, 'selection-tools');
  selectionFolder.append(node('summary', 'Group, lock, replace & ramp'));
  const selectionHost = node('div', null, 'planning-tools-content');
  selectionFolder.append(selectionHost);
  document.querySelector('.inspector-actions')!.after(selectionFolder);
  action(
    'Group',
    () => {
      const s = h.get();
      h.commit({ items: T.group(s.items, s.defs ? T.expanded(s.items, s.selected) : s.selected) });
    },
    selectionHost
  ).id = 'group-pieces';
  action(
    'Ungroup',
    () => {
      const s = h.get();
      h.commit({ items: T.group(s.items, T.expanded(s.items, s.selected), true) });
    },
    selectionHost
  );
  action(
    'Lock / Unlock',
    () => {
      const s = h.get(),
        ids = T.expanded(s.items, s.selected),
        lock = !s.items.filter(p => ids.includes(p.id)).every(p => p.locked);
      // Unlocking writes locked: false; the editor's check (validateLayout) leaves it out.
      h.commit({
        items: s.items.map(p => (ids.includes(p.id) ? ({ ...p, locked: lock } as SF.PlacedPiece) : p)),
        allowLocks: true,
      });
    },
    selectionHost
  ).id = 'lock-pieces';
  action('Replace piece…', replacement, selectionHost);
  action('Ramp across selection…', ramp, selectionHost);
  const dialog = node('dialog');
  dialog.id = 'design-tool-dialog';
  dialog.className = 'design-tool-dialog';
  document.body.append(dialog);
  function open(title: string) {
    dialog.replaceChildren();
    const top = node('div', null, 'dialog-heading');
    top.append(node('h2', title));
    action('×', () => dialog.close(), top);
    dialog.append(top);
    const body = node('div', null, 'design-tool-body');
    dialog.append(body);
    dialog.showModal();
    return body;
  }

  // An input of `type`, or a select; both are typed as inputs (a select has a value too).
  function field(host: Element, label: string, type = 'number', value: string | number = '') {
    const lab = node('label', label, 'field'),
      input = node(type === 'select' ? 'select' : 'input') as HTMLInputElement;
    if (type !== 'select') input.type = type;
    input.value = value as string; // the field shows a number as text
    lab.append(input);
    host.append(lab);
    return input;
  }
  function options(select: Element, values: (readonly [value: string | number, label: string])[]) {
    for (const [value, label] of values) {
      const o = node('option', label);
      o.value = value as string; // an option's value is text
      select.append(o);
    }
  }
  function result(body: Element) {
    const p = node('p', '', 'fine');
    p.setAttribute('role', 'status');
    body.append(p);
    return p;
  }
  function savePlanning(next: PlanningData) {
    h.commit({ planning: F.Planning.validate(next) });
  }
  function deleteLastMeasurement() {
    const next = clone(h.get().planning);
    if (!next.measurements.length) return h.message('There are no measurements to delete.');
    next.measurements.pop();
    savePlanning(next);
    h.message('Last measurement deleted. Undo brings it back.');
  }
  /** Clears the red ring that Find problems draws; true if there was one. */
  function clearFocus() {
    if (!focusPoint) return false;
    focusPoint = null;
    h.render();
    return true;
  }
  function measurements() {
    const body = open('Saved measurements'),
      s = h.get();
    body.append(
      node('p', 'Measurements are fixed drawing coordinates. Check “PDF” to include a dimension in the report.', 'fine')
    );
    for (const m of s.planning.measurements) {
      const row = node('div', null, 'tool-row');
      body.append(row);
      const q = F.Planning.measurement(m);
      row.append(node('span', `${m.label || 'Distance'}: ${q.lengthMm.toFixed(1)} mm · ${q.angleDeg.toFixed(1)}°`));
      const label = field(row, 'Label', 'text', m.label),
        print = field(row, 'PDF', 'checkbox');
      print.checked = m.print;
      action(
        'Save',
        () => {
          const next = clone(h.get().planning),
            p = next.measurements.find(p => p.id === m.id);
          if (!p) return;
          p.label = label.value;
          p.print = print.checked;
          savePlanning(next);
        },
        row
      );
      action(
        'Find',
        () => {
          dialog.close();
          h.focus({ point: m.a });
        },
        row
      );
      action(
        'Delete',
        () => {
          const next = clone(h.get().planning);
          next.measurements = next.measurements.filter(p => p.id !== m.id);
          savePlanning(next);
          measurements();
        },
        row
      );
    }
    if (!s.planning.measurements.length)
      body.append(node('p', 'Choose Measure distance / angle, then click two points.'));
  }
  async function reference(access: ReferenceAccess = h) {
    const body = open('Calibrated reference image'),
      s = access.get();
    const saveReference = (next: PlanningData) => access.commit({ planning: F.Planning.validate(next) });
    let loading = 0;
    let image: string | null | undefined = s.planning.reference?.image,
      ratio = s.planning.reference ? s.planning.reference.heightMm / s.planning.reference.widthMm : 1;
    body.append(
      node(
        'p',
        'Import a photo or floor plan. Calibrate its full image width, or measure a known feature in pixels. The image is locked behind the track. It is saved with the design but excluded from PDF/CAD.',
        'fine'
      )
    );
    const file = field(body, 'Image (PNG or JPEG)', 'file');
    file.accept = 'image/png,image/jpeg';
    const preview = node('canvas');
    preview.width = 500;
    preview.height = 280;
    preview.style.width = 'auto';
    preview.style.maxWidth = '100%';
    preview.style.height = 'auto';
    preview.style.maxHeight = '280px';
    preview.style.alignSelf = 'center';
    body.append(preview);
    let pixels: HTMLCanvasElement | null = null,
      pick: SF.Point[] = [];
    const note = result(body),
      known = field(body, 'Known distance between two clicked image points · mm', 'number', 1000),
      width = field(body, 'Full image width · mm', 'number', s.planning.reference?.widthMm || 3000),
      x = field(body, 'X · mm', 'number', s.planning.reference?.x || 0),
      y = field(body, 'Y · mm', 'number', s.planning.reference?.y || 0),
      angle = field(body, 'Rotation · degrees', 'number', s.planning.reference?.angle || 0),
      opacity = field(body, 'Opacity · 0.05–1', 'number', s.planning.reference?.opacity || 0.35);
    opacity.step = String(0.05); // the step attribute is text
    async function load(data: string) {
      const token = ++loading,
        img = new Image();
      img.src = data;
      await img.decode();
      if (token !== loading || !dialog.open || !body.isConnected) return;
      ratio = img.height / img.width;
      const canvas = document.createElement('canvas'),
        scale = Math.min(1, 1400 / Math.max(img.width, img.height));
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      image = canvas.toDataURL('image/jpeg', 0.85);
      pixels = canvas;
      preview.height = Math.max(1, Math.round(preview.width * ratio));
      preview.getContext('2d')!.drawImage(canvas, 0, 0, preview.width, preview.height);
      pick = [];
      note.textContent = 'Click two points on a known feature to calibrate, or enter the full image width.';
    }
    file.onchange = async () => {
      try {
        const f = file.files![0];
        if (!f) return;
        if (f.size > 20000000) throw Error('Choose an image smaller than 20 MB.');
        image = null;
        pixels = null;
        note.textContent = 'Loading image…';
        const url = URL.createObjectURL(f);
        try {
          await load(url);
        } finally {
          URL.revokeObjectURL(url);
        }
      } catch (e) {
        note.textContent = (e as Error).message;
      }
    };
    if (image) load(image).catch(e => (note.textContent = e.message));
    function calibrate() {
      if (!pixels) return;
      const ctx = preview.getContext('2d')!;
      ctx.clearRect(0, 0, preview.width, preview.height);
      ctx.drawImage(pixels, 0, 0, preview.width, preview.height);
      ctx.fillStyle = '#ed4149';
      for (const p of pick) {
        ctx.beginPath();
        ctx.arc(p[0], p[1], 4, 0, Math.PI * 2);
        ctx.fill();
      }
      if (pick.length === 2) {
        const px = F.dist(pick[0], pick[1]);
        if (px < 1 || !Number.isFinite(+known.value) || +known.value <= 0) {
          note.textContent = 'Choose distinct points and a positive real distance.';
          return;
        }
        width.value = ((+known.value / px) * preview.width).toFixed(2);
        note.textContent = 'Calibrated from ' + +known.value + ' mm. Apply to retain this size.';
      } else note.textContent = 'First point marked. Click the other end of the known distance.';
    }
    known.oninput = calibrate;
    preview.onclick = e => {
      if (!pixels) return;
      const b = preview.getBoundingClientRect();
      if (pick.length === 2) pick = [];
      pick.push([((e.clientX - b.left) / b.width) * preview.width, ((e.clientY - b.top) / b.height) * preview.height]);
      calibrate();
    };
    action(
      'Apply image',
      () => {
        if (!image) throw Error('Choose an image first.');
        const next = clone(access.get().planning);
        next.reference = {
          image,
          x: +x.value,
          y: +y.value,
          widthMm: +width.value,
          heightMm: +width.value * ratio,
          angle: +angle.value,
          opacity: +opacity.value,
          visible: true,
        };
        saveReference(next);
        dialog.close();
      },
      body
    );
    action(
      'Show / hide',
      () => {
        const next = clone(access.get().planning);
        if (next.reference) {
          next.reference.visible = !next.reference.visible;
          saveReference(next);
        }
      },
      body
    );
    action(
      'Remove image',
      () => {
        const next = clone(access.get().planning);
        delete next.reference;
        saveReference(next);
        dialog.close();
      },
      body
    );
  }
  function locate(issue: DesignIssue) {
    focusPoint = issue.point || null;
    dialog.close();
    h.focus(issue);
    if (focusPoint) h.message('The red ring marks the problem. Click the canvas or press Esc to clear it.');
  }
  function problems() {
    const s = h.get(),
      body = open('Find problems'),
      list = T.issues(s.items, s.defs, s.table, F.PreviewCar.dimensions(s.car));
    body.append(
      node('p', 'Click a check to find its location. Checks without a unique point frame the affected pieces.', 'fine')
    );
    for (const issue of list) action(issue.message, () => locate(issue), body);
    if (!list.length) body.append(node('p', 'No issues found by the current checks.'));
  }
  /** Finds a place for the whole track in the space guide or on the table, and moves it there. */
  async function fitSpace() {
    const s = h.get(),
      body = open('Fit track in my space');
    if (!s.items.length) return void body.append(node('p', 'Add some track pieces first.'));
    const room = Space.smallestRoom(s.items, s.defs)!,
      size = (a: number, b: number) => `${Math.ceil(a - 0.01)} × ${Math.ceil(b - 0.01)} mm`,
      now = F.bounds(s.items, s.defs);
    body.append(
      node(
        'p',
        `As it lies now the track needs ${size(now[2], now[3])}.` +
          (room.lengthMm * room.widthMm < now[2] * now[3] * 0.995
            ? ` Turned by ${Math.round(room.angle)}° it fits a smaller room: ${size(room.lengthMm, room.widthMm)}.`
            : ' No other angle needs less room.')
      )
    );
    if (!s.table)
      return void body.append(
        node('p', 'To find a place for it, set your room or table first with Space guide above the track.', 'fine')
      );
    if (s.items.some(p => p.locked))
      return void body.append(node('p', 'Some pieces are locked. Unlock them to move the track.'));
    const note = result(body);
    note.textContent = 'Looking for a place…';
    await new Promise(done => setTimeout(done, 20));
    const what = s.table.kind === 'table' ? 'table' : 'space',
      place = Space.findPlace(s.items, s.defs, s.table);
    if (!place) {
      const over = Space.sticksOut(s.items, s.defs, s.table);
      note.textContent =
        `No place found on your ${what}, at any angle.` +
        (over?.length ? ` Where it is now, it sticks out by up to ${Math.round(over[0].overMm)} mm.` : '') +
        ' Take out a straight or make the space larger.';
      return;
    }
    const turn = Math.round(place.angle * 4) / 4;
    note.textContent = `It fits${turn ? `, turned by ${turn}°` : ' without turning it'}, with ${Math.floor(place.spareMm)} mm to spare all round.`;
    const next = Space.moved(s.items, place),
      planning = clone(s.planning);
    for (const m of planning.measurements) {
      m.a = next.point(m.a) as typeof m.a;
      m.b = next.point(m.b) as typeof m.b;
    }
    preview(body, { items: next.items, definitions: s.defs }, s.table);
    action(
      'Apply: move the track',
      () => {
        h.commit({ items: next.items, planning }, s.token);
        dialog.close();
        h.message('The track is moved into your ' + what + '.');
      },
      body
    );
  }
  function inventory() {
    const body = open('Owned pieces & shopping list'),
      s = h.get(),
      rows = T.inventory(s.items, s.defs, h.owned());
    body.append(node('p', 'Owned quantities are your stock in Track Packs, shared by every track.', 'fine'));
    for (const row of rows) {
      const line = node('div', null, 'tool-row');
      body.append(line);
      action(
        row.name,
        () => {
          dialog.close();
          h.focus({ pieceIds: row.pieceIds });
        },
        line
      );
      line.append(node('span', 'Used: ' + row.used));
      const owned = field(line, 'Owned', 'number', row.owned);
      // The attributes are text.
      owned.min = String(0);
      owned.step = String(1);
      const missing = node('span', 'Missing: ' + row.missing);
      line.append(missing);
      owned.onchange = () => {
        try {
          h.setOwned(row.key, Number(owned.value));
          missing.textContent = 'Missing: ' + Math.max(0, row.used - Number(owned.value));
        } catch (e) {
          h.message((e as Error).message, true);
        }
      };
    }
    action(
      'Download shopping CSV',
      () => h.download('Shopping-list.csv', T.shoppingCSV(T.inventory(h.get().items, h.get().defs, h.owned()))),
      body
    );
  }
  function preview(
    body: Element,
    proposal: { items: SF.PlacedPiece[]; definitions: SF.Definitions },
    table: SpaceGuide | null = null
  ) {
    let svg = body.querySelector('.tool-preview');
    if (!svg) {
      svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.classList.add('tool-preview');
      body.append(svg);
    }
    const b = table
      ? [table.x, table.y, table.lengthMm, table.widthMm]
      : F.bounds(proposal.items, proposal.definitions);
    svg.setAttribute('viewBox', [b[0] - 50, b[1] - 50, b[2] + 100, b[3] + 100].join(' '));
    svg.innerHTML =
      (table ? `<path d="${F.Routed.Table.path(table)}" class="tool-preview-space"/>` : '') +
      proposal.items
        .map(
          p =>
            `<g transform="translate(${p.x} ${p.y}) rotate(${p.angle}) scale(1 ${p.flip ? -1 : 1})">${F.drawBody(proposal.definitions[p.definitionId])}</g>`
        )
        .join('');
  }
  function replacement() {
    const s = h.get();
    if (s.selected.length !== 1) throw Error('Select one road piece.');
    T.editable(s.items, s.selected);
    const body = open('Replace selected piece'),
      choice = field(body, 'Replacement', 'select'),
      end = field(body, 'Keep connection', 'select');
    options(end, [
      [0, 'End A'],
      [1, 'End B'],
    ]);
    const candidates = s.packs.flatMap(p => p.pieces).filter(d => d.geometry?.connectors.length === 2);
    options(
      choice,
      candidates.map(d => [d.id, d.pack + ' — ' + d.name] as const)
    );
    let proposed: ReturnType<typeof T.replace> | null = null;
    const message = result(body),
      run = () => {
        try {
          proposed = T.replace(
            s.items,
            s.defs,
            s.selected[0],
            candidates.find(d => d.id === choice.value),
            +end.value
          );
          message.textContent =
            'Other end moves ' +
            proposed.gapMm.toFixed(1) +
            ' mm; direction changes ' +
            proposed.angleDeg.toFixed(1) +
            '°. Neighbours stay in place.';
          preview(body, proposed);
        } catch (e) {
          proposed = null;
          message.textContent = (e as Error).message;
        }
      };
    choice.onchange = end.onchange = run;
    run();
    action(
      'Apply replacement',
      () => {
        if (!proposed) throw Error('Choose a compatible replacement.');
        h.commit(proposed, s.token);
        dialog.close();
      },
      body
    );
  }
  /** The pieces of a suggestion in order, the same ones together: "2 × Standard straight + R1 / 30° curve". */
  function pieceList(found: GapSuggestion) {
    const runs: { name: string; n: number }[] = [];
    for (const p of found.items) {
      const name = found.definitions[p.definitionId].name;
      if (runs.at(-1)?.name === name) runs.at(-1)!.n++;
      else runs.push({ name, n: 1 });
    }
    return runs.map(r => (r.n > 1 ? r.n + ' × ' : '') + r.name).join(' + ');
  }
  function gap() {
    const s = h.get(),
      body = open('Gap assistant'),
      ports = F.connections(s.items, s.defs).open;
    if (ports.length < 2) {
      body.append(node('p', 'At least two open road ends are needed.'));
      return;
    }
    const a = field(body, 'From open end', 'select'),
      b = field(body, 'To open end', 'select'),
      choices = ports.map(
        (p, i) =>
          [
            i,
            s.defs[s.items.find(q => q.id === p.pieceId)!.definitionId].name +
              ' · ' +
              p.pieceId.slice(0, 6) +
              ' ' +
              (p.index ? 'B' : 'A'),
          ] as const
      );
    options(a, choices);
    options(b, choices);
    b.value = '1';
    const summary = result(body),
      results = node('div');
    body.append(results);
    const info = () =>
      (summary.textContent =
        'Gap ' +
        F.dist(ports[+a.value].position, ports[+b.value].position).toFixed(1) +
        ' mm · direction mismatch ' +
        Math.abs(Math.abs(F.wrap(ports[+a.value].angle - ports[+b.value].angle)) - 180).toFixed(1) +
        '°');
    a.onchange = b.onchange = info;
    info();
    action(
      'Search up to 8 pieces',
      async () => {
        results.replaceChildren();
        summary.textContent = 'Searching…';
        // Let the text show before the search starts.
        await new Promise(done => setTimeout(done, 20));
        const out = T.gapSuggestions(
          s.items,
          s.defs,
          ports[+a.value],
          ports[+b.value],
          s.packs.flatMap(p => p.pieces)
        );
        summary.textContent =
          (out.found.length
            ? out.found.length + (out.found.length === 1 ? ' way' : ' ways') + ' to fill the gap, shortest first. '
            : 'Nothing fits. ') +
          (out.limited
            ? 'There may be more.'
            : out.found.length
              ? 'Other orders of the same pieces are left out.'
              : 'Every combination of up to 8 pieces was tried. Move or change a piece near the gap and search again.');
        for (const found of out.found)
          action(
            pieceList(found) + (found.overlaps ? ' · overlaps the track' : ''),
            () => {
              if (s.items.length + found.items.length > F.MAX_PIECES)
                throw Error(`This would take the track past ${F.MAX_PIECES} pieces.`);
              const proposal = { items: [...s.items, ...found.items], definitions: found.definitions };
              preview(results, proposal);
              results.querySelector('[data-gap-apply]')?.remove();
              const apply = action(
                'Add this connection',
                () => {
                  h.commit(proposal, s.token);
                  dialog.close();
                },
                results
              );
              apply.dataset.gapApply = 'true';
            },
            results
          );
      },
      body
    );
  }
  function ramp() {
    const s = h.get();
    T.editable(s.items, s.selected);
    const ordered = T.chain(s.items, s.defs, s.selected).order,
      first = ordered[0],
      port = F.ports(first.p, s.defs)[first.entry];
    const body = open('Ramp across selected stretch');
    body.append(
      node(
        'p',
        'Starting at ' +
          first.d.name +
          ' — end ' +
          (first.entry ? 'B' : 'A') +
          ' (' +
          port.position.map(v => v.toFixed(0)).join(', ') +
          ' mm).',
        'fine'
      )
    );
    action(
      'Locate ramp start',
      () => {
        h.focus({ point: port.position, pieceIds: [first.p.id] });
      },
      body
    );
    const start = field(body, 'Starting height · mm', 'number', 0),
      end = field(body, 'Finishing height · mm', 'number', 100),
      note = result(body);
    let proposed: ReturnType<typeof T.ramp> | null;
    action(
      'Preview ramp',
      () => {
        proposed = T.ramp(s.items, s.defs, s.selected, +start.value, +end.value);
        note.textContent =
          'Stretch ' +
          proposed.lengthMm.toFixed(0) +
          ' mm. Steepest piece: ' +
          proposed.maxGradientPct.toFixed(1) +
          '%. Heights blend along the stretch; individual pieces remain straight ramps. Review bridge checks after applying.';
      },
      body
    );
    action(
      'Apply ramp',
      () => {
        if (!proposed) throw Error('Preview the ramp first.');
        h.commit({ items: proposed.items }, s.token);
        dialog.close();
      },
      body
    );
    start.oninput = end.oninput = () => {
      proposed = null;
      note.textContent = 'Preview the changed heights before applying.';
    };
  }
  function carEnvelope() {
    const body = open('Car clearance envelope'),
      s = h.get(),
      size = F.PreviewCar.dimensions(s.car),
      extra = field(body, 'Extra lateral drift allowance · mm', 'number', driftMm);
    body.append(
      node(
        'p',
        `Car: ${size.lengthMm} × ${size.widthMm} mm. Change actual dimensions in Tune profile. The purple area is the room a car takes up, centred on the slot. Where cars on different lanes would touch it turns red. It is a planning aid: real cars also slide and swing.`,
        'fine'
      )
    );
    action(
      'Show / update envelope',
      () => {
        if (!Number.isFinite(+extra.value) || +extra.value < 0 || +extra.value > 300)
          throw Error('Drift allowance must be 0–300 mm.');
        driftMm = +extra.value;
        envelope = true;
        h.render();
      },
      body
    );
    action(
      'Hide envelope',
      () => {
        envelope = false;
        h.render();
      },
      body
    );
    const list = node('div');
    body.append(list);
    action(
      'Check selected pieces (or entire layout)',
      () => {
        list.replaceChildren();
        const selected = s.items.filter(p => s.selected.includes(p.id)),
          issues = T.clearance(selected.length ? selected : s.items, s.defs, s.table, size, +extra.value);
        for (const issue of issues) action(issue.message, () => locate(issue), list);
        if (!issues.length)
          list.append(
            node(
              'p',
              'No conflicts found: cars keep clear of each other and of the table edge. Try your own cars before you build.'
            )
          );
      },
      body
    );
  }
  const canvas = $('canvas');
  canvas.addEventListener(
    'pointerdown',
    e => {
      if (e.button === 0 && !measuring) clearFocus();
      if (!measuring || e.button !== 0) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const p = h.world(e);
      if (measuring === 'pieces') {
        const id = (e.target as Element | null)?.closest?.('[data-id]')?.getAttribute('data-id'),
          s = h.get(),
          piece = id ? s.items.find(q => q.id === id) : undefined;
        if (!piece) return h.message('Click a piece. Escape cancels.');
        if (!firstPiece || firstPiece === piece.id) {
          firstPiece = piece.id;
          h.message('Now click the second piece.');
          return;
        }
        const other = s.items.find(q => q.id === firstPiece);
        const ends = other && T.closestEnds(other, piece, s.defs);
        if (!ends) return stopMeasuring('These pieces have no ends to measure between.');
        const next = clone(s.planning);
        next.measurements.push({ id: F.uid(), a: ends.a, b: ends.b, label: '', print: false });
        try {
          savePlanning(next);
        } catch (err) {
          return h.message((err as Error).message, true);
        }
        const turn =
          Math.abs(ends.turnDeg) < 0.05
            ? 'the ends line up'
            : `the ends are ${Math.abs(ends.turnDeg).toFixed(1)}° off lining up`;
        stopMeasuring(`${ends.lengthMm.toFixed(1)} mm between the closest ends; ${turn}.`);
        return;
      }
      if (!first) {
        first = p;
        h.message('Choose the second measurement point.');
      } else {
        const next = clone(h.get().planning);
        next.measurements.push({ id: F.uid(), a: first as SF.Point, b: p as SF.Point, label: '', print: false });
        try {
          savePlanning(next);
        } catch (err) {
          h.message((err as Error).message, true);
        }
        stopMeasuring('Measurement saved. Open Saved measurements to label it or include it in PDF.');
      }
    },
    true
  );
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (measuring) stopMeasuring('Measurement cancelled.');
    else clearFocus();
  });
  const drawn: Record<string, string> = {};
  return {
    render() {
      const s = h.get(true);
      // Rewrite the layers only when their content changed (the reference image can be large).
      const setLayer = (id: string, html: string) => {
        if (drawn[id] !== html) $(id).innerHTML = drawn[id] = html;
      };
      setLayer('reference-layer', F.Planning.image(s.planning));
      const size = F.PreviewCar.dimensions(s.car);
      setLayer(
        'design-overlay',
        F.Planning.draw(s.planning) +
          T.overlay(s.items, s.defs, { curvature, envelope, ...size, driftMm }) +
          (focusPoint
            ? `<circle cx="${focusPoint[0]}" cy="${focusPoint[1]}" r="30" fill="none" stroke="#ed4149" stroke-width="4"/>`
            : '')
      );
      $('curvature-tool').setAttribute('aria-pressed', String(curvature));
      legend.hidden = !curvature;
      selectionFolder.hidden = !s.selected.length;
      for (const b of selectionHost.querySelectorAll('button')) b.disabled = !s.selected.length;
    },
    problems,
    deleteLastMeasurement,
    clearFocus,
    startMeasuring,
    referenceFor: reference,
  };
}
const clone = <T>(v: T) => structuredClone(v);
export { init };
