// The 3D files in Import & Export: the routed board, or supports for a bridge, with a picture and a list of what
// comes out. Making them takes a moment, so the page shows that first.
import * as F from './core.ts';
import * as Solids from './solids.ts';
import * as TablePanelExport from './table-panel-export.ts';
import * as X from './track-exports.ts';
import type { TrackExportModel } from './track-exports.ts';

/** What the page needs from the app. */
export interface SolidsHost {
  message(text: string, error?: boolean): void;
  download(name: string, content: BlobPart, type: string): void;
  /** Draws the page again after an option changed. */
  redraw(): void;
}
type Kind = 'board' | 'supports';
interface Made extends Solids.Solids {
  places?: Solids.Support[];
}
const MAP_COLOR = [150, 172, 196];

export function init(host: SolidsHost) {
  const options = { kind: 'board' as Kind, ...Solids.SUPPORT_DEFAULTS };
  let model: TrackExportModel | null = null,
    made: { key: string; result: Made } | null = null,
    shown = 0,
    asked = 0;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
    const e = document.createElement(tag);
    if (className) e.className = className;
    if (text) e.textContent = text;
    return e;
  };
  const routed = (m: TrackExportModel) => m.routed.sections > 0,
    raised = (m: TrackExportModel) =>
      m.pieces.some(p => (p.elevation?.startMm || 0) > 0 || (p.elevation?.endMm || 0) > 0);
  /** What can be made of this track; the kind you chose if it can. */
  function kindFor(m: TrackExportModel): Kind {
    if (options.kind === 'board' && !routed(m) && raised(m)) return 'supports';
    return options.kind;
  }
  function make(m: TrackExportModel): Made {
    const kind = kindFor(m),
      key = JSON.stringify([
        kind,
        options.depthMm,
        options.everyMm,
        m.layout.workspace?.spaceGuide,
        m.pieces,
        Object.values(m.definitions).map(d => [d.id, d.parameters]),
      ]);
    if (made?.key !== key) {
      made = {
        key,
        result:
          kind === 'board'
            ? Solids.board(m.layout)
            : Solids.supports(m.layout, { depthMm: options.depthMm, everyMm: options.everyMm }),
      };
      shown = 0;
    }
    return made.result;
  }
  const size = (s: Solids.Solid) => s.sizeMm.map(v => Math.round(v * 10) / 10).join(' × ') + ' mm';

  /** The choices at the right. */
  function choices(box: HTMLElement) {
    const kind = model ? kindFor(model) : options.kind,
      bar = el('div', 'pack-hub-filters'),
      group = el('div', 'shop-group');
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'What to make');
    for (const [value, text] of [
      ['board', 'Routed board'],
      ['supports', 'Bridge supports'],
    ] as const) {
      const b = el('button', 'btn sm', text);
      b.type = 'button';
      b.dataset.solid = value;
      b.setAttribute('aria-pressed', String(kind === value));
      b.onclick = () => {
        options.kind = value;
        host.redraw();
      };
      bar.append(b);
    }
    group.append(el('p', 'shop-label', 'What to make'), bar);
    box.append(group);
    if (kind !== 'supports') return;
    const sizes = el('div', 'shop-group form-grid');
    for (const [key, text, min, max] of [
      ['depthMm', 'Length along the track · mm', 8, 200],
      ['everyMm', 'Most distance between · mm', 50, 2000],
    ] as const) {
      const label = el('label', 'field', text),
        input = el('input');
      input.type = 'number';
      input.name = key;
      input.min = String(min);
      input.max = String(max);
      input.value = String(options[key]);
      input.onchange = () => {
        options[key] = input.valueAsNumber;
        host.redraw();
      };
      label.append(input);
      sizes.append(label);
    }
    box.append(sizes);
  }

  /** The picture and the list; the note under the Save button comes back through `meta`. */
  function stage(m: TrackExportModel, meta: HTMLElement) {
    model = m;
    const box = el('div', 'shop-solids'),
      mine = ++asked;
    box.append(el('p', 'shop-solids-wait', 'Making the 3D shape…'));
    setTimeout(() => {
      if (mine !== asked || !box.isConnected) return;
      try {
        const result = make(m);
        draw(box, m, result);
        const n = result.solids.reduce((sum, s) => sum + s.count, 0);
        meta.textContent =
          result.solids.length + (result.solids.length === 1 ? ' STL file' : ' STL files in a ZIP') +
          (n > result.solids.length ? ' · ' + n + ' prints in all' : '') + ' · millimetres'; // prettier-ignore
      } catch (e) {
        meta.textContent = '';
        box.replaceChildren(el('p', 'shop-solids-wait', (e as Error).message));
      }
    }, 30);
    return box;
  }
  function draw(box: HTMLElement, m: TrackExportModel, result: Made) {
    const canvas = el('canvas', 'shop-solids-picture'),
      caption = el('p', 'shop-caption'),
      list = el('div', 'shop-solids-list');
    canvas.width = 1200;
    canvas.height = 640;
    const show = (i: number) => {
      shown = i;
      const s = result.solids[i];
      Solids.paint(canvas, s, result.places ? MAP_COLOR : undefined);
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', '3D picture of ' + s.name);
      caption.textContent = `${s.name} · ${size(s)} · ${s.note}`;
      for (const [k, b] of [...list.children].entries()) b.setAttribute('aria-pressed', String(k === i));
    };
    if (result.solids.length > 1)
      result.solids.forEach((s, i) => {
        const b = el('button', 'btn sm', (result.places ? i + 1 + ' · ' : '') + s.note);
        b.type = 'button';
        b.onclick = () => show(i);
        list.append(b);
      });
    box.replaceChildren(canvas, caption, list);
    if (result.places) {
      const map = el('div', 'shop-solids-map');
      map.innerHTML = Solids.supportMap(m, result.places);
      box.append(el('p', 'shop-label', 'Where each support goes'), map);
    }
    for (const text of result.messages) box.append(el('p', 'fine', text));
    show(Math.min(shown, result.solids.length - 1));
  }

  function save(m: TrackExportModel) {
    model = m;
    const result = make(m),
      name = X.filename(m.title);
    if (result.solids.length === 1 && !result.places) {
      host.download(name + '-board.stl', Solids.stl(result.solids[0]) as BlobPart, 'model/stl');
      return host.message('3D board saved: ' + size(result.solids[0]) + '.');
    }
    const files: TablePanelExport.ZipFile[] = result.solids.map(s => ({ name: s.name + '.stl', data: Solids.stl(s) }));
    if (result.places) files.push({ name: 'where-they-go.svg', data: Solids.supportMap(m, result.places) });
    files.push({
      name: 'READ-ME.txt',
      data:
        `SlotForge Circuit: ${m.title}\r\nSTL files in millimetres, full size.\r\n\r\n` +
        result.solids.map((s, i) => `${i + 1}. ${s.name}.stl: ${size(s)}. ${s.note}.`).join('\r\n') +
        (result.places
          ? '\r\n\r\nThe numbers are on the map in where-they-go.svg.\r\n\r\n' +
            result.places
              .map(
                p =>
                  `${p.kind}: x ${Math.round(p.x)}, y ${Math.round(p.y)} mm, ${F.wrap(Math.round(p.angle))} degrees` +
                  (p.slopePct ? ', high side towards that direction' : '')
              )
              .join('\r\n')
          : '') +
        '\r\n\r\n' +
        result.messages.join('\r\n') +
        '\r\n',
    });
    host.download(
      name + (result.places ? '-bridge-supports.zip' : '-panels-3d.zip'),
      TablePanelExport.zip(files) as BlobPart,
      'application/zip'
    );
    host.message(result.solids.length + ' 3D files saved in one ZIP.');
  }
  return { choices, stage, save, use: (m: TrackExportModel | null) => (model = m) };
}
