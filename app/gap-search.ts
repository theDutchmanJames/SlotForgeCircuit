// Finds fixed pieces that join two open ends. It searches from both ends at once and looks for a place where
// the two halves meet, so eight pieces cost about as much as four from one side. Pure position arithmetic:
// the caller places the pieces it finds and checks them for real.

/** Where an open end is and which way it points, in mm and degrees. */
export interface End {
  x: number;
  y: number;
  heading: number;
}
/** What driving over one piece does, seen from the end it is joined to. */
export interface Move {
  dx: number;
  dy: number;
  turn: number;
}
export interface GapSearch {
  /** Each way across, as indexes into the moves, shortest first. */
  routes: number[][];
  /** Positions tried. */
  visited: number;
  /** The search stopped before every combination of `depth` pieces was tried. */
  limited: boolean;
}
interface State extends End {
  from: State | null;
  move: number;
}

const CELL = 0.5,
  rad = (d: number) => (d * Math.PI) / 180,
  wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
export const TOLERANCE_MM = 0.15,
  TOLERANCE_DEG = 0.1;

function ahead(s: End, m: Move): End {
  const c = Math.cos(rad(s.heading)),
    n = Math.sin(rad(s.heading));
  return { x: s.x + m.dx * c - m.dy * n, y: s.y + m.dx * n + m.dy * c, heading: wrap(s.heading + m.turn) };
}
/** Where you must have been for this move to bring you to s. */
function behind(s: End, m: Move): End {
  const heading = wrap(s.heading - m.turn),
    c = Math.cos(rad(heading)),
    n = Math.sin(rad(heading));
  return { x: s.x - m.dx * c + m.dy * n, y: s.y - m.dx * n - m.dy * c, heading };
}

export function searchGap(
  start: End,
  goal: End,
  moves: Move[],
  { depth = 8, budget = 300000, most = 40 } = {}
): GapSearch {
  const reach = Math.max(0, ...moves.map(m => Math.hypot(m.dx, m.dy))),
    first = (e: End): State => ({ ...e, from: null, move: -1 });
  // Level n of a side: every place n pieces can bring you, each place once.
  const sides = [
    { step: ahead, other: goal, levels: [[first(start)]], seen: new Set<string>() },
    { step: behind, other: start, levels: [[first(goal)]], seen: new Set<string>() },
  ];
  let visited = 0;
  function grow(side: (typeof sides)[number]): boolean {
    const level = side.levels.at(-1)!,
      left = depth - side.levels.length,
      next: State[] = [];
    if (visited + level.length * moves.length > budget) return false;
    for (const s of level)
      for (let i = 0; i < moves.length; i++) {
        visited++;
        const e = side.step(s, moves[i]);
        // Too far away for the pieces that are left.
        if (Math.hypot(e.x - side.other.x, e.y - side.other.y) > left * reach + 1) continue;
        // The same place again with the same number of pieces is only another order of them.
        const key = side.levels.length + '|' + [e.x, e.y, e.heading].map(v => Math.round(v * 50) || 0).join(',');
        if (side.seen.has(key)) continue;
        side.seen.add(key);
        next.push({ ...e, from: s, move: i });
      }
    side.levels.push(next);
    return true;
  }
  const cell = (v: number) => Math.floor(v / CELL),
    maps: Map<string, State[]>[] = [];
  // The goal side's places by position, for a quick look-up.
  function placesAt(n: number) {
    return (maps[n] ||= (() => {
      const map = new Map<string, State[]>();
      for (const s of sides[1].levels[n]) {
        const key = cell(s.x) + ',' + cell(s.y);
        if (map.has(key)) map.get(key)!.push(s);
        else map.set(key, [s]);
      }
      return map;
    })());
  }
  const routes: number[][] = [];
  for (let n = 1; n <= depth && moves.length; n++) {
    const fromStart = Math.ceil(n / 2),
      fromGoal = n - fromStart;
    for (const [i, need] of [fromStart, fromGoal].entries())
      while (sides[i].levels.length <= need) if (!grow(sides[i])) return { routes, visited, limited: true };
    const map = placesAt(fromGoal);
    for (const s of sides[0].levels[fromStart])
      for (let x = -1; x <= 1; x++)
        for (let y = -1; y <= 1; y++)
          for (const t of map.get(cell(s.x) + x + ',' + (cell(s.y) + y)) || []) {
            if (Math.hypot(s.x - t.x, s.y - t.y) >= TOLERANCE_MM) continue;
            if (Math.abs(wrap(s.heading - t.heading)) >= TOLERANCE_DEG) continue;
            const route: number[] = [];
            for (let q: State = s; q.from; q = q.from) route.unshift(q.move);
            for (let q: State = t; q.from; q = q.from) route.push(q.move);
            routes.push(route);
            if (routes.length >= most) return { routes, visited, limited: true };
          }
  }
  return { routes, visited, limited: false };
}
