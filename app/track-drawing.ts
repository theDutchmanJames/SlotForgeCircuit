import * as F from './core.ts';
import * as XM from './track-exports.ts';
import type { TrackExportModel } from './track-exports.ts';
import type { PlanningData } from './planning-data.ts';

const G = F.G,
  NS = 'http://www.w3.org/2000/svg';
function transform(p: SF.Pose): string {
  return `translate(${p.x} ${p.y}) rotate(${p.angle}) scale(1 ${p.flip ? -1 : 1})`;
}
const drawBody = F.drawBody;
/** The bounds grown to take in the printed measurements. */
function measurementBounds(bounds: number[], planning: PlanningData | null | undefined): number[] {
  let [x, y, w, h] = bounds,
    x2 = x + w,
    y2 = y + h;
  for (const m of planning?.measurements || [])
    if (m.print)
      for (const p of [m.a, m.b]) {
        x = Math.min(x, p[0] - 100);
        y = Math.min(y, p[1] - 60);
        x2 = Math.max(x2, p[0] + 100);
        y2 = Math.max(y2, p[1] + 60);
      }
  return [x, y, x2 - x, y2 - y];
}
// Power base, taps and test points, so the test sheet can be read against the picture.
function powerMarks(model: TrackExportModel): string {
  const saved = model.layout.workspace?.power;
  if (!saved) return '';
  const a = F.Power.analyse(model.network, model.pieces, model.definitions, saved);
  return F.Power.svg(F.Power.marks(a, model.network, F.at));
}
/** The track as one SVG picture for the PDF report. */
function pdfDiagram(raw: any): { width: number; height: number; svg: string } {
  const model = XM.build(raw),
    table = model.routed.sections || model.routed.planningSections ? model.layout.workspace?.spaceGuide : null,
    b = measurementBounds(F.Routed.tableBounds(model.summary.bounds, table), model.layout.workspace?.planning),
    limit = 2400,
    pad = 30,
    scale = (limit - pad * 2) / Math.max(b[2], b[3], 1),
    width = Math.max(1, Math.ceil(b[2] * scale + pad * 2)),
    height = Math.max(1, Math.ceil(b[3] * scale + pad * 2));
  const scene =
    F.Routed.drawTable(table, true) +
    model.pieces
      .map(p => `<g transform="${transform(p)}">${drawBody(model.definitions[p.definitionId], true)}</g>`)
      .join('') +
    F.Planning.draw(model.layout.workspace?.planning, true) +
    powerMarks(model);
  return {
    width,
    height,
    svg: `<svg xmlns="${NS}" width="${width}" height="${height}" viewBox="${b[0] - pad / scale} ${b[1] - pad / scale} ${width / scale} ${height / scale}">${scene}</svg>`,
  };
}
export { drawBody as body, pdfDiagram };
