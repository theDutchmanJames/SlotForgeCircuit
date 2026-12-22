// FreeForm's CAD-style tools: pieces added by size, dimensions on the canvas that can be clicked
// and changed, a DXF sketch imported as the drawing, sections raised to a height with ramps,
// and the clearance at each crossing written beside it.
import * as Forge from './core.ts';
import * as Dxf from './dxf.ts';
import * as Exact from './freeform-exact.ts';
import type { DxfPath } from './dxf.ts';
import type { ExactPiece } from './freeform-exact.ts';
import type { FreeformDefinition, FreeformModel } from './freeform.ts';
import type { StretchSplit } from './freeform-tools.ts';
import type { SpaceGuide } from './core.ts';

/** What the exact tools need from the FreeForm editor (freeform-editor.ts). */
export interface FreeFormExactHost {
  get(): {
    model: FreeformModel;
    profile: SF.RoutedProfile;
    table: SpaceGuide;
    selected: string | null;
    selectedIds: string[];
  };
  /** Replaces the drawing (one Undo step); `note` is shown under the toolbar. */
  apply(next: FreeformModel, note?: string, splits?: StretchSplit[]): void;
  /** Replaces the drawing with an imported one, with its lane spacing and (optionally) a table size. */
  imported(next: FreeformModel, laneSpacingMm: number, table: { lengthMm: number; widthMm: number } | null): void;
  error(e: unknown): void;
  render(): void;
}

const F = Forge,
  FF = F.FreeForm,
  NS = 'http://www.w3.org/2000/svg',
  /** 1000, 1000.5, 12.25 → as short as it can be without losing a tenth. */
  num = (v: number) => String(Number(v.toFixed(Math.abs(v - Math.round(v)) < 0.05 ? 0 : 1))),
  esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function init(h: FreeFormExactHost) {
  const $ = (id: string) => document.getElementById(id) as HTMLElement,
    el = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, text?: string) => {
      const e = document.createElement(tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      if (text) e.textContent = text;
      return e;
    };
  let showDimensions = true;
  try {
    showDimensions = localStorage.getItem('slotforge.ff-dimensions.v1') !== 'false';
  } catch {}

  // ---------------------------------------------------------------- pieces by size (Point panel)
  const folder = el('details', { class: 'catalogue-folder ff-exact', id: 'ff-exact' });
  folder.innerHTML = `<summary>Add pieces by size</summary><div class="ff-folder-content">
  <p class="fine" id="ff-exact-note">Each piece carries on from the end of the drawing, like sketching with dimensions in CAD.</p>
  <div class="form-grid" id="ff-exact-start"><label title="Where the first piece starts, across the table">X · mm<input id="ff-exact-x" type="number" step="any"></label><label title="Where the first piece starts, down the table">Y · mm<input id="ff-exact-y" type="number" step="any"></label><label>Heading °<input id="ff-exact-heading" type="number" step="any" value="0" title="0 points right, 90 down, 180 left, 270 up"></label></div>
  <div class="ff-exact-row"><label>Length · mm<input id="ff-exact-length" type="number" min="1" step="any" value="500"></label><button type="button" class="btn small" id="ff-add-straight">Add straight</button></div>
  <div class="ff-exact-row"><label>Radius · mm<input id="ff-exact-radius" type="number" min="10" step="any" value="500"></label><label>Angle · °<input id="ff-exact-angle" type="number" min="1" max="360" step="any" value="90"></label></div>
  <div class="ff-exact-row"><div class="ff-seg" id="ff-exact-turn" role="group" aria-label="Corner turns"><button type="button" data-turn="left" aria-pressed="false">Left</button><button type="button" data-turn="right" aria-pressed="true">Right</button></div><button type="button" class="btn small" id="ff-add-corner">Add corner</button></div>
  <p class="fine">Close loop joins the last piece to the first. Click a dimension on the drawing to change it.</p></div>`;
  const pointsPanel = $('ff-panel-points');
  pointsPanel.querySelector('h3')!.after(folder);
  let turn: 'left' | 'right' = 'right';
  for (const b of folder.querySelectorAll<HTMLButtonElement>('#ff-exact-turn button'))
    b.onclick = () => {
      turn = b.dataset.turn as 'left' | 'right';
      for (const o of folder.querySelectorAll('#ff-exact-turn button')) o.setAttribute('aria-pressed', String(o === b));
    };
  const value = (id: string) => {
    const v = ($(id) as HTMLInputElement).value.trim();
    if (v === '')
      throw Error('Enter a number for ' + ($(id).parentElement!.firstChild!.textContent || '').trim() + '.');
    return Number(v);
  };
  const start = () => {
    const s = h.get();
    return s.model.nodes.length
      ? null
      : { p: [value('ff-exact-x'), value('ff-exact-y')], headingDeg: value('ff-exact-heading') };
  };
  const run = (fn: () => FreeformModel) => {
    try {
      h.apply(fn());
    } catch (e) {
      h.error(e);
    }
  };
  $('ff-add-straight').onclick = () => run(() => Exact.addStraight(h.get().model, value('ff-exact-length'), start()));
  $('ff-add-corner').onclick = () =>
    run(() => Exact.addCorner(h.get().model, value('ff-exact-radius'), value('ff-exact-angle'), turn, start()));
  for (const id of ['ff-exact-length', 'ff-exact-radius', 'ff-exact-angle'])
    $(id).addEventListener('keydown', e => {
      if ((e as KeyboardEvent).key !== 'Enter') return;
      e.preventDefault();
      $(id === 'ff-exact-length' ? 'ff-add-straight' : 'ff-add-corner').click();
    });

  // ---------------------------------------------------------------- dimensions toggle and editing
  const toolbar = document.querySelector('.ff-toolbar')!,
    toggle = el('button', {
      type: 'button',
      class: 'btn toggle',
      id: 'ff-dimensions',
      title: 'Show the length of each straight and the radius and angle of each corner. Click one to change it.',
    });
  toggle.textContent = 'Dimensions';
  ($('ff-snap') || toolbar.lastElementChild)?.before(toggle);
  toggle.onclick = () => {
    showDimensions = !showDimensions;
    try {
      localStorage.setItem('slotforge.ff-dimensions.v1', String(showDimensions));
    } catch {}
    h.render();
  };
  let cache: { key: string; list: ExactPiece[] } | null = null;
  const piecesOf = (m: FreeformModel) => {
    const key = JSON.stringify([m.closed, m.nodes.map(n => [n.p, n.in, n.out])]);
    if (cache?.key !== key) cache = { key, list: Exact.pieces(m) };
    return cache.list;
  };
  const stage = document.querySelector('.ff-stage') as HTMLElement,
    editor = el('form', { class: 'ff-dim-edit', id: 'ff-dim-edit', hidden: '' });
  editor.innerHTML =
    '<label><span id="ff-dim-label">Length · mm</span><input id="ff-dim-value" type="number" step="any"></label><button class="btn small primary" type="submit">Set</button><button class="btn small ghost" type="button" id="ff-dim-cancel" aria-label="Cancel">×</button><p class="error" id="ff-dim-error" role="alert" hidden></p>';
  stage.append(editor);
  let editing: { index: number; kind: string } | null = null;
  const closeEditor = () => {
    editor.hidden = true;
    $('ff-dim-error').hidden = true;
    editing = null;
  };
  $('ff-dim-cancel').onclick = closeEditor;
  editor.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      closeEditor();
    }
  });
  editor.onsubmit = e => {
    e.preventDefault();
    if (!editing) return;
    try {
      const v = Number(($('ff-dim-value') as HTMLInputElement).value),
        m = h.get().model,
        out = editing.kind === 'straight' ? Exact.setLength(m, editing.index, v) : Exact.setRadius(m, editing.index, v);
      closeEditor();
      h.apply(out.model, out.notes.join(' '));
    } catch (err) {
      $('ff-dim-error').hidden = false;
      $('ff-dim-error').textContent = (err as Error).message;
    }
  };
  const svg = document.getElementById('ff-canvas')!;
  svg.addEventListener(
    'pointerdown',
    e => {
      const target = (e.target as Element).closest('[data-dim]') as SVGElement | null;
      if (!target || e.button !== 0) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const index = Number(target.dataset.dim),
        piece = piecesOf(h.get().model)[index];
      if (!piece) return;
      editing = { index, kind: piece.kind };
      $('ff-dim-label').textContent = piece.kind === 'straight' ? 'Straight length · mm' : 'Corner radius · mm';
      const input = $('ff-dim-value') as HTMLInputElement;
      input.value = num(piece.kind === 'straight' ? piece.lengthMm : piece.radiusMm);
      const r = stage.getBoundingClientRect();
      editor.style.left = Math.max(8, Math.min(r.width - 260, e.clientX - r.left + 8)) + 'px';
      editor.style.top = Math.max(8, Math.min(r.height - 60, e.clientY - r.top + 8)) + 'px';
      editor.hidden = false;
      $('ff-dim-error').hidden = true;
      input.focus();
      input.select();
    },
    true
  );

  // ---------------------------------------------------------------- section height
  const dialog = el('dialog', { id: 'ff-exact-dialog', class: 'design-tool-dialog' });
  document.body.append(dialog);
  function open(title: string) {
    dialog.replaceChildren();
    const header = el('div', { class: 'dialog-heading' });
    header.append(el('h2', {}, title));
    const close = el('button', { class: 'btn', type: 'button', 'aria-label': 'Close' }, '×');
    close.onclick = () => dialog.close();
    header.append(close);
    const body = el('div', { class: 'design-tool-body' });
    dialog.append(header, body);
    dialog.showModal();
    return body;
  }
  function field(body: Element, label: string, input: HTMLInputElement | HTMLSelectElement) {
    const l = el('label', { class: 'field' }, label);
    l.append(input);
    body.append(l);
    return input;
  }
  function sectionHeight() {
    const s = h.get();
    if (s.model.nodes.length < 2) throw Error('Draw the track first.');
    const body = open('Raise a section'),
      order = s.model.nodes.map(n => n.id),
      chosen = s.selectedIds.filter(id => order.includes(id)).sort((a, b) => order.indexOf(a) - order.indexOf(b)),
      startSel = field(body, 'From point', el('select', { id: 'ff-lift-start' })) as HTMLSelectElement,
      endSel = field(body, 'To point (in drawing direction)', el('select', { id: 'ff-lift-end' })) as HTMLSelectElement;
    for (const select of [startSel, endSel])
      s.model.nodes.forEach((n, i) =>
        select.append(new Option('Point ' + (i + 1) + ' · ' + num(n.heightMm || 0) + ' mm', n.id))
      );
    const first = chosen[0] || s.selected || order[0],
      firstIndex = order.indexOf(first);
    startSel.value = first;
    endSel.value = chosen.length > 1 ? chosen.at(-1)! : order[(firstIndex + 1) % order.length];
    const height = field(
        body,
        'Height of the section · mm',
        el('input', { id: 'ff-lift-height', type: 'number', step: 'any', value: '120' })
      ) as HTMLInputElement,
      slope = field(
        body,
        'Steepest ramp · %',
        el('input', { id: 'ff-lift-slope', type: 'number', min: '0.5', max: '30', step: 'any', value: '6' })
      ) as HTMLInputElement;
    body.append(
      el(
        'p',
        { class: 'fine' },
        'The section between the two points sits level at this height. Circuit adds a smooth ramp on each side, long enough to stay under the steepest slope. Shift-click two points on the drawing to choose them.'
      )
    );
    const note = el('p', { class: 'fine', role: 'status', id: 'ff-lift-note' });
    body.append(note);
    let proposed: ReturnType<typeof Exact.lift> | null = null;
    for (const input of [startSel, endSel, height, slope]) input.oninput = () => (proposed = null);
    const preview = () => {
      proposed = Exact.lift(h.get().model, startSel.value, endSel.value, Number(height.value), Number(slope.value));
      const [a, b] = proposed.rampsMm;
      note.textContent =
        'Ramps of ' +
        num(a) +
        ' mm before and ' +
        num(b) +
        ' mm after; steepest ' +
        proposed.steepestPct.toFixed(1) +
        '%. ' +
        (FF.definition(proposed.model, h.get().profile).geometry.valid
          ? 'The drawing passes its checks.'
          : 'The drawing still needs attention: see Checks.');
    };
    const actions = el('div', { class: 'ff-actions' }),
      previewButton = el('button', { class: 'btn', type: 'button', id: 'ff-lift-preview' }, 'Preview'),
      applyButton = el('button', { class: 'btn primary', type: 'button', id: 'ff-lift-apply' }, 'Apply height');
    actions.append(previewButton, applyButton);
    body.append(actions);
    const guard = (fn: () => void) => () => {
      try {
        fn();
      } catch (e) {
        note.textContent = (e as Error).message;
        note.setAttribute('role', 'alert');
        proposed = null;
      }
    };
    previewButton.onclick = guard(preview);
    applyButton.onclick = guard(() => {
      if (!proposed) preview();
      const p = proposed!;
      dialog.close();
      h.apply(
        p.model,
        'Section raised to ' + num(Number(height.value)) + ' mm; steepest ramp ' + p.steepestPct.toFixed(1) + '%.',
        p.splits
      );
    });
  }
  const shape = document.querySelector('.ff-shape');
  const liftButton = el(
    'button',
    {
      type: 'button',
      class: 'btn',
      id: 'ff-section-height',
      title: 'Raise a section to a height, with ramps either side',
    },
    'Height…'
  );
  liftButton.onclick = () => {
    try {
      sectionHeight();
    } catch (e) {
      h.error(e);
    }
  };
  shape?.append(liftButton);

  // ---------------------------------------------------------------- DXF import
  function importDxf() {
    const body = open('Import a DXF sketch'),
      file = field(
        body,
        'DXF file (in Fusion: right-click the sketch, Save As DXF)',
        el('input', { id: 'ff-dxf-file', type: 'file', accept: '.dxf,application/dxf,image/vnd.dxf' })
      ) as HTMLInputElement,
      details = el('div', { id: 'ff-dxf-details', hidden: '' }),
      note = el('p', { class: 'fine', role: 'status', id: 'ff-dxf-note' });
    body.append(details, note);
    file.onchange = async () => {
      const f = file.files?.[0];
      if (!f) return;
      try {
        if (f.size > 30 * 1024 * 1024) throw Error('That file is over 30 MB. Save just the track sketch as DXF.');
        show(await f.text(), body, details, note);
      } catch (e) {
        note.textContent = (e as Error).message;
      }
    };
    return { body, details, note };
  }
  /** Fills the import dialog for a DXF file's text (also used by the tests). */
  function show(text: string, body: HTMLElement, details: HTMLElement, note: HTMLElement) {
    const drawing = Dxf.parse(text);
    details.hidden = false;
    details.replaceChildren();
    const units = field(details, 'Drawing units', el('select', { id: 'ff-dxf-units' })) as HTMLSelectElement;
    for (const [label, mm] of [
      ['Millimetres', 1],
      ['Centimetres', 10],
      ['Metres', 1000],
      ['Inches', 25.4],
    ] as const)
      units.append(new Option(label, String(mm)));
    units.value = String(drawing.unitMm);
    if (!units.value) units.value = '1';
    const pathSel = field(details, 'Drawn lane', el('select', { id: 'ff-dxf-path' })) as HTMLSelectElement,
      grid = el('div', { class: 'form-grid' });
    details.append(grid);
    const lanes = field(
        grid,
        'Lanes',
        el('input', { id: 'ff-dxf-lanes', type: 'number', min: '1', max: '8', step: '1' })
      ) as HTMLInputElement,
      spacing = field(
        grid,
        'Lane spacing · mm',
        el('input', { id: 'ff-dxf-spacing', type: 'number', min: '10', max: '300', step: 'any' })
      ) as HTMLInputElement,
      sideSel = field(details, 'Other lanes go', el('select', { id: 'ff-dxf-side' })) as HTMLSelectElement;
    sideSel.append(new Option('Right of the drawn lane', '1'), new Option('Left of the drawn lane', '-1'));
    const fitLabel = el('label', { class: 'check' }),
      fit = el('input', { type: 'checkbox', id: 'ff-dxf-fit' }) as HTMLInputElement;
    fitLabel.append(fit, ' Make the table fit the drawing (100 mm all round)');
    details.append(fitLabel);
    const picture = document.createElementNS(NS, 'svg');
    picture.classList.add('tool-preview');
    picture.id = 'ff-dxf-preview';
    details.append(picture);
    let paths: DxfPath[] = [],
      track: ReturnType<typeof Dxf.track> = null;
    const skipped = Object.entries(drawing.skipped)
      .map(([k, v]) => v + ' ' + k.toLowerCase())
      .join(', ');
    const read = () => {
      const k = Number(units.value);
      paths = Dxf.chain(drawing.segments.map(s => Dxf.scale(s, k)));
      track = Dxf.track(paths);
      pathSel.replaceChildren();
      paths.forEach((p, i) => {
        const lane = track?.lanes.includes(i);
        pathSel.append(
          new Option(
            'Path ' +
              (i + 1) +
              ' · ' +
              (p.closed ? 'closed' : 'open') +
              ' · ' +
              (p.lengthMm / 1000).toFixed(2) +
              ' m' +
              (lane ? ' · lane ' + (track!.lanes.indexOf(i) + 1) + ' of the track' : ''),
            String(i)
          )
        );
      });
      pathSel.value = String(track ? track.lanes[0] : 0);
      choose();
    };
    const choose = () => {
      const i = Number(pathSel.value),
        s = h.get();
      if (track && track.lanes.includes(i)) {
        const l = Exact.lanesFor(paths, track.lanes, i);
        lanes.value = String(Math.min(8, l.laneCount));
        sideSel.value = String(l.side);
        spacing.value = num(track.spacingMm);
      } else {
        lanes.value = String(s.model.laneCount || 1);
        spacing.value = num(s.profile.laneSpacingMm);
      }
      const b = Exact.bounds(track ? track.lanes.map(k => paths[k]) : [paths[i]]);
      fit.checked = b[2] + 200 > s.table.lengthMm || b[3] + 200 > s.table.widthMm;
      draw();
      const found = track
        ? 'Found a ' + track.lanes.length + '-lane track, lanes ' + num(track.spacingMm) + ' mm apart. '
        : 'No set of parallel lanes found: choose the path to draw from. ';
      note.textContent =
        found +
        (b[2] / 1000).toFixed(2) +
        ' × ' +
        (b[3] / 1000).toFixed(2) +
        ' m. ' +
        (drawing.unitsKnown ? '' : 'The file does not say its units: check them. ') +
        (skipped ? 'Skipped ' + skipped + '. ' : '') +
        (paths[i].segments.some(x => x.za || x.zb)
          ? 'Heights come from the sketch.'
          : 'Set heights after importing (Height…).');
    };
    const draw = () => {
      const b = Exact.bounds(paths),
        pad = Math.max(b[2], b[3]) * 0.04 + 10,
        u = Math.max(b[2], b[3]) / 400;
      picture.setAttribute('viewBox', [b[0] - pad, b[1] - pad, b[2] + 2 * pad, b[3] + 2 * pad].join(' '));
      const i = Number(pathSel.value);
      picture.innerHTML = paths
        .map((p, k) => {
          const pts = Dxf.sample(p, Math.max(2, u * 2));
          const colour = k === i ? '#168dbb' : track?.lanes.includes(k) ? '#7fc4e2' : 'var(--muted)';
          return (
            '<path fill="none" stroke="' +
            colour +
            '" stroke-width="' +
            (k === i ? 2.5 : 1.2) * u +
            '" d="M' +
            pts.map(q => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('L') +
            (p.closed ? 'Z' : '') +
            '"/>'
          );
        })
        .join('');
    };
    units.onchange = () => {
      try {
        read();
      } catch (e) {
        note.textContent = (e as Error).message;
      }
    };
    pathSel.onchange = choose;
    read();
    let go = body.querySelector<HTMLButtonElement>('#ff-dxf-import');
    if (!go) {
      go = el(
        'button',
        { class: 'btn primary', type: 'button', id: 'ff-dxf-import' },
        'Import as the drawing'
      ) as HTMLButtonElement;
      body.append(go);
    }
    go.onclick = () => {
      try {
        const s = h.get(),
          i = Number(pathSel.value),
          count = Number(lanes.value),
          side = Number(sideSel.value),
          gap = Number(spacing.value);
        if (!Number.isInteger(count) || count < 1 || count > 8) throw Error('Choose 1–8 lanes.');
        // Keep the drawn lane where the CAD track has it among its lanes.
        let reference = 1;
        if (track && track.lanes.includes(i)) {
          const l = Exact.lanesFor(paths, track.lanes, i);
          reference = side === l.side ? l.referenceLane : count + 1 - l.referenceLane;
        } else if (side === -1) reference = 1;
        reference = Math.max(1, Math.min(count, reference));
        const group = track && track.lanes.includes(i) ? track.lanes.map(k => paths[k]) : [paths[i]],
          b = Exact.bounds(group),
          size = fit.checked ? { lengthMm: Math.ceil(b[2] + 200), widthMm: Math.ceil(b[3] + 200) } : null,
          table = size ? { ...s.table, ...size } : s.table,
          move = [table.x + table.lengthMm / 2 - (b[0] + b[2] / 2), table.y + table.widthMm / 2 - (b[1] + b[3] / 2)],
          model = Exact.fromPath(paths[i], { laneCount: count, referenceLane: reference, side }, move);
        dialog.close();
        h.imported(model, gap, size);
      } catch (e) {
        note.textContent = (e as Error).message;
        note.setAttribute('role', 'alert');
      }
    };
  }
  const startActions = document.querySelector('.ff-start-actions'),
    startImport = el(
      'button',
      {
        class: 'btn',
        type: 'button',
        id: 'ff-start-dxf',
        title: 'Start from a sketch saved as DXF in Fusion or another CAD program',
      },
      'Import DXF…'
    );
  startImport.onclick = importDxf;
  startActions?.append(startImport);
  const menuHost = document.querySelector('.ff-design-menu > div');
  if (menuHost) {
    const item = el(
      'button',
      { class: 'btn', type: 'button', id: 'ff-menu-dxf', title: 'Replaces the drawing; Undo brings it back' },
      'Import DXF…'
    );
    item.onclick = () => {
      (document.querySelector('.ff-design-menu') as HTMLDetailsElement).open = false;
      importDxf();
    };
    menuHost.append(item);
  }

  // ---------------------------------------------------------------- canvas layer
  return {
    /** Dimension labels and crossing clearances for the canvas (u = millimetres per screen pixel). */
    render(d: FreeformDefinition, u: number): string {
      const s = h.get(),
        m = s.model,
        closed = m.closed;
      toggle.setAttribute('aria-pressed', String(showDimensions));
      const startShown = !m.nodes.length;
      $('ff-exact-start').hidden = !startShown;
      if (startShown && ($('ff-exact-x') as HTMLInputElement).value === '') {
        // Near the top left, heading right: the usual right-hand corners then stay on the table.
        ($('ff-exact-x') as HTMLInputElement).value = String(
          Math.round(s.table.x + Math.min(800, s.table.lengthMm / 4))
        );
        ($('ff-exact-y') as HTMLInputElement).value = String(
          Math.round(s.table.y + Math.min(300, s.table.widthMm / 6))
        );
      }
      for (const id of ['ff-add-straight', 'ff-add-corner']) ($(id) as HTMLButtonElement).disabled = closed;
      $('ff-exact-note').textContent = closed
        ? 'The loop is closed. Reopen it to add pieces, or click a dimension to change it.'
        : startShown
          ? 'Choose where the first piece starts and which way it heads, then add pieces one after another.'
          : 'Each piece carries on from the end of the drawing, like sketching with dimensions in CAD.';
      let out = '';
      const g = d.geometry,
        label = (x: number, y: number, text: string, colour: string, attrs = '') =>
          '<text x="' +
          x.toFixed(1) +
          '" y="' +
          y.toFixed(1) +
          '" font-size="' +
          (12 * u).toFixed(2) +
          '" text-anchor="middle" dominant-baseline="middle" fill="' +
          colour +
          '" stroke="#fffaf0" stroke-opacity=".92" stroke-width="' +
          (4 * u).toFixed(2) +
          '" paint-order="stroke" font-weight="600" ' +
          attrs +
          '>' +
          esc(text) +
          '</text>';
      if (showDimensions && m.nodes.length > 1) {
        const list = piecesOf(m),
          n = m.nodes.length,
          spread = ((m.laneCount - 1) * s.profile.laneSpacingMm) / 2 + 40 * u;
        for (const [i, p] of list.entries()) {
          const a = m.nodes[p.first].p;
          // A tick across the slot where each piece starts.
          const next = m.nodes[(p.first + 1) % n].p,
            dx = next[0] - a[0],
            dy = next[1] - a[1],
            l = Math.hypot(dx, dy) || 1,
            nx = -dy / l,
            ny = dx / l;
          out +=
            '<line x1="' +
            (a[0] - nx * 10 * u).toFixed(1) +
            '" y1="' +
            (a[1] - ny * 10 * u).toFixed(1) +
            '" x2="' +
            (a[0] + nx * 10 * u).toFixed(1) +
            '" y2="' +
            (a[1] + ny * 10 * u).toFixed(1) +
            '" stroke="#7a5af8" stroke-width="' +
            (1.5 * u).toFixed(2) +
            '" pointer-events="none"/>';
          if (p.lengthMm / u < 36) continue;
          // Straights: beside the track on the left; corners: inside the curve.
          const off = p.kind === 'straight' ? spread : Math.min(p.radiusMm * 0.5, spread + 30 * u),
            x = p.mid[0] + p.side[0] * off,
            y = p.mid[1] + p.side[1] * off,
            text =
              p.kind === 'straight' ? num(p.lengthMm) : 'R' + num(p.radiusMm) + ' · ' + num(Math.abs(p.sweepDeg)) + '°';
          out += label(
            x,
            y,
            text,
            '#5b21b6',
            'data-dim="' +
              i +
              '" class="ff-dim" role="button" tabindex="0" aria-label="' +
              (p.kind === 'straight' ? 'Straight ' + text + ' mm' : 'Corner ' + text) +
              ', click to change"'
          );
        }
      }
      // Clearance at each crossing: bridges in green, crossings too low in red.
      for (const w of (g.warnings || []).filter(w => w.code === 'overpass' && w.point && w.gapMm !== undefined))
        out += label(
          w.point![0],
          w.point![1] - 24 * u,
          'Bridge · ' + num(w.gapMm!) + ' mm clear',
          '#166534',
          'pointer-events="none"'
        );
      for (const issue of (g.issues || []).filter(i => i.code === 'crossing' && i.point)) {
        out +=
          '<circle cx="' +
          issue.point![0].toFixed(1) +
          '" cy="' +
          issue.point![1].toFixed(1) +
          '" r="' +
          (14 * u).toFixed(2) +
          '" fill="none" stroke="#d92d20" stroke-width="' +
          (2.5 * u).toFixed(2) +
          '" pointer-events="none"/>';
        out += label(
          issue.point![0],
          issue.point![1] - 26 * u,
          issue.gapMm !== undefined && issue.gapMm > 0
            ? 'Too low · ' + num(issue.gapMm) + ' mm clear, needs ' + num(issue.requiredMm || 0)
            : 'Crossing at one height · raise one side (Height…)',
          '#b42318',
          'pointer-events="none"'
        );
      }
      return out;
    },
    /** For the tests: reads DXF text into the import dialog as if a file was chosen. */
    importText(text: string) {
      const { body, details, note } = importDxf();
      show(text, body, details, note);
    },
  };
}
export { init };
