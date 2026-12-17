// Starting measurements for copying a catalogue piece that has only a picture.
// The catalogue has no verified shape for these, so this is a guess from the piece's name,
// its published sizes and the measured pieces of the same pack. The user measures and adjusts.

/** A catalogue entry as far as a guess needs it: a picture-only piece has no parameters. */
export type GuessSource = {
  name: string;
  parameters?: SF.PieceParameters | null;
  referenceDimensions?: {
    widthMm?: number;
    roadWidthMm?: number;
    lengthMm?: number;
    roadLengthMm?: number;
    innerRadiusMm?: number;
    angleDeg?: number;
  } | null;
  notes?: string[] | string;
};
/** What a guess fills in: the piece form's shape and its measurements. */
export type Guess = {
  /** The piece form's Shape choice (straight, curve, lane-left/right/both, straight-border, curve-border). */
  shape: string;
  parameters: SF.PieceParameters;
};

const BORDER_WIDTH_MM = 50;
const number = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 10000 ? v : undefined);
const notesOf = (s: GuessSource) => (Array.isArray(s.notes) ? s.notes.join(' ') : s.notes || '');

/** The road of the pack: its standard straight, or any measured two-lane straight. */
function road(pack: GuessSource[]): Pick<SF.PieceParameters, 'widthMm' | 'laneCount' | 'laneSpacingMm' | 'lengthMm'> {
  const straights = pack
      .map(d => d.parameters)
      .filter((p): p is SF.PieceParameters => p?.type === 'straight' && !p.laneChange && !!p.laneCount),
    // The most common road width and lane count is the pack's own road.
    best = straights.find(p => p.laneCount === 2) ||
      straights[0] || { type: 'straight', widthMm: 156, laneCount: 2, laneSpacingMm: 78, lengthMm: 350 };
  const longest = Math.max(...straights.filter(p => p.widthMm === best.widthMm).map(p => p.lengthMm || 0), 0);
  return {
    widthMm: best.widthMm,
    laneCount: best.laneCount || 2,
    laneSpacingMm: best.laneSpacingMm || best.widthMm / 2,
    lengthMm: longest || best.lengthMm || 350,
  };
}
/** The inner road edge of radius n in the pack, from its measured curves. */
function radius(pack: GuessSource[], n: number, width: number): number | undefined {
  const curves = pack
    .map(d => ({ name: d.name, p: d.parameters }))
    .filter(x => x.p?.type === 'curve' && x.p.innerRadiusMm && x.p.widthMm === width);
  const same = curves.find(x => new RegExp('\\bR' + n + '\\b').test(x.name));
  if (same) return same.p!.innerRadiusMm;
  // Each further radius is one road width out in most systems.
  const any = curves.map(x => ({ r: Number(/\bR(\d)\b/.exec(x.name)?.[1]), p: x.p! })).find(x => x.r);
  return any ? any.p.innerRadiusMm! + (n - any.r) * width : undefined;
}
/** A published length in the notes, such as "350 mm length published" or "Published length 525 mm". */
function publishedLength(text: string): number | undefined {
  const m =
    /(\d+(?:\.\d+)?)\s*mm\s+length/i.exec(text) ||
    /length\s+(\d+(?:\.\d+)?)\s*mm/i.exec(text) ||
    /(\d+(?:\.\d+)?)\s*mm/i.exec(text);
  return m ? number(Number(m[1])) : undefined;
}

/**
 * Starting measurements to copy a piece from: its own parameters when it has them, otherwise a guess
 * from its name, published sizes and the pack's measured road. Always a shape the piece form can build.
 */
export function startingShape(source: GuessSource, pack: GuessSource[]): Guess {
  if (source.parameters && source.parameters.type !== 'reference') {
    const p = source.parameters;
    return { shape: p.laneChange ? 'lane-' + p.laneChange : p.type, parameters: p };
  }
  const name = source.name,
    dims = source.referenceDimensions || {},
    base = road(pack),
    text = notesOf(source),
    border = /\bborder\b/i.test(name),
    side: SF.PieceParameters['side'] = /\binner\b/i.test(name) ? 'inner' : 'outer',
    angle = number(dims.angleDeg) || number(Number(/(\d+(?:\.\d+)?)\s*°/.exec(name)?.[1])),
    r = Number(/\bR(\d)\b/.exec(name)?.[1]) || 0,
    curve = !!angle && (!!r || /curve|hairpin|banked|crossover/i.test(name)) && !/crossroads/i.test(name);
  if (curve) {
    const roadInner = number(dims.innerRadiusMm) || radius(pack, r || 2, base.widthMm) || 214;
    if (border) {
      const width = number(dims.widthMm) || BORDER_WIDTH_MM;
      return {
        shape: 'curve-border',
        parameters: {
          type: 'curve-border',
          side,
          widthMm: width,
          angleDeg: angle,
          innerRadiusMm: side === 'outer' ? roadInner + base.widthMm : Math.max(1, roadInner - width),
        },
      };
    }
    const lanes = /single[- ]lane/i.test(name) ? 1 : base.laneCount;
    return {
      shape: 'curve',
      parameters: {
        type: 'curve',
        innerRadiusMm: roadInner,
        angleDeg: angle,
        widthMm: lanes === 1 ? base.laneSpacingMm! : base.widthMm,
        laneCount: lanes,
        laneSpacingMm: base.laneSpacingMm,
      },
    };
  }
  const length =
    number(dims.roadLengthMm) ||
    number(dims.lengthMm) ||
    publishedLength(text) ||
    publishedLength(name) ||
    base.lengthMm!;
  if (border)
    return {
      shape: 'straight-border',
      parameters: { type: 'straight-border', side, lengthMm: length, widthMm: number(dims.widthMm) || BORDER_WIDTH_MM },
    };
  const change = /lane chang|pit|chicane/i.test(name)
    ? /double/i.test(name)
      ? 'both'
      : /\bright\b/i.test(name)
        ? 'right'
        : 'left'
    : '';
  if (change)
    return {
      shape: 'lane-' + change,
      parameters: {
        type: 'straight',
        laneChange: change as SF.PieceParameters['laneChange'],
        lengthMm: length,
        widthMm: base.widthMm,
        laneCount: 2,
        laneSpacingMm: base.laneSpacingMm,
        switchStartMm: Math.round(length * 0.2),
        switchEndMm: Math.round(length * 0.8),
      },
    };
  return {
    shape: 'straight',
    parameters: {
      type: 'straight',
      lengthMm: length,
      widthMm: number(dims.roadWidthMm) || base.widthMm,
      laneCount: base.laneCount,
      laneSpacingMm: base.laneSpacingMm,
    },
  };
}
