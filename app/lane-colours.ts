// Lane colours: one per lane, shared by the Track sheet, the lanes drawn on the track and the Live
// preview cars. Users may pick their own; they are kept as a preference, not in the track.

/** The colours lanes 1 to 8 start with. */
export const DEFAULTS = ['#e5484d', '#3b82f6', '#f5a524', '#30a46c', '#8e4ec6', '#12a594', '#e93d82', '#8d8d8d'];
const HEX = /^#[0-9a-f]{6}$/i;

/** Saved lane colours, checked: anything missing or not a #rrggbb colour falls back to its default. */
export function read(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : [];
  return DEFAULTS.map((d, i) => (typeof list[i] === 'string' && HEX.test(list[i]) ? list[i].toLowerCase() : d));
}
/** The colours with lane i (0-based) set to colour. */
export function set(colours: string[], i: number, colour: string): string[] {
  if (!Number.isInteger(i) || i < 0 || i >= DEFAULTS.length || !HEX.test(colour)) return colours;
  return colours.map((c, k) => (k === i ? colour.toLowerCase() : c));
}
/** Whether any colour differs from its default. */
export function changed(colours: string[]): boolean {
  return colours.some((c, i) => c !== DEFAULTS[i]);
}
/** The colour of lane i, repeating after eight lanes. */
export function of(colours: string[], i: number): string {
  return colours[i % colours.length];
}
/**
 * One lap of a route as SVG path data in world millimetres: its sampled points when it has them,
 * otherwise points every stepMm along it (at(d) gives the place at distance d). Where the lanes cross
 * over a route runs several laps; only its first is drawn, so each lane keeps its own colour.
 */
export function path(
  route: { lengthMm: number; laps?: number; points?: { p: number[]; d: number }[] },
  at: (d: number) => { x: number; y: number },
  stepMm = 10
): string {
  const lap = route.lengthMm / (route.laps || 1),
    n = Math.max(2, Math.ceil(lap / stepMm)),
    points: number[][] =
      route.points && route.points.length > 1
        ? route.points.filter(q => q.d <= lap + 1e-6).map(q => q.p)
        : Array.from({ length: n + 1 }, (_, i) => {
            const q = at((lap * i) / n);
            return [q.x, q.y];
          });
  // Drop points closer than a tenth of a millimetre: a long lap stays a manageable path.
  let last: number[] | null = null,
    d = '';
  for (const q of points) {
    if (last && Math.hypot(q[0] - last[0], q[1] - last[1]) < 0.1) continue;
    d += (d ? ' L ' : 'M ') + q[0].toFixed(1) + ' ' + q[1].toFixed(1);
    last = q;
  }
  return d;
}
