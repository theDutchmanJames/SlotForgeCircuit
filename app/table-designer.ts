import * as TableBoards from './table-boards.ts';
import * as TableShape from './table-shape.ts';
import * as TableStockUI from './table-stock-ui.ts';
import type { Board, BoardShape } from './table-boards.ts';
import type { StockSettings } from './table-stock.ts';
import type { SpaceGuide } from './core.ts';

/** The table the designer starts from: its size, and its shape if it has one. */
export type TableGuide = { lengthMm: number; widthMm: number; x?: number; y?: number; shape?: SF.TableShape };
/** Called with the finished board table and its outer size. */
export type TableCommit = (shape: BoardShape, extent: { lengthMm: number; widthMm: number }) => void;

const B = TableBoards,
  NS = 'http://www.w3.org/2000/svg';
/** `track`: the circuit as SVG markup, drawn under the boards for reference. */
function open(guide: TableGuide, commit: TableCommit, track = '') {
  const dialog = document.createElement('dialog');
  dialog.className = 'table-designer';
  dialog.innerHTML = `<div class="dialog-heading"><div><span class="eyebrow">TABLE DESIGNER</span><h2>Build your table from boards</h2></div><button class="btn" data-action="cancel" type="button">Cancel</button></div><p>Size your boards, drag them together, then split boards into transport panels. The circuit stays in place.</p><div class="table-designer-grid"><section><div class="table-designer-tools"><button class="btn primary" data-action="add" type="button">＋ Board</button><button class="btn" data-action="stock" type="button">Splits &amp; stock sheets…</button><button class="btn" data-action="undo" type="button">Undo</button><label><input type="checkbox" data-field="snap" checked> Snap edges</label><label><input type="checkbox" data-field="track" checked> Show track</label></div><svg class="table-designer-canvas" aria-label="Drag boards to arrange your table" tabindex="0"></svg><p class="fine">Drag an unlocked board. Shift bypasses snapping. Rotate turns a board by 90°. Dimensions are millimetres; the track is only a reference overlay.</p><ul class="table-board-issues" aria-live="polite"></ul></section><section class="table-board-properties"><label class="field">Selected board<select data-field="board"></select></label><label class="field">Board name<input data-field="name" maxlength="80"></label><div class="form-grid">${[
    ['lengthMm', 'Length'],
    ['widthMm', 'Width'],
    ['x', 'Position X'],
    ['y', 'Position Y'],
  ]
    .map(
      ([id, label]) =>
        `<label>${label} · mm<input type="number" min="${id === 'x' || id === 'y' ? 0 : 10}" max="50000" step="any" data-field="${id}"></label>`
    )
    .join(
      ''
    )}</div><label class="table-board-lock"><input type="checkbox" data-field="locked"> Lock this board</label><div class="table-designer-tools"><button type="button" class="btn" data-action="apply">Apply dimensions</button><button type="button" class="btn" data-action="rotate">Rotate 90°</button><button type="button" class="btn" data-action="duplicate">Duplicate</button><button type="button" class="btn danger" data-action="remove">Remove</button></div><details open><summary>Split into transport panels</summary><label class="field">Cut direction<select data-field="axis"><option value="x">Vertical cut · distance from left</option><option value="y">Horizontal cut · distance from top</option></select></label><label class="field">Cut position · mm<input data-field="cut" type="number" min="10" step="any"></label><button class="btn" type="button" data-action="split">Split selected board</button><p class="fine">A straight split makes two panels with an exact shared edge. Cut position is measured inside the selected board. No kerf is subtracted.</p></details></section></div><p class="error" role="alert"></p><div class="dialog-actions"><span class="fine table-board-count"></span><button class="btn primary" type="button" data-action="save">Use this table</button></div>`;
  document.body.append(dialog);
  const $ = <E extends Element = HTMLElement>(selector: string) => dialog.querySelector(selector) as E,
    // The fields are inputs and selects; typed as inputs so .value, .checked and .disabled check.
    field = (id: string) => $<HTMLInputElement>('[data-field="' + id + '"]'),
    canvas = $<SVGSVGElement>('svg'),
    error = $('.error'),
    ids = () => globalThis.crypto.randomUUID();
  let boards: Board[] = guide.shape?.type === 'boards' ? structuredClone(guide.shape.boards!) : seed(guide),
    selected = boards[0].id,
    history: string[] = [],
    drag: { id: string; point: number[]; before: string; original: Board } | null = null,
    view: number[] | null = null,
    planning: StockSettings | undefined = guide.shape?.planning ? structuredClone(guide.shape.planning) : undefined;
  const shape = () => ({ type: 'boards' as const, version: 1 as const, boards, ...(planning ? { planning } : {}) }),
    board = () => boards.find(b => b.id === selected)!, // selected always names one of the boards
    validate = () => {
      const size = B.extent(boards);
      if (size.lengthMm > 50000 || size.widthMm > 50000)
        throw Error('The complete table must fit within 50,000 × 50,000 mm.');
      return B.validate(shape(), size.lengthMm, size.widthMm);
    };
  function seed(g: TableGuide): Board[] {
    if (!g.shape)
      return [{ id: ids(), name: 'Panel 1', x: 0, y: 0, lengthMm: g.lengthMm, widthMm: g.widthMm, locked: false }];
    const poly = TableShape.polygon({ ...g, x: 0, y: 0 } as SpaceGuide),
      xs = [...new Set(poly.map(p => p[0]))].sort((a, b) => a - b),
      ys = [...new Set(poly.map(p => p[1]))].sort((a, b) => a - b),
      list: Board[] = [];
    for (let i = 1; i < xs.length; i++)
      for (let j = 1; j < ys.length; j++)
        if (TableShape.contains({ ...g, x: 0, y: 0 } as SpaceGuide, [(xs[i] + xs[i - 1]) / 2, (ys[j] + ys[j - 1]) / 2]))
          list.push({
            id: ids(),
            name: 'Panel ' + (list.length + 1),
            x: xs[i - 1],
            y: ys[j - 1],
            lengthMm: xs[i] - xs[i - 1],
            widthMm: ys[j] - ys[j - 1],
            locked: false,
          });
    return list;
  }
  function snapshot() {
    return JSON.stringify({ boards, planning });
  }
  function restore(value: string) {
    const state = JSON.parse(value);
    boards = state.boards;
    planning = state.planning;
  }
  function mutate(fn: () => void) {
    const before = snapshot();
    try {
      fn();
      validate();
      if (before !== snapshot()) {
        history.push(before);
        if (history.length > 80) history.shift();
      }
      error.textContent = '';
      render();
      return true;
    } catch (e) {
      restore(before);
      if (!boards.some(b => b.id === selected)) selected = boards[0].id;
      error.textContent = (e as Error).message;
      render();
      return false;
    }
  }
  function node(tag: string, attrs: Record<string, string | number>, parent: Element = canvas) {
    const n = document.createElementNS(NS, tag);
    // setAttribute turns the numbers into text.
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v as string);
    parent.append(n);
    return n;
  }
  function drawing(fit = true) {
    const extent = B.extent(boards);
    if (fit || !view) {
      const pad = Math.max(extent.lengthMm, extent.widthMm) * 0.06 + 30;
      view = [-pad, -pad, extent.lengthMm + pad * 2, extent.widthMm + pad * 2];
      canvas.setAttribute('viewBox', view.join(' '));
    }
    canvas.replaceChildren();
    const u = Math.max(view[2] / Math.max(canvas.clientWidth, 1), view[3] / Math.max(canvas.clientHeight, 1));
    for (const [b, i] of boards.map((b, i) => [b, i] as const)) {
      const group = node('g', { 'data-board': b.id });
      node(
        'rect',
        {
          x: b.x,
          y: b.y,
          width: b.lengthMm,
          height: b.widthMm,
          fill: b.id === selected ? '#e8c997' : '#b59870',
          'fill-opacity': 0.75,
          stroke: b.id === selected ? '#e5484d' : '#655945',
          'stroke-width': b.id === selected ? 3 : 1.5,
          'vector-effect': 'non-scaling-stroke',
        },
        group
      );
      const text = node(
        'text',
        {
          x: b.x + 12 * u,
          y: b.y + 22 * u,
          fill: '#17212a',
          'font-size': 14 * u,
          'font-weight': 700,
          'pointer-events': 'none',
        },
        group
      );
      text.textContent = i + 1 + '. ' + b.name + (b.locked ? ' 🔒' : '');
    }
    if (track && field('track').checked) {
      const g = node('g', { 'pointer-events': 'none', opacity: 0.75 });
      g.innerHTML = track;
    }
    const b = board(),
      position = Number(field('cut').value),
      axis = field('axis').value;
    if (b && Number.isFinite(position) && position > 0 && position < b[axis === 'x' ? 'lengthMm' : 'widthMm'])
      node('line', {
        x1: b.x + (axis === 'x' ? position : 0),
        y1: b.y + (axis === 'y' ? position : 0),
        x2: b.x + (axis === 'x' ? position : b.lengthMm),
        y2: b.y + (axis === 'y' ? position : b.widthMm),
        stroke: '#e5484d',
        'stroke-width': 2,
        'stroke-dasharray': '8 6',
        'vector-effect': 'non-scaling-stroke',
        'pointer-events': 'none',
      });
  }
  function render() {
    const b = board();
    field('board').replaceChildren();
    for (const [p, i] of boards.entries()) {
      const option = document.createElement('option');
      option.value = i.id;
      option.textContent = p + 1 + '. ' + i.name;
      field('board').append(option);
    }
    field('board').value = b.id;
    for (const k of ['name', 'x', 'y', 'lengthMm', 'widthMm'] as const) {
      field(k).value = b[k] as string; // the input shows the number as text
      field(k).disabled = b.locked;
    }
    field('locked').checked = b.locked;
    for (const a of ['apply', 'rotate', 'split']) $<HTMLButtonElement>('[data-action="' + a + '"]').disabled = b.locked;
    $<HTMLButtonElement>('[data-action="remove"]').disabled = b.locked || boards.length === 1;
    $<HTMLButtonElement>('[data-action="undo"]').disabled = !history.length;
    field('cut').value = String(Number((b[field('axis').value === 'x' ? 'lengthMm' : 'widthMm'] / 2).toFixed(3)));
    const notes = B.issues(shape());
    if (planning) {
      const plan = B.Stock.pack(boards, planning);
      notes.push(
        'Stock plan: ' +
          plan.sheets.length +
          ' sheets · ' +
          (plan.utilization * 100).toFixed(1) +
          '% area used' +
          (plan.unplaced.length ? ' · ' + plan.unplaced.length + ' panels need attention' : '')
      );
      for (const b of plan.unplaced) notes.push(b.name + ': ' + b.reason);
    }
    $('.table-board-issues').replaceChildren();
    for (const note of notes) {
      const li = document.createElement('li');
      li.textContent = note;
      $('.table-board-issues').append(li);
    }
    const ex = B.extent(boards);
    $('.table-board-count').textContent =
      boards.length + ' panels · ' + ex.lengthMm.toFixed(1) + ' × ' + ex.widthMm.toFixed(1) + ' mm';
    drawing();
  }
  const actions: Record<string, () => unknown> = {
    stock: () => {
      try {
        if (!actions.apply()) return;
        validate();
        TableStockUI.open(
          shape(),
          (next, settings) =>
            mutate(() => {
              boards = structuredClone(next);
              planning = settings;
              if (!boards.some(b => b.id === selected)) selected = boards[0].id;
            }),
          track
        );
      } catch (e) {
        error.textContent = (e as Error).message;
      }
    },
    cancel: () => dialog.close(),
    undo: () => {
      if (history.length) {
        restore(history.pop()!);
        if (!boards.some(b => b.id === selected)) selected = boards[0].id;
        error.textContent = '';
        render();
      }
    },
    add: () =>
      mutate(() => {
        const b = board(),
          p = {
            id: ids(),
            name: 'Panel ' + (boards.length + 1),
            x: b.x + b.lengthMm,
            y: b.y,
            lengthMm: b.lengthMm,
            widthMm: b.widthMm,
            locked: false,
          };
        boards.push(p);
        selected = p.id;
      }),
    duplicate: () =>
      mutate(() => {
        const b = board(),
          p = { ...b, id: ids(), name: (b.name + ' copy').slice(0, 80), x: b.x + b.lengthMm, locked: false };
        boards.push(p);
        selected = p.id;
      }),
    apply: () =>
      mutate(() => {
        const b = board();
        if (b.locked) return;
        b.name = field('name').value;
        for (const k of ['x', 'y', 'lengthMm', 'widthMm'] as const)
          b[k] = field(k).value.trim() === '' ? NaN : Number(field(k).value);
      }),
    rotate: () =>
      mutate(() => {
        const b = board();
        if (!b.locked) [b.lengthMm, b.widthMm] = [b.widthMm, b.lengthMm];
      }),
    remove: () =>
      mutate(() => {
        if (board().locked || boards.length === 1) return;
        boards = boards.filter(b => b.id !== selected);
        selected = boards[0].id;
      }),
    split: () =>
      mutate(() => {
        const b = board(),
          pair = B.split(b, field('axis').value as 'x' | 'y', Number(field('cut').value), [ids(), ids()]);
        boards.splice(boards.indexOf(b), 1, ...pair);
        selected = pair[0].id;
      }),
    save: () => {
      try {
        let proposed = boards;
        if (!board().locked) {
          const b = { ...board(), name: field('name').value };
          for (const k of ['x', 'y', 'lengthMm', 'widthMm'] as const)
            b[k] = field(k).value.trim() === '' ? NaN : Number(field(k).value);
          proposed = boards.map(q => (q.id === b.id ? b : q));
          const extent = B.extent(proposed);
          if (extent.lengthMm > 50000 || extent.widthMm > 50000)
            throw Error('The complete table must fit within 50,000 × 50,000 mm.');
          B.validate({ type: 'boards', version: 1, boards: proposed }, extent.lengthMm, extent.widthMm);
        }
        const extent = B.extent(proposed),
          value = B.validate({ ...shape(), boards: proposed }, extent.lengthMm, extent.widthMm);
        const overlaps = B.issues(value);
        if (overlaps.length) throw Error(overlaps.join(' '));
        commit(value, extent);
        dialog.close();
      } catch (e) {
        error.textContent = (e as Error).message;
      }
    },
  };
  dialog.addEventListener('click', e => {
    const a = ((e.target as Element).closest('[data-action]') as HTMLElement)?.dataset.action;
    if (a) actions[a]();
  });
  field('board').onchange = () => {
    selected = field('board').value;
    render();
  };
  field('locked').onchange = () =>
    mutate(() => {
      board().locked = field('locked').checked;
    });
  field('axis').onchange = () => {
    field('cut').value = String(board()[field('axis').value === 'x' ? 'lengthMm' : 'widthMm'] / 2);
    drawing(false);
  };
  field('cut').oninput = () => drawing(false);
  field('track').onchange = () => drawing(false);
  function point(e: PointerEvent) {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(canvas.getScreenCTM()!.inverse());
    return [p.x, p.y];
  }
  canvas.onpointerdown = e => {
    if (e.button !== 0) return;
    const id = (e.target as Element).closest<SVGElement>('[data-board]')?.dataset.board;
    if (!id) return;
    selected = id;
    render();
    if (board().locked) return;
    drag = { id, point: point(e), before: snapshot(), original: { ...board() } };
    canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  canvas.onpointermove = e => {
    if (!drag) return;
    const p = point(e),
      b = {
        ...drag.original,
        x: Math.max(0, drag.original.x + p[0] - drag.point[0]),
        y: Math.max(0, drag.original.y + p[1] - drag.point[1]),
      },
      next =
        field('snap').checked && !e.shiftKey ? B.snap(b, boards, (view![2] / Math.max(canvas.clientWidth, 1)) * 12) : b;
    next.x = Math.min(50000 - next.lengthMm, next.x);
    next.y = Math.min(50000 - next.widthMm, next.y);
    boards[boards.findIndex(b => b.id === drag!.id)] = next;
    drawing(false);
  };
  function end(cancel: boolean) {
    if (!drag) return;
    if (cancel) restore(drag.before);
    else if (drag.before !== snapshot()) {
      history.push(drag.before);
      if (history.length > 80) history.shift();
    }
    drag = null;
    render();
  }
  canvas.onpointerup = () => end(false);
  canvas.onpointercancel = () => end(true);
  dialog.addEventListener('cancel', e => {
    if (drag) {
      e.preventDefault();
      end(true);
    }
  });
  dialog.addEventListener('close', () => dialog.remove());
  dialog.showModal();
  render();
}
export { open };
