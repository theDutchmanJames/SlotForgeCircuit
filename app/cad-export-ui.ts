import * as PdfLibrary from './pdf-library.ts';
import * as Overlaps from './overlaps.ts';
import * as TablePanelExport from './table-panel-export.ts';
import * as TablePanelPDF from './table-panel-pdf.ts';
import * as TrackCAD from './cad-export.ts';
import * as TrackExports from './track-exports.ts';

/** What the CAD export window needs from the app (app.ts). */
export interface CadExportHost {
  message(text: string, error?: boolean): void;
  download(name: string, content: BlobPart, type: string): void;
}
/** The elements of the CAD window that are not plain HTMLElements (it makes its own markup). */
interface CadIds {
  'cad-options': SF.FormWith<Record<string, HTMLInputElement>>;
  'cad-panel': HTMLSelectElement;
  'cad-svg-scale': HTMLSelectElement;
  'cad-svg-appearance': HTMLSelectElement;
  'cad-stock-include': HTMLInputElement;
  'cad-svg': HTMLButtonElement;
  'cad-dxf': HTMLButtonElement;
  'cad-panels-zip': HTMLButtonElement;
  'cad-panels-pdf': HTMLButtonElement;
  'cad-notes': HTMLDetailsElement;
}
type CadDrawing = ReturnType<typeof TrackCAD.build> | ReturnType<typeof TablePanelExport.panel>;

function init(host: CadExportHost) {
  const CAD = TrackCAD,
    $ = <K extends string>(id: K) => document.getElementById(id) as K extends keyof CadIds ? CadIds[K] : HTMLElement;
  /** The design as handed to open(): raw, checked by the exporters. */
  let snapshot: any = null, // any: untrusted design snapshot, checked by TrackCAD.info() in open()
    drawing: CadDrawing | null = null,
    prepared: ReturnType<typeof TablePanelExport.prepare> | null = null,
    exportGeneration = 0;
  const fields: [key: string, label: string][] = [
    ['slots', 'Slot centrelines'],
    ['slotEdges', 'Slot edges (actual slot width)'],
    ['conductors', 'Braid / tape edges'],
    ['surfaces', 'Track surface contours'],
    ['table', 'Table outline'],
    ['timing', 'Start / finish reference'],
    ['scale', '100 mm scale check'],
  ];
  // The merged outline and the cut lines come from the geometry library, so they are apart from the plain layers.
  const layerChip = (key: string, label: string, on = false) =>
    `<label class="vschip cad-layer-option"><input type="checkbox" name="${key}"${on ? ' checked' : ''}> ${label}</label>`;
  const dialog = document.createElement('dialog');
  dialog.id = 'cad-dialog';
  dialog.innerHTML = `<div class="dialog-heading"><div><span class="eyebrow">ROUTED TRACKS · MILLIMETRES</span><h2>Export SVG / DXF</h2></div><button class="btn square" type="button" aria-label="Close CAD export" id="cad-close">×</button></div><p id="cad-title"></p><section class="panel-export-options" id="cad-panel-options" hidden><label class="field">Export scope<select id="cad-panel"><option value="">Whole layout</option></select></label><p class="fine">Panels include the board outline and only the selected track layers inside it. Individual files use a local top-left origin and full-size millimetres. Flat layouts only. For kerf, tick Cut lines for my cutters.</p><label class="table-board-lock"><input id="cad-stock-include" type="checkbox"> Include stock-sheet layouts</label><p class="fine" id="cad-stock-note"></p><button class="btn" type="button" id="cad-panels-zip">Download all panels · ZIP</button><button class="btn" type="button" id="cad-panels-pdf">Assembly PDF</button><p class="error" id="cad-panel-error" role="alert"></p></section><div class="cad-grid"><div><h3>Choose drawing layers</h3><form id="cad-options" class="vsgroup">${fields.map(([key, label]) => layerChip(key, label, CAD.defaults[key as keyof typeof CAD.defaults])).join('')}${layerChip('outline', 'One merged outline')}${layerChip('cuts', 'Cut lines for my cutters')}<div class="form-grid cad-cutters" id="cad-cutters" hidden><label class="field">Slot cutter · mm<input type="number" name="slotCutterMm" min="0.1" max="50" step="0.1" value="3"></label><label class="field">Edge cutter · mm<input type="number" name="edgeCutterMm" min="0.1" max="50" step="0.1" value="6"></label><p class="fine">Cut lines show where the centre of the cutter runs. The edge cutter goes round the outside, the slot cutter through the slots and braid recesses. Each has its own layer.</p></div></form><p id="cad-availability" class="fine"></p><label class="field">SVG appearance<select id="cad-svg-appearance"><option value="black">Black lines · easier to see</option><option value="layers">Layer colours · fine CAD lines</option></select></label><p class="fine">Black lines use a stronger display weight for viewing large layouts. Paths, dimensions and scale stay unchanged. Applies to individual SVGs and panel/stock-sheet ZIPs; DXF keeps its layer colours.</p><label class="cad-scale-label" for="cad-svg-scale">SVG page scale</label><select id="cad-svg-scale"><option value="1">Full size · 1:1</option><option value="compact">Compact page · automatic scale</option><option value="5">1:5</option><option value="10">1:10</option><option value="20">1:20</option><option value="50">1:50</option><option value="100">1:100</option></select><p id="cad-svg-size" class="fine"></p><p class="fine">Compact SVG keeps all paths at a known scale; it does not simplify the geometry. DXF always exports at 1:1 in millimetres with Y pointing up. Whole layouts keep the builder origin; panels use their own top-left origin. Panel outlines are always included; the scale-check bar applies to whole layouts.</p><p class="fine">Geometry only: set cut depths and tabs in CAD/CAM. Only the cut lines allow for the cutter's width; with those, turn compensation off in your CAM program.</p></div><div><div id="cad-preview" class="cad-preview" aria-label="Selected CAD layers preview"></div><p id="cad-counts" class="fine"></p><ul id="cad-layers-summary" class="cad-layer-summary"></ul></div></div><details id="cad-notes"><summary>Geometry notes</summary><ul id="cad-messages"></ul></details><p id="cad-error" class="error" role="alert"></p><p id="cad-export-status" class="fine" role="status"></p><div class="dialog-actions"><button class="btn" type="button" id="cad-cancel">Cancel</button><button class="btn" type="button" id="cad-svg">Download SVG</button><button class="btn primary" type="button" id="cad-dxf">Download DXF</button></div>`;
  document.body.append(dialog);
  const form = $('cad-options'),
    chosen = (key: string) => !form.elements[key].disabled && form.elements[key].checked,
    read = (): Record<string, unknown> => ({
      ...Object.fromEntries([...fields.map(([key]) => key), 'outline'].map(key => [key, chosen(key)])),
      ...(chosen('cuts')
        ? {
            cuts: {
              slotCutterMm: form.elements.slotCutterMm.valueAsNumber,
              edgeCutterMm: form.elements.edgeCutterMm.valueAsNumber,
            },
          }
        : {}),
    });
  function pageScale() {
    return $('cad-svg-scale').value === 'compact' ? 'compact' : Number($('cad-svg-scale').value);
  }
  function showSize() {
    if (!drawing) {
      $('cad-svg-size').textContent = '';
      return;
    }
    try {
      const size = CAD.svgSize(drawing, pageScale());
      $('cad-svg-size').textContent =
        'SVG 1:' +
        size.denominator +
        ' · ' +
        size.widthMm.toFixed(1) +
        ' × ' +
        size.heightMm.toFixed(1) +
        ' mm page (including margin). ' +
        (size.denominator === 1
          ? 'Full-size dimensions.'
          : 'Enlarge to ' + size.restorePercent + '% (×' + size.denominator + ') to restore full size.');
      $('cad-svg').disabled = false;
    } catch (e) {
      $('cad-svg-size').textContent = (e as Error).message;
      $('cad-svg').disabled = true;
    }
  }
  function render() {
    drawing = null;
    const isPanel = !!$('cad-panel').value;
    form.elements.scale.disabled = isPanel;
    form.elements.table.disabled =
      isPanel || !snapshot?.workspace?.spaceGuide || snapshot.workspace.spaceGuide.kind !== 'table';
    if (isPanel) form.elements.table.checked = true;
    $('cad-cutters').hidden = !chosen('cuts');
    $('cad-error').textContent = '';
    $('cad-export-status').textContent = '';
    $('cad-svg').disabled = true;
    $('cad-dxf').disabled = true;
    try {
      prepared = null;
      if ($('cad-panel').value) {
        prepared = TablePanelExport.prepare(snapshot, read());
        drawing = TablePanelExport.panel(prepared, $('cad-panel').value);
      } else drawing = CAD.build(snapshot, read());
      $('cad-preview').innerHTML = CAD.preview(drawing, $('cad-svg-appearance').value);
      $('cad-counts').textContent =
        drawing.routedSections +
        ' routed sections · ' +
        drawing.paths.length +
        ' CAD paths · ' +
        drawing.paths.reduce((sum: number, p: { points: unknown[] }) => sum + p.points.length, 0) +
        ' vertices · ' +
        drawing.bounds[2].toFixed(1) +
        ' × ' +
        drawing.bounds[3].toFixed(1) +
        ' mm';
      $('cad-layers-summary').replaceChildren();
      for (const layer of drawing.layers) {
        const li = document.createElement('li');
        li.textContent = layer.label + ': ' + layer.paths + ' path' + (layer.paths === 1 ? '' : 's');
        $('cad-layers-summary').append(li);
      }
      $('cad-messages').replaceChildren();
      const notes = [
        'Continuous matching edges are joined and matching surface seams removed. In the track surface contours, overlapping footprints and unequal verge steps remain separate.',
        drawing.sampled
          ? 'Flowing curves use adaptive sampled offsets (0.025 mm target). Circular curves retain arcs.'
          : 'Circular curves retain arcs. Straight edges retain lines.',
        ...drawing.messages,
      ];
      for (const note of notes) {
        const li = document.createElement('li');
        li.textContent = note;
        $('cad-messages').append(li);
      }
      $('cad-svg').disabled = false;
      $('cad-dxf').disabled = false;
      showSize();
    } catch (e) {
      drawing = null;
      $('cad-svg').disabled = true;
      $('cad-dxf').disabled = true;
      $('cad-messages').replaceChildren();
      $('cad-preview').replaceChildren();
      $('cad-layers-summary').replaceChildren();
      $('cad-counts').textContent = '';
      $('cad-error').textContent = (e as Error).message;
      showSize();
    }
  }
  /** `raw`: the design snapshot to export, checked by TrackCAD.info. */
  // any: untrusted design snapshot (open track or saved library track), checked by TrackCAD.info()
  function open(raw: any) {
    try {
      exportGeneration++;
      $('cad-panels-zip').disabled = $('cad-panels-pdf').disabled = false;
      const source = CAD.info(raw);
      snapshot = structuredClone(raw);
      $('cad-panel-options').hidden =
        snapshot.workspace?.spaceGuide?.kind !== 'table' || snapshot.workspace?.spaceGuide?.shape?.type !== 'boards';
      $('cad-panel').replaceChildren(new Option('Whole layout', ''));
      for (const [i, b] of (snapshot.workspace?.spaceGuide?.shape?.boards || []).entries())
        $('cad-panel').append(new Option('Panel ' + (i + 1) + ' · ' + b.name, b.id));
      const stockSettings = snapshot.workspace?.spaceGuide?.shape?.planning;
      $('cad-stock-include').disabled = !stockSettings;
      $('cad-stock-include').checked = !!stockSettings;
      $('cad-stock-note').textContent = stockSettings
        ? 'Uses the sheet size, margins, gap and rotation settings saved with this table. Includes sheet SVG/DXF files and PDF diagrams.'
        : 'To add stock-sheet layouts, save a plan in Table Designer → Splits & stock sheets.';
      $('cad-panel-error').textContent = '';
      $('cad-title').textContent = source.title;
      form.elements.surfaces.disabled = !source.surfacesAvailable;
      form.elements.outline.disabled = !source.surfacesAvailable || !Overlaps.ready();
      form.elements.cuts.disabled = !Overlaps.ready();
      // A cutter as wide as the slot cuts it in one pass.
      form.elements.slotCutterMm.value = String(source.slotWidthMm);
      form.elements.table.disabled = !source.tableAvailable;
      form.elements.timing.disabled = !source.timingAvailable;
      $('cad-availability').textContent =
        (source.excluded ? source.excluded + ' non-routed piece(s) are excluded. ' : '') +
        (!source.surfacesAvailable ? 'Tabletop sections have no individual piece outlines. ' : '') +
        (!Overlaps.ready()
          ? 'Merged outlines and cut lines are unavailable: the geometry library did not load. '
          : '') +
        (!source.tableAvailable ? 'No wood/MDF table in this design. ' : '') +
        (!source.timingAvailable ? 'Set a timing line on a routed section to include it.' : '');
      $('cad-notes').open = false;
      render();
      if (drawing) $('cad-notes').open = !!drawing.messages.length;
      dialog.showModal();
    } catch (e) {
      host.message((e as Error).message, true);
    }
  }
  function save(format: 'svg' | 'dxf') {
    if (!drawing || !snapshot) return;
    try {
      const size = format === 'svg' ? CAD.svgSize(drawing, pageScale()) : null,
        content =
          format === 'svg'
            ? CAD.serializeSVG(drawing, false, size!.denominator, $('cad-svg-appearance').value)
            : CAD.serializeDXF(drawing),
        scaleSuffix = format === 'svg' && size!.denominator !== 1 ? '-1-to-' + size!.denominator : '',
        name = TrackExports.filename(drawing.title) + '-routed' + scaleSuffix + '.' + format;
      host.download(name, content, format === 'svg' ? 'image/svg+xml' : 'application/dxf');
      const label =
        format.toUpperCase() +
        ' downloaded · ' +
        drawing.paths.length +
        ' paths · ' +
        (format === 'dxf'
          ? '1:1 · millimetres'
          : 'scale 1:' +
            size!.denominator +
            (size!.denominator === 1 ? ' · millimetres' : ' · restore at ' + size!.restorePercent + '%'));
      $('cad-export-status').textContent = label;
      host.message(label);
    } catch (e) {
      $('cad-error').textContent = (e as Error).message;
    }
  }
  async function allPanels(pdfOnly = false) {
    const generation = ++exportGeneration,
      source = structuredClone(snapshot),
      config = read(),
      appearance = $('cad-svg-appearance').value,
      includeStock = $('cad-stock-include').checked && !$('cad-stock-include').disabled;
    const zipButton = $('cad-panels-zip'),
      pdfButton = $('cad-panels-pdf');
    zipButton.disabled = pdfButton.disabled = true;
    $('cad-panel-error').textContent = '';
    $('cad-export-status').textContent = 'Preparing panel files…';
    await new Promise(resolve => setTimeout(resolve, 30));
    if (generation !== exportGeneration || !dialog.open) return;
    try {
      await PdfLibrary.load();
      if (generation !== exportGeneration || !dialog.open) return;
      const p = TablePanelExport.prepare(source, config),
        stock = includeStock ? TablePanelExport.stock(p) : null,
        pdf = TablePanelPDF.create(p, { stock }),
        name = TrackExports.filename(p.drawing.title);
      if (pdfOnly) host.download(name + '-panel-assembly.pdf', pdf.bytes, 'application/pdf');
      else {
        const files = [
          { name: 'assembly.pdf', data: pdf.bytes },
          {
            name: 'assembly.json',
            data: JSON.stringify(
              stock ? TablePanelExport.stockManifest(p, stock) : TablePanelExport.manifest(p),
              null,
              2
            ),
          },
          {
            name: 'READ-ME.txt',
            data:
              'SlotForge Circuit — table panels\nSVG appearance: ' +
              (appearance === 'black' ? 'black, stronger display lines' : 'fine layer colours') +
              '. Stroke weight is visual only, not slot width or cutting allowance.\nSVG and DXF are 1:1 millimetres. Each panel has a local top-left origin. DXF Y is up (negative builder Y). assembly.json gives original builder positions. Match numbered panels using assembly.pdf. ' +
              (config.cuts
                ? 'The CUT layers show where the centre of the cutter runs; the other layers have no compensation. No machining depths or toolpaths are applied.'
                : 'No kerf, cutter compensation, machining depths or toolpaths are applied.') +
              ' Track outside the boards is excluded. Optional sheet files arrange these same panels on stock using saved margins and gaps; assembly.json records their translations and clockwise rotations. The gap reserves cutting space without altering finished panel sizes. This is not an optimized cutting sequence or machine toolpath. Check seams and allowances before manufacture.\n' +
              p.drawing.messages.join('\n'),
          },
        ];
        for (const b of p.table.shape.boards) {
          const m = TablePanelExport.panel(p, b.id),
            base = 'panel-' + String(m.panel.index).padStart(3, '0');
          files.push(
            { name: base + '.svg', data: CAD.serializeSVG(m, false, 1, appearance) },
            { name: base + '.dxf', data: CAD.serializeDXF(m) }
          );
        }
        if (stock)
          for (const m of stock.drawings) {
            const base = 'sheet-' + String(m.stockSheet.number).padStart(3, '0');
            files.push(
              { name: base + '.svg', data: CAD.serializeSVG(m, false, 1, appearance) },
              { name: base + '.dxf', data: CAD.serializeDXF(m) }
            );
          }
        host.download(name + '-table-panels.zip', TablePanelExport.zip(files), 'application/zip');
      }
      $('cad-export-status').textContent = pdfOnly
        ? 'Assembly PDF downloaded.'
        : 'Panel ZIP downloaded, including full-size SVG/DXF files and assembly guide.';
    } catch (e) {
      $('cad-panel-error').textContent = (e as Error).message;
      $('cad-export-status').textContent = '';
    } finally {
      if (generation === exportGeneration) zipButton.disabled = pdfButton.disabled = false;
    }
  }
  dialog.addEventListener('close', () => {
    exportGeneration++;
  });
  $('cad-panel').onchange = render;
  $('cad-panels-zip').onclick = () => allPanels();
  $('cad-panels-pdf').onclick = () => allPanels(true);
  $('cad-svg-appearance').onchange = render;
  form.onchange = render;
  $('cad-svg-scale').onchange = () => {
    showSize();
    $('cad-export-status').textContent = '';
  };
  $('cad-close').onclick = () => dialog.close();
  $('cad-cancel').onclick = () => dialog.close();
  $('cad-svg').onclick = () => save('svg');
  $('cad-dxf').onclick = () => save('dxf');
  return { open };
}
export { init };
