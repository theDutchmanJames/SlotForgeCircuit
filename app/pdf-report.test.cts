require('./pdf-node.cts');
const test: typeof import('node:test') = require('node:test'),
  assert: typeof import('node:assert/strict') = require('node:assert/strict'),
  fs: typeof import('node:fs') = require('node:fs'),
  path: typeof import('node:path') = require('node:path'),
  P: typeof import('./pdf-report.ts') = require('./pdf-report.ts'),
  D: typeof import('./track-drawing.ts') = require('./track-drawing.ts'),
  I: typeof import('./integration.ts') = require('./integration.ts');
const fixture = () =>
  JSON.parse(
    fs.readFileSync(
      path.join(__dirname, '../integration/slotforge-timing/v2-examples/closed-with-reference.slotforge.json'),
      'utf8'
    )
  );
const diagram = {
  width: 2,
  height: 2,
  data: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAACAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD3+iiigD//2Q==',
};

test('Routed reports preserve profile and table while rendering all slots regardless of editor mode', () => {
  const raw = require('../integration/slotforge-timing/routed-examples/closed-routed-oval.slotforge.json'),
    before = structuredClone(raw),
    a = D.pdfDiagram(raw);
  assert.match(a.svg, /data-table="routed"/);
  assert.match(a.svg, /stroke-width="3.2"/);
  const hidden = { ...raw, workspace: { ...raw.workspace, routed: { ...raw.workspace.routed, display: 'slots' } } };
  assert.deepEqual(D.pdfDiagram(hidden), a);
  const out = P.create(raw, diagram);
  assert.ok(out.pages >= 1);
  assert.deepEqual(raw, before);
});
function media(result: { bytes: ArrayBuffer }) {
  const text = Buffer.from(result.bytes).toString('latin1'),
    m = text.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);
  assert.ok(m);
  return [Number(m[1]), Number(m[2])];
}
test('FreeForm reports render closed circuits and unfinished drafts with the actual table', () => {
  const F: typeof import('./core.ts') = require('./core.ts'),
    s = F.Routed.settings({ laneCount: 4, constructionMode: 'table' });
  for (const model of [
    F.FreeForm.oval(s),
    F.FreeForm.append(F.FreeForm.append(F.FreeForm.empty(4), [200, 200]), [1800, 200]),
  ]) {
    const d = F.FreeForm.definition(model, s),
      raw = {
        format: 'slotforge.layout',
        version: 1,
        title: 'FreeForm report',
        definitions: [d],
        pieces: [F.pose(d)],
        workspace: { spaceGuide: { x: 0, y: 0, lengthMm: 3000, widthMm: 1800, kind: 'table', locked: true } },
      },
      before = structuredClone(raw),
      picture = D.pdfDiagram(raw),
      pdf = P.create(raw, diagram);
    assert.match(picture.svg, /data-table="routed"/);
    assert.ok(pdf.pages >= 1);
    assert.equal(Buffer.from(pdf.bytes).subarray(0, 5).toString(), '%PDF-');
    assert.deepEqual(raw, before);
    assert.equal(I.prepare(raw).preparedGeometry.closed, model.closed);
  }
});

test('A short flowing-track inventory and its quantity note fit one portrait page', () => {
  const raw = structuredClone(
      require('../integration/slotforge-timing/routed-examples/closed-flowing-track.slotforge.json')
    ),
    piece = raw.pieces[0],
    source = raw.definitions.find((d: SF.PieceDefinition) => d.id === piece.definitionId),
    copy = { ...source, id: 'routed:pdf-copy', name: 'Connecting curve' };
  raw.definitions.push(copy);
  piece.definitionId = copy.id;
  const out = P.create(raw, { ...diagram, width: 2400, height: 1400 });
  assert.equal(out.pages, 1);
  assert.match(D.pdfDiagram(raw).svg, /data-table="routed"/);
});
test('PDF export defaults to portrait A4, with an explicit landscape option', () => {
  const raw = fixture(),
    before = structuredClone(raw),
    portrait = P.create(raw, diagram),
    landscape = P.create(raw, diagram, { orientation: 'landscape' });
  const a = media(portrait),
    b = media(landscape);
  assert.ok(a[0] < a[1]);
  assert.ok(b[0] > b[1]);
  assert.ok(Math.abs(a[0] - 595.28) < 0.1);
  assert.ok(Math.abs(a[1] - 841.89) < 0.1);
  assert.equal(portrait.orientation, 'portrait');
  assert.deepEqual(raw, before);
  assert.equal(Buffer.from(portrait.bytes).subarray(0, 5).toString(), '%PDF-');
});
test('Long parts lists paginate instead of shrinking to unreadable text', () => {
  const raw = fixture(),
    source = raw.definitions.find((d: SF.PieceDefinition) => d.parameters.type === 'straight');
  raw.definitions = [];
  raw.pieces = [];
  for (let i = 0; i < 100; i++) {
    const id = 'pdf-' + i;
    raw.definitions.push({
      ...structuredClone(source),
      id,
      name: 'Measured custom section ' + i + ' with a long descriptive name and a matching track pack',
      pack: 'A club track system with longer names',
    });
    raw.pieces.push({ id: 'placed-' + i, definitionId: id, x: i * 400, y: 0, angle: 0, flip: false });
  }
  const out = P.create(raw, diagram);
  assert.ok(out.pages >= 3);
  assert.ok(out.pages < 20);
  assert.equal(
    (
      Buffer.from(out.bytes)
        .toString('latin1')
        .match(/\/Type \/Page\b/g) || []
    ).length,
    out.pages
  );
});
test('Report accepts accented names and retains source identity without modifying it', () => {
  const raw = fixture();
  raw.title = 'Circuit José – Nürburgring Ω';
  raw.definitions[0].name = 'Courbe extérieure · 45°';
  const before = structuredClone(raw),
    out = P.create(raw, diagram);
  assert.equal(out.title, raw.title);
  assert.ok(out.bytes.byteLength > 10000);
  assert.deepEqual(raw, before);
});
test('PDF boundaries reject missing drawings, empty tracks and unsupported imported units', () => {
  const raw = fixture();
  assert.throws(() => P.create(raw, diagram, { orientation: 'auto' }), /portrait or landscape/);
  assert.throws(() => P.create(raw, null as never), /picture/); // invalid on purpose
  assert.throws(() => P.create(raw, { ...diagram, width: NaN }), /picture/);
  assert.throws(() => P.create({ ...raw, pieces: [] }, diagram), /Add pieces/);
  assert.throws(() => P.create({ ...raw, units: 'inches' }, diagram));
});
test('Print drawing uses regenerated geometry and ignores the editor-only space guide', () => {
  const raw = fixture(),
    a = D.pdfDiagram(raw);
  raw.workspace = { spaceGuide: { x: -999, y: 100, lengthMm: 10000, widthMm: 10000, locked: true } };
  assert.deepEqual(D.pdfDiagram(raw), a);
  assert.ok(Math.max(a.width, a.height) <= 2401);
  assert.match(a.svg, /#f0f0ed/);
  assert.match(a.svg, /scale\(1/);
  assert.match(a.svg, /REFERENCE/);
  assert.doesNotMatch(a.svg, /onload=/);
  assert.deepEqual(I.prepare(raw).track.lanes, I.prepare(fixture()).track.lanes);
});
test('Height-aware PDF exports preserve the source and paginate bridge notes', () => {
  const raw = structuredClone(
      require('../integration/slotforge-timing/routed-examples/figure-eight-with-bridge.slotforge.json')
    ),
    before = structuredClone(raw),
    result = P.create(raw, diagram);
  assert.ok(result.pages >= 1);
  assert.deepEqual(raw, before);
  const out = I.prepare(raw);
  assert.equal(out.integration.contractVersion, I.ELEVATION_CONTRACT);
  assert.equal(out.track.laneCount, 2);
});

test('Invalid FreeForm PDF inventory labels unavailable lengths instead of zero millimetres', () => {
  const F: typeof import('./core.ts') = require('./core.ts'),
    loaded = globalThis.jspdf,
    ActualPDF = loaded.jsPDF,
    texts: unknown[] = [];
  // pdf-report.js reaches the library through window.jspdf; record every text it writes.
  globalThis.jspdf = {
    jsPDF: function (options: Record<string, any>) {
      const doc = new ActualPDF(options),
        write = doc.text;
      doc.text = function (text: string | string[], ...args: unknown[]) {
        texts.push(...[text].flat(Infinity));
        return write.call(this, text, ...args);
      };
      return doc;
    },
  };
  const s = F.Routed.settings({ laneCount: 1, constructionMode: 'table' });
  let m = F.FreeForm.empty();
  for (const p of [
    [300, 300],
    [1400, 1300],
    [300, 1300],
    [1400, 300],
  ])
    m = F.FreeForm.append(m, p);
  const d = F.FreeForm.definition(F.FreeForm.close(m), s);
  assert.equal(d.geometry.valid, false);
  try {
    P.create(
      { format: 'slotforge.layout', version: 1, title: 'Invalid draft', definitions: [d], pieces: [F.pose(d)] },
      diagram
    );
  } finally {
    globalThis.jspdf = loaded;
  }
  assert.ok(texts.filter(t => t === 'Not calculated').length >= 2);
  assert.ok(!texts.includes('0.0 mm'));
});

test('With imperial units chosen, the report writes its measurements in feet and inches', () => {
  // The page keeps the choice in localStorage (units.ts); a stand-in holds it here.
  const saved = (globalThis as { localStorage?: unknown }).localStorage;
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (key: string) => (key === 'slotforge.units.v1' ? 'imperial' : null),
  };
  const loaded = globalThis.jspdf,
    ActualPDF = loaded.jsPDF,
    texts: string[] = [];
  globalThis.jspdf = {
    jsPDF: function (options: unknown) {
      const doc = new ActualPDF(options),
        write = doc.text;
      doc.text = function (text: unknown, ...args: unknown[]) {
        texts.push(...([text].flat(Infinity) as string[]));
        return write.call(this, text, ...args);
      };
      return doc;
    },
  };
  try {
    P.create(fixture(), diagram);
  } finally {
    globalThis.jspdf = loaded;
    (globalThis as { localStorage?: unknown }).localStorage = saved;
  }
  assert.ok(
    texts.some(t => / in\b| ft\b/.test(String(t))),
    'measurements are shown in feet and inches'
  );
  assert.ok(!texts.some(t => /\d mm\b/.test(String(t))), 'no millimetres left');
});
