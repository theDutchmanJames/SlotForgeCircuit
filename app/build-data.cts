const fs = require('node:fs'),
  path = require('node:path');
const root = path.resolve(__dirname, '..');
const catalogue = JSON.parse(fs.readFileSync(path.join(root, 'track-packs/catalogue.json')));
const colors: Record<string, string> = {
  'Carrera Evolution / Digital': '#292c30',
  'Scalextric Sport / Digital': '#262a2e',
  Policar: '#282c2d',
  'ScaleAuto Pro Track': '#676d70',
  'Ninco Classic / N-Digital': '#25282a',
  'SCX Universal / Classic / Advance': '#424f60',
};
const packs = catalogue.packs.map((ref: { name: string; path: string; gallery: string }) => {
  const file = path.join(root, 'track-packs', ref.path),
    p = JSON.parse(fs.readFileSync(file)),
    color = p.visualStyle?.road?.match?.(/^#[\da-f]{6}$/i)?.[0] || colors[ref.name] || '#33383e';
  return {
    id: p.id,
    name: ref.name,
    modelScale: p.modelScale || (p.id === 'slotforge.carrera-evolution-digital' ? '1:32 / 1:24' : '1:32'),
    trackSystem: p.trackSystem || 'slotted',
    planningNote:
      p.sourceIssues?.map((i: { field: string; detail: string }) => i.field + ': ' + i.detail).join(' ') || '',
    color,
    gallery: '../track-packs/' + ref.gallery,
    // any: piece entries from a track-pack JSON file, copied field by field here
    pieces: p.pieces.map((d: Record<string, any>) => ({
      id: d.id,
      name: d.name,
      sku: d.manufacturerSku,
      category: d.category,
      asset: '../track-packs/' + path.dirname(ref.path).replaceAll('\\', '/') + '/' + d.asset,
      parameters: d.geometry?.parameters || null,
      geometry: d.geometry?.derived || null,
      family: p.id,
      pack: ref.name,
      color,
      status: 'nominal',
      referenceMirror: ['reorient-same-piece', 'reorient-accessory'].includes(d.mirror?.mode),
      mirror: !!d.geometry && ['reorient-same-piece', 'reorient-accessory'].includes(d.mirror?.mode),
      notes: d.notes || [],
      referencePlan: d.referencePlan || null,
      referenceDimensions: d.publishedDimensions || null,
      sources: p.sources,
    })),
  };
});
fs.writeFileSync(
  path.join(__dirname, 'catalogue.js'),
  'window.TRACK_PACKS=' + JSON.stringify(packs).replaceAll('<', '\\u003c') + ';\n'
);
// The geometry code (track-packs/tools/geometry.ts) is imported by the app modules and bundled with them.
console.log(packs.length + ' packs bundled for offline use');
