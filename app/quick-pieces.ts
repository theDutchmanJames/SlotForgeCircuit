// The Favourites and Recent rows above the piece list, per pack.
// Recent keeps each tile in its place: placing a piece already shown changes nothing on screen,
// and a new piece takes the tile used longest ago, so the others never move under the pointer.

export const RECENT_SIZE = 6;
export const FAVOURITES_SIZE = 24;

/** slots: the tiles in screen order. lru: the same ids, most recently used first. */
export type Recent = { slots: string[]; lru: string[] };
export type RecentByPack = Record<string, Recent>;
export type FavouritesByPack = Record<string, string[]>;

const ids = (v: unknown, max: number) =>
  Array.isArray(v)
    ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x.length <= 300))].slice(0, max)
    : [];

/** Reads saved Recent rows. An older save, a plain list per pack (most recent first), still works. */
export function readRecent(raw: unknown): RecentByPack {
  const out: RecentByPack = Object.create(null);
  if (!raw || typeof raw !== 'object') return out;
  for (const [pack, v] of Object.entries(raw)) {
    if (Array.isArray(v)) {
      const list = ids(v, RECENT_SIZE);
      out[pack] = { slots: list, lru: list };
    } else if (v && typeof v === 'object') {
      const slots = ids((v as Recent).slots, RECENT_SIZE),
        lru = ids((v as Recent).lru, RECENT_SIZE).filter(id => slots.includes(id));
      out[pack] = { slots, lru: [...lru, ...slots.filter(id => !lru.includes(id))] };
    }
  }
  return out;
}

/** Records that a piece was placed. */
export function use(recent: RecentByPack, pack: string, id: string): RecentByPack {
  const now = recent[pack] || { slots: [], lru: [] },
    lru = [id, ...now.lru.filter(x => x !== id)];
  let slots = now.slots;
  if (!slots.includes(id)) {
    if (slots.length < RECENT_SIZE) slots = [...slots, id];
    else {
      const oldest = now.lru[now.lru.length - 1];
      slots = slots.map(x => (x === oldest ? id : x));
    }
  }
  return { ...recent, [pack]: { slots, lru: lru.filter(x => slots.includes(x)) } };
}

export function readFavourites(raw: unknown): FavouritesByPack {
  const out: FavouritesByPack = Object.create(null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [pack, v] of Object.entries(raw)) {
    const list = ids(v, FAVOURITES_SIZE);
    if (list.length) out[pack] = list;
  }
  return out;
}

/** Stars or unstars a piece. A new favourite goes at the end of the row. */
export function toggle(favourites: FavouritesByPack, pack: string, id: string): FavouritesByPack {
  const list = favourites[pack] || [],
    next = list.includes(id) ? list.filter(x => x !== id) : [...list, id].slice(-FAVOURITES_SIZE);
  return { ...favourites, [pack]: next };
}

/** The text beside a piece you own: “12 of 50 left”, “all 50 used” or “3 short of 50”. */
export function leftText(owned: number | undefined, used: number): string {
  if (!owned) return '';
  if (used > owned) return `${used - owned} short of ${owned}`;
  if (used === owned) return `all ${owned} used`;
  return `${owned - used} of ${owned} left`;
}
