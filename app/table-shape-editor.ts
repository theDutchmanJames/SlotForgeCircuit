import * as TableDesigner from './table-designer.ts';
import * as TableShape from './table-shape.ts';
import type { BoardShape } from './table-boards.ts';
import type { SpaceGuide } from './table-shape.ts';
import type { TableGuide } from './table-designer.ts';

/** A table's outer size in millimetres. */
export type TableSize = { lengthMm: number; widthMm: number };

// prefix: the id prefix of the editor's fields; host: where they go; size(): the outer size typed
// in the holding window.
// context: optional hooks from the window that holds the editor (boards mode, table size, track name).
function init(
  prefix: string,
  host: HTMLElement,
  size: () => TableSize,
  // any: callers write the extent's numbers straight into input .value; typing it needs String() there (see report)
  context: { boardMode?: (on: boolean) => void; setSize?: (extent: any) => void; track?: () => string } = {}
) {
  const T = TableShape,
    // The fields here are inputs and selects; typed as inputs so .value and .disabled check.
    $ = (id: string) => document.getElementById(prefix + '-' + id) as HTMLInputElement,
    box = document.createElement('div');
  let boards: BoardShape | null = null,
    lastGuide: TableGuide | null = null;
  box.className = 'table-shape-fields';
  box.innerHTML = `<label class="field">Base shape<select id="${prefix}-shape"><option value="rectangle">Rectangle</option><option value="l">L shape</option><option value="boards">Table Designer · multiple boards</option></select></label><div id="${prefix}-cut-fields"><label class="field">Remove this corner<select id="${prefix}-corner"><option value="top-right">Top right</option><option value="top-left">Top left</option><option value="bottom-right">Bottom right</option><option value="bottom-left">Bottom left</option></select></label><div class="form-grid"><label>Cut-out horizontal · mm<input id="${prefix}-cut-length" type="number" min="10" max="49990" step="any"></label><label>Cut-out vertical · mm<input id="${prefix}-cut-width" type="number" min="10" max="49990" step="any"></label></div><p class="fine">The outer length and width set the bounding rectangle. These dimensions remove a corner, leaving two table legs.</p></div><button id="${prefix}-boards" type="button" class="btn">Open Table Designer…</button><p class="fine table-board-note" id="${prefix}-boards-note">Add boards, snap edges and split panels for transport. Board arrangements determine the outer dimensions.</p><svg id="${prefix}-shape-preview" aria-label="Table shape preview" style="width:100%;height:100px"></svg><p class="fine" id="${prefix}-shape-error"></p>`;
  host.append(box);
  function read() {
    const s = size();
    if ($('shape').value === 'rectangle') return undefined;
    if ($('shape').value === 'boards') {
      if (!boards) throw Error('Open Table Designer to create your boards.');
      return T.shape(boards, s.lengthMm, s.widthMm);
    }
    return T.shape(
      {
        type: 'l',
        corner: $('corner').value,
        cutoutLengthMm: $('cut-length').value.trim() === '' ? NaN : Number($('cut-length').value),
        cutoutWidthMm: $('cut-width').value.trim() === '' ? NaN : Number($('cut-width').value),
      },
      s.lengthMm,
      s.widthMm
    );
  }
  function render() {
    const mode = $('shape').value;
    $('cut-fields').hidden = mode !== 'l';
    for (const id of ['corner', 'cut-length', 'cut-width']) $(id).disabled = mode !== 'l';
    $('boards').hidden = mode !== 'boards';
    $('boards-note').hidden = mode !== 'boards';
    context.boardMode?.(mode === 'boards');
    try {
      const g = { x: 0, y: 0, ...size(), shape: read() };
      if (!Number.isFinite(g.lengthMm) || g.lengthMm <= 0 || !Number.isFinite(g.widthMm) || g.widthMm <= 0)
        throw Error('Enter positive outer dimensions.');
      const svg = $('shape-preview');
      svg.setAttribute('viewBox', [-20, -20, g.lengthMm + 40, g.widthMm + 40].join(' '));
      svg.innerHTML =
        '<path d="' +
        T.path(g as SpaceGuide) + // a preview: no position lock
        '" fill="#b59870" stroke="#655945" stroke-width="2" vector-effect="non-scaling-stroke"/>';
      if (mode === 'boards')
        for (const b of boards!.boards) {
          const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
          for (const [k, v] of Object.entries({
            x: b.x,
            y: b.y,
            width: b.lengthMm,
            height: b.widthMm,
            fill: 'none',
            stroke: '#655945',
            'stroke-width': 1,
            'vector-effect': 'non-scaling-stroke',
          }))
            rect.setAttribute(k, v as string); // setAttribute turns the numbers into text
          svg.append(rect);
        }
      lastGuide = g;
      $('shape-error').textContent = '';
    } catch (e) {
      $('shape-preview').replaceChildren();
      $('shape-error').textContent = (e as Error).message;
    }
  }
  function fill(g: TableGuide) {
    boards = g.shape?.type === 'boards' ? (structuredClone(g.shape) as BoardShape) : null;
    $('shape').value = g.shape?.type || 'rectangle';
    $('corner').value = g.shape?.corner || 'top-right';
    // The inputs show the numbers as text.
    $('cut-length').value = String(g.shape?.cutoutLengthMm ?? g.lengthMm / 2);
    $('cut-width').value = String(g.shape?.cutoutWidthMm ?? g.widthMm / 2);
    lastGuide = { ...g, x: 0, y: 0 };
    render();
  }
  function scale(f: number) {
    if (!Number.isFinite(f) || f <= 0) throw Error('Enter a positive scale percentage.');
    if ($('shape').value === 'l') {
      const next = T.shape(
        {
          type: 'l',
          corner: $('corner').value,
          cutoutLengthMm: Number($('cut-length').value) * f,
          cutoutWidthMm: Number($('cut-width').value) * f,
        },
        size().lengthMm,
        size().widthMm
      );
      $('cut-length').value = String(next!.cutoutLengthMm);
      $('cut-width').value = String(next!.cutoutWidthMm);
    } else if ($('shape').value === 'boards' && boards) {
      if (boards.boards.some(b => b.locked)) throw Error('Unlock the individual boards before scaling the table.');
      const next = {
        ...boards,
        boards: boards.boards.map(b => ({
          ...b,
          x: b.x * f,
          y: b.y * f,
          lengthMm: b.lengthMm * f,
          widthMm: b.widthMm * f,
        })),
      };
      T.shape(next, size().lengthMm, size().widthMm);
      boards = next;
    }
    render();
  }
  function open() {
    try {
      const seed = boards
        ? { x: 0, y: 0, ...T.Boards.extent(boards.boards), shape: boards }
        : lastGuide || { x: 0, y: 0, ...size() };
      TableDesigner.open(
        seed,
        (s, extent) => {
          boards = s;
          context.setSize?.(extent);
          $('shape').value = 'boards';
          render();
        },
        context.track?.() || ''
      );
    } catch (e) {
      $('shape-error').textContent = (e as Error).message;
    }
  }
  $('boards').onclick = open;
  $('shape').addEventListener('change', () => {
    if ($('shape').value === 'boards') {
      if (!boards) open();
      else context.setSize?.(T.Boards.extent(boards.boards));
    }
    render();
  });
  box.addEventListener('input', e => {
    if (e.target !== $('shape')) render();
  });
  return { read, fill, render, scale };
}
export { init };
