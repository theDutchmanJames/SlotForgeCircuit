import type { Board } from './table-boards.ts';

/** Stock-sheet planning settings, saved with a board-built table (shape.planning). */
export interface StockSettings {
  version: 1;
  sheetLengthMm: number;
  sheetWidthMm: number;
  marginMm: number;
  gapMm: number;
  allowRotation: boolean;
  transportLengthMm: number;
  transportWidthMm: number;
}
/** A board split to fit the stock, as suggest() reports it. */
export interface StockSplit {
  id: string;
  name: string;
  rows: number;
  columns: number;
  panels: number;
}
/** A panel that cannot be split or placed, and why. */
export interface StockProblem {
  id: string;
  name: string;
  number?: number;
  reason: string;
}
/** A panel placed on a sheet; x, y in millimetres from the sheet corner. */
export interface StockPlacement {
  id: string;
  name: string;
  number: number;
  x: number;
  y: number;
  lengthMm: number;
  widthMm: number;
  rotationDeg: number;
}
export interface StockSheet {
  number: number;
  placements: StockPlacement[];
}
/** What pack() returns: the cutting plan. */
export interface StockPlan {
  settings: StockSettings;
  sheets: StockSheet[];
  unplaced: StockProblem[];
  panelAreaMm2: number;
  stockAreaMm2: number;
  utilization: number;
  algorithm: string;
  /** No plan can do with fewer sheets: the panels' surface alone needs this many. */
  fewest: boolean;
}
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
type Numbered = Board & { number: number };

const EPS = 1e-7,
  defaults: StockSettings = {
    version: 1,
    sheetLengthMm: 2440,
    sheetWidthMm: 1220,
    marginMm: 10,
    gapMm: 6,
    allowRotation: true,
    transportLengthMm: 2440,
    transportWidthMm: 1220,
  };
// any: untrusted saved stock-sheet settings, checked here
function settings(raw: any = defaults): StockSettings {
  if (
    !raw ||
    typeof raw !== 'object' ||
    Array.isArray(raw) ||
    Object.keys(raw).some(k => !Object.hasOwn(defaults, k)) ||
    raw.version !== 1 ||
    typeof raw.allowRotation !== 'boolean'
  )
    throw Error('Choose supported stock-sheet planning settings.');
  const out = { ...raw };
  for (const key of ['sheetLengthMm', 'sheetWidthMm', 'transportLengthMm', 'transportWidthMm'])
    if (!Number.isFinite(out[key]) || out[key] < 10 || out[key] > 50000)
      throw Error('Sheet and transport dimensions must be between 10 and 50,000 mm.');
  for (const key of ['marginMm', 'gapMm'])
    if (!Number.isFinite(out[key]) || out[key] < 0 || out[key] > 1000)
      throw Error('Sheet margin and panel gap must be between 0 and 1,000 mm.');
  if (Math.min(out.sheetLengthMm, out.sheetWidthMm) - 2 * out.marginMm < 10)
    throw Error('Leave at least 10 mm of usable sheet width after margins.');
  return out;
}
function checkBoards(boards: Board[]) {
  if (!Array.isArray(boards) || !boards.length || boards.length > 128) throw Error('Plan between 1 and 128 panels.');
  const ids = new Set<string>();
  for (const b of boards) {
    if (
      !b ||
      typeof b.id !== 'string' ||
      ids.has(b.id) ||
      !Number.isFinite(b.lengthMm) ||
      !Number.isFinite(b.widthMm) ||
      b.lengthMm < 10 ||
      b.widthMm < 10 ||
      b.lengthMm > 50000 ||
      b.widthMm > 50000 ||
      !Number.isFinite(b.x) ||
      !Number.isFinite(b.y)
    )
      throw Error('Panel dimensions and identities are invalid.');
    ids.add(b.id);
  }
}
function fits(w: number, h: number, l: number, d: number, rotate = true) {
  return (w <= l + EPS && h <= d + EPS) || (rotate && h <= l + EPS && w <= d + EPS);
}
function issues(b: Board, s: StockSettings) {
  const out: string[] = [];
  if (!fits(b.lengthMm, b.widthMm, s.sheetLengthMm - 2 * s.marginMm, s.sheetWidthMm - 2 * s.marginMm, s.allowRotation))
    out.push('does not fit the usable sheet');
  if (!fits(b.lengthMm, b.widthMm, s.transportLengthMm, s.transportWidthMm)) out.push('exceeds the transport limits');
  return out;
}
function suggest(boards: Board[], raw: unknown) {
  checkBoards(boards);
  const s = settings(raw),
    out: Board[] = [],
    changed: StockSplit[] = [],
    blocked: StockProblem[] = [],
    used = new Set(boards.map(b => b.id));
  for (const b of boards) {
    const problems = issues(b, s);
    if (!problems.length) {
      out.push({ ...b });
      continue;
    }
    if (b.locked) {
      out.push({ ...b });
      blocked.push({ id: b.id, name: b.name, reason: 'Unlock this board before splitting: ' + problems.join('; ') });
      continue;
    }
    const stock = [[s.sheetLengthMm - 2 * s.marginMm, s.sheetWidthMm - 2 * s.marginMm]];
    if (s.allowRotation) stock.push(stock[0].slice().reverse());
    const transport = [
        [s.transportLengthMm, s.transportWidthMm],
        [s.transportWidthMm, s.transportLengthMm],
      ],
      candidates = [];
    for (const [sw, sh] of stock)
      for (const [tw, th] of transport) {
        const nx = Math.max(1, Math.ceil(b.lengthMm / Math.min(sw, tw) - 1e-12)),
          ny = Math.max(1, Math.ceil(b.widthMm / Math.min(sh, th) - 1e-12)),
          w = b.lengthMm / nx,
          h = b.widthMm / ny;
        if (w >= 10 && h >= 10 && fits(w, h, sw, sh, false) && fits(w, h, tw, th, false))
          candidates.push({ nx, ny, count: nx * ny, seams: (nx - 1) * b.widthMm + (ny - 1) * b.lengthMm });
      }
    candidates.sort((a, b) => a.count - b.count || a.seams - b.seams || a.nx - b.nx);
    const best = candidates[0];
    if (!best) throw Error('No valid rectangular split for ' + b.name + '. Increase the size limits.');
    if (out.length + best.count + (boards.length - boards.indexOf(b) - 1) > 128)
      throw Error('These limits would require more than 128 panels. Increase the limits or simplify the table.');
    for (let y = 0; y < best.ny; y++)
      for (let x = 0; x < best.nx; x++) {
        const x0 = b.x + (b.lengthMm * x) / best.nx,
          x1 = b.x + (b.lengthMm * (x + 1)) / best.nx,
          y0 = b.y + (b.widthMm * y) / best.ny,
          y1 = b.y + (b.widthMm * (y + 1)) / best.ny,
          base = b.id.slice(0, 65) + '-split-' + (y + 1) + '-' + (x + 1);
        let id = base,
          n = 1;
        while (used.has(id)) id = base + '-' + n++;
        used.add(id);
        out.push({
          ...b,
          id,
          name: String(b.name).slice(0, 65) + ' ' + (y + 1) + '.' + (x + 1),
          x: x0,
          y: y0,
          lengthMm: x1 - x0,
          widthMm: y1 - y0,
        });
      }
    changed.push({ id: b.id, name: b.name, rows: best.ny, columns: best.nx, panels: best.count });
  }
  return { boards: out, changed, blocked, settings: s };
}
function pack(boards: Board[], raw: unknown): StockPlan {
  checkBoards(boards);
  const s = settings(raw),
    usableW = s.sheetLengthMm - 2 * s.marginMm,
    usableH = s.sheetWidthMm - 2 * s.marginMm;
  const eligible: Numbered[] = [],
    unplaced: StockProblem[] = [];
  boards.forEach((b, i) => {
    const reason = issues(b, s);
    if (reason.length) unplaced.push({ id: b.id, name: b.name, number: i + 1, reason: reason.join('; ') });
    else eligible.push({ ...b, number: i + 1 });
  });
  const contained = (a: Rect, b: Rect) =>
    a.x >= b.x - EPS && a.y >= b.y - EPS && a.x + a.w <= b.x + b.w + EPS && a.y + a.h <= b.y + b.h + EPS;
  function attempt(order: Numbered[]): StockSheet[] {
    const sheets: { free: Rect[]; placements: StockPlacement[] }[] = [];
    for (const b of order) {
      // Set by search(), which TypeScript does not follow: assert the type so the checks below narrow it.
      let choice = null as {
        index: number;
        f: Rect;
        v: { w: number; h: number; rotationDeg: number };
        w: number;
        h: number;
        score: number[];
      } | null;
      const variants = [{ w: b.lengthMm, h: b.widthMm, rotationDeg: 0 }];
      if (s.allowRotation && b.lengthMm !== b.widthMm) variants.push({ w: b.widthMm, h: b.lengthMm, rotationDeg: 90 });
      function search(sheet: (typeof sheets)[number], index: number) {
        for (const f of sheet.free)
          for (const v of variants) {
            const w = v.w + s.gapMm,
              h = v.h + s.gapMm;
            if (w > f.w + EPS || h > f.h + EPS) continue;
            const score = [Math.min(f.w - w, f.h - h), Math.max(f.w - w, f.h - h), index, f.y, f.x, v.rotationDeg];
            if (
              !choice ||
              score.some(
                (n, i) =>
                  n < choice!.score[i] - EPS && score.slice(0, i).every((q, j) => Math.abs(q - choice!.score[j]) <= EPS)
              )
            )
              choice = { index, f, v, w, h, score };
          }
      }
      sheets.forEach(search);
      if (!choice) {
        const sheet = {
          free: [{ x: 0, y: 0, w: usableW + s.gapMm, h: usableH + s.gapMm }],
          placements: [] as StockPlacement[],
        };
        sheets.push(sheet);
        search(sheet, sheets.length - 1);
      }
      if (!choice) throw Error('Unable to place a validated panel.');
      const sheet = sheets[choice.index],
        r = { x: choice.f.x, y: choice.f.y, w: choice.w, h: choice.h },
        remaining: Rect[] = [];
      for (const f of sheet.free) {
        if (r.x >= f.x + f.w - EPS || r.x + r.w <= f.x + EPS || r.y >= f.y + f.h - EPS || r.y + r.h <= f.y + EPS) {
          remaining.push(f);
          continue;
        }
        if (r.x > f.x + EPS) remaining.push({ ...f, w: r.x - f.x });
        if (r.x + r.w < f.x + f.w - EPS) remaining.push({ ...f, x: r.x + r.w, w: f.x + f.w - r.x - r.w });
        if (r.y > f.y + EPS) remaining.push({ ...f, h: r.y - f.y });
        if (r.y + r.h < f.y + f.h - EPS) remaining.push({ ...f, y: r.y + r.h, h: f.y + f.h - r.y - r.h });
      }
      sheet.free = remaining.filter(
        (f, i) => !remaining.some((q, j) => i !== j && contained(f, q) && (!contained(q, f) || j < i))
      );
      sheet.placements.push({
        id: b.id,
        name: b.name,
        number: b.number,
        x: r.x + s.marginMm,
        y: r.y + s.marginMm,
        lengthMm: choice.v.w,
        widthMm: choice.v.h,
        rotationDeg: choice.v.rotationDeg,
      });
    }
    return sheets.map((sheet, i) => ({ number: i + 1, placements: sheet.placements }));
  }
  const sorted = (fn: (b: Numbered) => number) => eligible.slice().sort((a, b) => fn(b) - fn(a) || a.number - b.number),
    attempts = [
      sorted(b => b.lengthMm * b.widthMm),
      sorted(b => Math.max(b.lengthMm, b.widthMm)),
      sorted(b => b.lengthMm + b.widthMm),
    ].map(attempt);
  // Each panel takes its own size plus one gap, on a sheet that is one gap larger.
  const needed = Math.ceil(
    eligible.reduce((n, b) => n + (b.lengthMm + s.gapMm) * (b.widthMm + s.gapMm), 0) /
      ((usableW + s.gapMm) * (usableH + s.gapMm)) -
      1e-9
  );
  attempts.sort((a, b) => a.length - b.length);
  let sheets = attempts[0],
    tried = attempts.length;
  // Other orders can save a sheet. Shuffled the same way every time, so a plan never changes by itself.
  const most = Math.min(600, Math.round(60000 / Math.max(1, eligible.length ** 1.5)));
  let seed = 20261221;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  while (sheets.length > needed && tried < most) {
    const weight = new Map(eligible.map(b => [b, b.lengthMm * b.widthMm * (0.4 + random())])),
      next = attempt(sorted(b => weight.get(b)!));
    tried++;
    if (next.length < sheets.length) sheets = next;
  }
  const panelAreaMm2 = eligible.reduce((n, b) => n + b.lengthMm * b.widthMm, 0),
    stockAreaMm2 = sheets.length * s.sheetLengthMm * s.sheetWidthMm;
  return {
    settings: s,
    sheets,
    unplaced,
    panelAreaMm2,
    stockAreaMm2,
    utilization: stockAreaMm2 ? panelAreaMm2 / stockAreaMm2 : 0,
    algorithm: 'rectangular-best-short-side-fit; best of ' + tried + ' orderings; not guaranteed optimal',
    fewest: sheets.length <= needed,
  };
}
export { defaults, settings, issues, suggest, pack };
