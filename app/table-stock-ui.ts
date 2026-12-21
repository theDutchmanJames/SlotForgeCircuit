import * as TableBoards from './table-boards.ts';
import * as TableStock from './table-stock.ts';
import type { Board, BoardShape } from './table-boards.ts';
import type { StockPlacement, StockPlan, StockSettings } from './table-stock.ts';

/** Takes the panels and sheet settings; false means the table could not accept them. */
export type StockCommit = (boards: Board[], settings: StockSettings) => boolean | void;

/** `track`: the circuit as SVG markup, drawn under the panels for reference. */
function open(shape: BoardShape, commit: StockCommit, track = '') {
  const S = TableStock,
    B = TableBoards,
    NS = 'http://www.w3.org/2000/svg',
    original = structuredClone(shape.boards),
    initial = S.settings(shape.planning || S.defaults),
    dialog = document.createElement('dialog');
  dialog.className = 'table-stock-dialog';
  dialog.innerHTML = `<div class="dialog-heading"><div><span class="eyebrow">TABLE PANELS · SHEET PLANNING</span><h2>From your table to sheets of wood</h2></div><button class="btn" type="button" data-action="cancel">Cancel</button></div><p>Preview cuts that fit your sheet and transport limits, then arrange the panels onto stock sheets. Your circuit stays unchanged.</p><div class="stock-grid"><section class="stock-settings"><h3>Stock sheet</h3><div class="form-grid">${[
    ['sheetLengthMm', 'Sheet length'],
    ['sheetWidthMm', 'Sheet width'],
    ['marginMm', 'Edge margin'],
    ['gapMm', 'Gap between panels'],
  ]
    .map(
      ([id, name]) =>
        `<label>${name} · mm<input type="number" step="any" min="${id === 'marginMm' || id === 'gapMm' ? 0 : 10}" max="${id === 'marginMm' || id === 'gapMm' ? 1000 : 50000}" data-setting="${id}"></label>`
    )
    .join(
      ''
    )}</div><label class="table-board-lock"><input type="checkbox" data-setting="allowRotation"> Allow 90° rotation on sheets</label><h3>Transport limits</h3><div class="form-grid"><label>Maximum length · mm<input type="number" min="10" max="50000" step="any" data-setting="transportLengthMm"></label><label>Maximum width · mm<input type="number" min="10" max="50000" step="any" data-setting="transportWidthMm"></label></div><p class="fine">Panels may turn for transport. Set generous limits if only sheet fit matters. Locked boards are never split; sheet placement can still rotate them.</p><div class="stock-actions"><button class="btn primary" type="button" data-action="suggest">Preview suggested splits</button><button class="btn" type="button" data-action="arrange">Arrange current panels</button></div><p class="fine">Suggestions use an even rectangular grid on each oversized board. Review every seam against the track before applying. Sheet arrangement is an estimate, not a guarantee of minimum material use.</p></section><section><div class="stock-preview-tools"><button type="button" class="btn" data-action="assembly">Table &amp; seams</button><button type="button" class="btn" data-action="sheets">Stock sheets</button><label class="field">Sheet<select data-field="sheet"></select></label></div><svg class="stock-preview" aria-label="Table seams or stock sheet layout"></svg><p class="stock-summary" role="status"></p><ul class="stock-notes"></ul><p class="fine">The panel gap reserves cutting space. Panel dimensions stay exact; no kerf or tool compensation is applied. A saved plan adds sheet SVG/DXF and sheet diagrams to the panel export ZIP.</p></section></div><p class="error" role="alert"></p><div class="dialog-actions"><button class="btn primary" type="button" data-action="apply" disabled>Use sheet settings</button></div>`;
  document.body.append(dialog);
  const $ = <E extends Element = HTMLElement>(s: string) => dialog.querySelector(s) as E,
    field = (k: string) => $<HTMLInputElement>('[data-setting="' + k + '"]'),
    svg = $<SVGSVGElement>('svg'),
    apply = $<HTMLButtonElement>('[data-action=apply]');
  let current: StockSettings | null = null,
    proposal: ReturnType<typeof TableStock.suggest> | null = null,
    plan: StockPlan | null = null,
    mode: 'sheets' | 'assembly' = 'sheets',
    dirty = false;
  for (const [k, v] of Object.entries(initial)) {
    if (k === 'version') continue;
    if (typeof v === 'boolean') field(k).checked = v;
    else field(k).value = v as unknown as string; // the input shows the number as text
  }
  function read() {
    const v: Record<string, unknown> = { version: 1 };
    for (const k of Object.keys(initial))
      if (k !== 'version')
        v[k] = k === 'allowRotation' ? field(k).checked : field(k).value.trim() === '' ? NaN : Number(field(k).value);
    return S.settings(v);
  }
  function node(tag: string, attrs: Record<string, string | number>, text?: string, parent: Element = svg) {
    const n = document.createElementNS(NS, tag);
    // setAttribute turns the numbers into text.
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v as string);
    if (text !== undefined) n.textContent = text;
    parent.append(n);
    return n;
  }
  function draw() {
    svg.replaceChildren();
    if (!plan) return;
    const boards = proposal?.boards || original,
      s = plan.settings,
      sheet = plan.sheets[Number($<HTMLSelectElement>('[data-field=sheet]').value) || 0],
      size = mode === 'assembly' ? B.extent(boards) : { lengthMm: s.sheetLengthMm, widthMm: s.sheetWidthMm },
      pad = Math.max(size.lengthMm, size.widthMm) * 0.035 + 10;
    svg.setAttribute('viewBox', [-pad, -pad, size.lengthMm + pad * 2, size.widthMm + pad * 2].join(' '));
    const u = Math.max(
      (size.lengthMm + pad * 2) / Math.max(svg.clientWidth, 1),
      (size.widthMm + pad * 2) / Math.max(svg.clientHeight, 1)
    );
    $('[data-field=sheet]').closest('label')!.hidden = mode === 'assembly';
    for (const a of ['assembly', 'sheets'])
      $('[data-action=' + a + ']').setAttribute('aria-pressed', String(mode === a));
    if (mode === 'sheets') {
      node('rect', {
        x: 0,
        y: 0,
        width: size.lengthMm,
        height: size.widthMm,
        fill: '#f4eee3',
        stroke: '#655945',
        'stroke-width': 2,
        'vector-effect': 'non-scaling-stroke',
      });
      node('rect', {
        x: s.marginMm,
        y: s.marginMm,
        width: size.lengthMm - s.marginMm * 2,
        height: size.widthMm - s.marginMm * 2,
        fill: 'none',
        stroke: '#968975',
        'stroke-dasharray': '5 4',
        'vector-effect': 'non-scaling-stroke',
      });
    }
    const list: (Omit<StockPlacement, 'id' | 'rotationDeg'> & { rotationDeg?: number })[] =
      mode === 'assembly' ? boards.map((b, i) => ({ ...b, number: i + 1 })) : sheet?.placements || [];
    for (const b of list) {
      const colour = ['#c7a980', '#a6c7c3', '#c5b5ce', '#d5c382'][b.number % 4];
      node('rect', {
        x: b.x,
        y: b.y,
        width: b.lengthMm,
        height: b.widthMm,
        fill: colour,
        stroke: '#555',
        'stroke-width': 1.5,
        'vector-effect': 'non-scaling-stroke',
      });
      node(
        'text',
        { x: b.x + 8 * u, y: b.y + 19 * u, fill: '#17212a', 'font-size': 13 * u, 'font-weight': 700 },
        'P' + b.number + (b.rotationDeg ? ' ↻' : '')
      );
      node('title', {}, b.name + ' · ' + Number(b.lengthMm.toFixed(2)) + ' × ' + Number(b.widthMm.toFixed(2)) + ' mm');
    }
    if (mode === 'assembly' && track) {
      const group = node('g', { 'pointer-events': 'none', opacity: 0.8 });
      group.innerHTML = track;
    }
  }
  function preview(split: boolean) {
    try {
      current = read();
      const overlap = B.issues({ boards: original } as BoardShape);
      if (overlap.length) throw Error('Resolve overlapping boards first: ' + overlap.join(' '));
      proposal = split ? S.suggest(original, current) : null;
      plan = S.pack(proposal?.boards || original, current);
      dirty = false;
      mode = split ? 'assembly' : 'sheets';
      const select = $('[data-field=sheet]');
      select.replaceChildren();
      for (const sheet of plan.sheets) {
        const o = document.createElement('option');
        o.value = String(sheet.number - 1);
        o.textContent = 'Sheet ' + sheet.number + ' of ' + plan.sheets.length;
        select.append(o);
      }
      apply.disabled = !!plan.unplaced.length || !!proposal?.blocked.length;
      apply.textContent = proposal?.changed.length ? 'Apply splits & sheet settings' : 'Use sheet settings';
      $('.error').textContent = '';
      $('.stock-summary').textContent =
        (proposal ? proposal.boards.length : original.length) +
        ' panels · ' +
        plan.sheets.length +
        (plan.sheets.length === 1 ? ' stock sheet' : ' stock sheets') +
        (plan.fewest ? ', the fewest possible · ' : ' · ') +
        (plan.utilization * 100).toFixed(1) +
        '% sheet area used' +
        (proposal?.changed.length
          ? ' · ' + proposal.changed.length + (proposal.changed.length === 1 ? ' board split' : ' boards split')
          : '');
      $('.stock-notes').replaceChildren();
      for (const note of [
        ...(proposal?.blocked || []).map(b => b.name + ': ' + b.reason),
        ...plan.unplaced.map(b => b.name + ': ' + b.reason),
      ]) {
        const li = document.createElement('li');
        li.textContent = note;
        $('.stock-notes').append(li);
      }
      draw();
    } catch (e) {
      plan = null;
      proposal = null;
      dirty = true;
      apply.disabled = true;
      $('.error').textContent = (e as Error).message;
      $('.stock-summary').textContent = 'No valid plan yet.';
      $('.stock-notes').replaceChildren();
      svg.replaceChildren();
    }
  }
  dialog.addEventListener('input', e => {
    if ((e.target as Element).matches('[data-setting]')) {
      dirty = true;
      apply.disabled = true;
      $('.stock-summary').textContent = 'Settings changed. Update the preview before applying.';
    }
  });
  dialog.addEventListener('click', e => {
    const action = ((e.target as Element).closest('[data-action]') as HTMLElement)?.dataset.action;
    if (action === 'cancel') dialog.close();
    else if (action === 'suggest') preview(true);
    else if (action === 'arrange') preview(false);
    else if (action === 'assembly' || action === 'sheets') {
      mode = action;
      draw();
    } else if (action === 'apply' && !dirty && plan && !plan.unplaced.length && !proposal?.blocked.length) {
      try {
        if (commit(proposal?.boards || original, current!) === false)
          throw Error('The table could not accept this plan. Close this preview and review the table dimensions.');
        dialog.close();
      } catch (error) {
        $('.error').textContent = (error as Error).message;
      }
    }
  });
  $('[data-field=sheet]').onchange = draw;
  dialog.addEventListener('close', () => dialog.remove());
  dialog.showModal();
  preview(false);
}
export { open };
