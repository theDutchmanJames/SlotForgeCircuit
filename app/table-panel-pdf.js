// @ts-check
(function (root, factory) {
  if (typeof module === 'object' && module.exports)
    module.exports = factory(
      require('./vendor/jspdf.umd.min.js').jsPDF,
      require('./vendor/pdf-fonts.js'),
      require('./cad-export.js'),
      require('./table-panel-export.js')
    );
  else root.TablePanelPDF = factory(root.PdfLibrary.jsPDF, root.PdfLibrary.fonts, root.TrackCAD, root.TablePanelExport);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (jsPDF, fonts, C, P) {
  'use strict';
  function create(prepared, { stock = null } = {}) {
    const mm = v => String(Number(v.toFixed(3)));
    const doc = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
      compress: true,
      putOnlyUsedFonts: true,
    });
    for (const style of ['regular', 'bold']) {
      const name = 'NotoSans-' + style + '.ttf';
      doc.addFileToVFS(name, fonts[style]);
      doc.addFont(name, 'NotoSans', style === 'regular' ? 'normal' : 'bold');
    }
    const text = (value, x, y, size = 10, bold = false) => {
      doc.setFont('NotoSans', bold ? 'bold' : 'normal');
      doc.setFontSize(size);
      doc.setTextColor(35, 43, 50);
      doc.text(Array.isArray(value) ? value : String(value), x, y);
    };
    function page(title, subtitle) {
      text('SLOTFORGE CIRCUIT / TABLE PANELS', 14, 14, 8, true);
      doc.setFont('NotoSans', 'bold');
      doc.setFontSize(15);
      text(doc.splitTextToSize(title, 265).slice(0, 2), 14, 25, 15, true);
      doc.setFont('NotoSans', 'normal');
      doc.setFontSize(9);
      text(doc.splitTextToSize(subtitle, 265).slice(0, 2), 14, 40, 9);
      doc.setDrawColor(210, 215, 220);
      doc.line(14, 46, 283, 46);
    }
    function scene(paths, bounds, boards = []) {
      const scale = Math.min(263 / Math.max(1, bounds[2]), 123 / Math.max(1, bounds[3])),
        ox = 148.5 - (bounds[2] * scale) / 2 - bounds[0] * scale,
        oy = 111 - (bounds[3] * scale) / 2 - bounds[1] * scale;
      for (const b of boards) {
        doc.setFillColor(249, 247, 241);
        doc.setDrawColor(120, 120, 120);
        doc.setLineWidth(0.25);
        doc.rect(ox + b.x * scale, oy + b.y * scale, b.lengthMm * scale, b.widthMm * scale, 'FD');
      }
      for (const p of paths) {
        const colour = C.layers[p.layer]?.color || '#444444';
        doc.setDrawColor(colour);
        doc.setLineWidth(p.layer === 'TABLE' ? 0.35 : 0.15);
        const points = [p.points[0]];
        for (let i = 0; i < p.points.length - (p.closed ? 0 : 1); i++) {
          const a = p.points[i],
            b = p.points[(i + 1) % p.points.length],
            bulge = p.bulges[i];
          if (!bulge) points.push(b);
          else {
            const arc = C.arc(a, b, bulge),
              start = Math.atan2(a[1] - arc.center[1], a[0] - arc.center[0]),
              steps = Math.max(2, Math.ceil((Math.abs(arc.sweep) * arc.radius * scale) / 1.5));
            for (let j = 1; j <= steps; j++)
              points.push(
                j === steps
                  ? b
                  : [
                      arc.center[0] + arc.radius * Math.cos(start + (arc.sweep * j) / steps),
                      arc.center[1] + arc.radius * Math.sin(start + (arc.sweep * j) / steps),
                    ]
              );
          }
        }
        const deltas = points.slice(1).map((p, i) => [(p[0] - points[i][0]) * scale, (p[1] - points[i][1]) * scale]);
        if (deltas.length) doc.lines(deltas, ox + points[0][0] * scale, oy + points[0][1] * scale, [1, 1], 'S', false);
      }
      boards.forEach((b, i) => {
        const x = ox + b.x * scale + 2,
          y = oy + b.y * scale + 2;
        doc.setFillColor(255, 255, 255);
        doc.rect(x, y, 12, 6, 'F');
        text('P' + (b.number || i + 1), x + 1, y + 4.5, 10, true);
      });
    }
    const g = prepared.table,
      boards = g.shape.boards.map(b => ({ ...b, x: b.x + g.x, y: b.y + g.y }));
    page(prepared.drawing.title, 'Assembly overview · ' + boards.length + ' panels · dimensions in millimetres');
    const overview = g.shape.boards.flatMap(b => {
      const m = P.panel(prepared, b.id);
      return m.paths
        .filter(p => p.layer !== 'TABLE')
        .map(p => ({ ...p, points: p.points.map(([x, y]) => [x + m.panel.originMm[0], y + m.panel.originMm[1]]) }));
    });
    scene(overview, [g.x, g.y, g.lengthMm, g.widthMm], boards);
    text('Each panel file uses its own top-left origin. Match panel positions using assembly.json.', 14, 181, 9);
    text('Diagram fitted to page, not a cutting template. SVG/DXF contain full-size geometry.', 14, 187, 9);
    text('Exact shared edges; no saw kerf, cutter compensation, toolpaths or mounting hardware included.', 14, 193, 8);
    for (const b of g.shape.boards) {
      const model = P.panel(prepared, b.id);
      doc.addPage('a4', 'landscape');
      page(
        'Panel ' + model.panel.index + ' · ' + b.name,
        mm(b.lengthMm) +
          ' × ' +
          mm(b.widthMm) +
          ' mm · Assembly origin X ' +
          mm(model.panel.originMm[0]) +
          ', Y ' +
          mm(model.panel.originMm[1]) +
          ' mm'
      );
      scene(model.paths, model.bounds);
      text(
        'Files: panel-' + String(model.panel.index).padStart(3, '0') + '.svg / .dxf · full size, millimetres',
        14,
        181,
        9
      );
      const notes = model.messages.filter(m => /slot follows|outside|beyond|overlap/i.test(m));
      text(
        doc
          .splitTextToSize(
            notes[0] || 'Track paths are clipped to this panel. Verify joins and machining allowances before cutting.',
            263
          )
          .slice(0, 3),
        14,
        188,
        8
      );
    }
    if (stock)
      for (const model of stock.drawings) {
        doc.addPage('a4', 'landscape');
        const sheet = model.stockSheet,
          s = stock.plan.settings;
        page(
          'Stock sheet ' + sheet.number + ' of ' + stock.drawings.length,
          mm(s.sheetLengthMm) +
            ' × ' +
            mm(s.sheetWidthMm) +
            ' mm · Margin ' +
            mm(s.marginMm) +
            ' mm · Panel gap ' +
            mm(s.gapMm) +
            ' mm'
        );
        scene(model.paths, model.bounds, sheet.placements);
        text(
          'Files: sheet-' +
            String(sheet.number).padStart(3, '0') +
            '.svg / .dxf · full-size geometry; diagram fitted to page',
          14,
          181,
          9
        );
        text(
          'Panel positions and 90° rotations are recorded in assembly.json. No kerf or cutter compensation.',
          14,
          187,
          8
        );
        text(
          'Estimated sheet area used: ' +
            (stock.plan.utilization * 100).toFixed(1) +
            '%. Arrangement is not guaranteed to use the fewest sheets.',
          14,
          193,
          8
        );
      }
    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      text(i + ' / ' + pages, 270, 204, 8);
    }
    doc.setProperties({ title: prepared.drawing.title + ' — Table panel assembly', creator: 'SlotForge Circuit' });
    return { bytes: doc.output('arraybuffer'), pages };
  }
  return { create };
});
