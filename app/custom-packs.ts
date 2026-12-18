import * as F from './core.ts';

const STORAGE = 'slotforge.custom-library.v2';
/** The most custom pieces across all packs. Kept at 500: older versions refuse a larger library. */
const MAX_CUSTOM = 500;
// Every step adds one full road width: adjacent annular road edges coincide.
/** The shared dimensions of a pack's R1–R8 curves (saved as the R1 curve's parameters). */
export type CurveFamily = Required<Pick<SF.PieceParameters, 'innerRadiusMm' | 'widthMm' | 'angleDeg'>> &
  Partial<SF.PieceParameters>;
/** A curve of a pack's curve family: R1 is the family itself, each step one road width further out. */
function curveParameters(base: CurveFamily, number = 1): SF.PieceParameters & CurveFamily {
  if (!Number.isInteger(number) || number < 1 || number > 8) throw Error('Choose a radius from R1 to R8.');
  if (!base || typeof base !== 'object') throw Error('Set the curve family dimensions.');
  const p = {
    type: 'curve',
    innerRadiusMm: base.innerRadiusMm + (number - 1) * base.widthMm,
    widthMm: base.widthMm,
    angleDeg: base.angleDeg,
    laneCount: base.laneCount,
    laneSpacingMm: base.laneSpacingMm,
  };
  // A validated curve has its radius and angle.
  return F.validateDefinition({ id: 'custom:family-preview', name: 'Radius preview', parameters: p })
    .parameters as SF.PieceParameters & CurveFamily;
}
function name(value: unknown, fallback = 'My track pack'): string {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 100)
    throw Error('Pack names must be 1–100 characters.');
  return value.trim();
}
/** A piece as saved in a pack: everything but the geometry. */
function definition(d: SF.PieceDefinition): Omit<SF.PieceDefinition, 'geometry'> {
  return {
    id: d.id,
    name: d.name,
    sku: d.sku,
    pack: d.pack,
    family: d.family,
    parameters: d.parameters,
    color: d.color,
    status: d.status,
    mirror: d.mirror,
    ...(d.referenceImage ? { referenceImage: d.referenceImage } : {}),
    ...(d.catalogueFlip ? { catalogueFlip: true } : {}),
  };
}
// any: untrusted piece from a saved or imported pack, checked by validateDefinition() and here
function validatePiece(d: any): SF.PieceDefinition {
  const clean = F.validateDefinition(d);
  if (clean.parameters.type === 'freeform')
    throw Error(
      'FreeForm circuits belong in Track Library. Open the layout JSON instead of importing it as a piece pack.'
    );
  if (d.catalogueFlip !== undefined && typeof d.catalogueFlip !== 'boolean')
    throw Error('Saved piece orientation must be true or false.');
  if (d.catalogueFlip && !clean.mirror) throw Error('This saved piece does not support reflection.');
  return { ...clean, ...(d.catalogueFlip ? { catalogueFlip: true } : {}) };
}
// Pack-only orientation hint. Layouts still serialize the actual placement.flip.
function preferredFlip(d: Pick<SF.PieceDefinition, 'mirror' | 'catalogueFlip'>, mirror = false): boolean {
  return d.mirror !== false && !!d.catalogueFlip !== !!mirror;
}
/** A user's own track pack. curveFamily: the shared curve dimensions its R1–R8 curves are made from. */
export type CustomPack = {
  id: string;
  name: string;
  inLibrary: boolean;
  pieces: SF.PieceDefinition[];
  curveFamily?: CurveFamily;
};
/**
 * The user's own packs, and stock: how many of each piece they own, by inventory key
 * (design-tools.ts inventoryKey), for built-in and own pieces alike. Every track's parts list checks against it.
 */
export type CustomLibrary = {
  activePackId: string;
  packs: CustomPack[];
  stock?: Record<string, number>;
  /** Set when you deleted your last pack: the empty starter pack left behind stays out of sight. */
  hideStarter?: boolean;
};

/** Stock as saved: whole numbers from 0 to 100,000, at most 5,000 kinds; zero counts are left out. */
// any: untrusted stock from saved storage, checked here
function readStock(raw: any): Record<string, number> {
  if (raw == null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length > 5000)
    throw Error('Invalid owned-pieces stock.');
  const stock: Record<string, number> = Object.create(null);
  for (const [k, v] of Object.entries(raw)) {
    if (!k || k.length > 300 || !Number.isInteger(v) || (v as number) < 0 || (v as number) > 100000)
      throw Error('Owned quantities must be whole numbers from 0 to 100,000.');
    if (v) stock[k] = v as number;
  }
  return stock;
}
/** The library with one piece's owned count set (0 removes it). */
function setStock(library: CustomLibrary, key: string, count: number): CustomLibrary {
  const n = Math.min(100000, Math.max(0, Math.floor(Number(count) || 0))),
    stock = { ...(library.stock || {}) };
  if (n) stock[key] = n;
  else delete stock[key];
  return { ...library, stock: readStock(stock) };
}

function empty(): CustomLibrary {
  return {
    activePackId: 'custom',
    packs: [{ id: 'custom', name: 'Custom / unbranded', inLibrary: true, pieces: [] }],
  };
}
// any: untrusted custom library from saved storage, checked field by field here
function read(raw: any): CustomLibrary {
  if (raw == null) return empty();
  if (Array.isArray(raw))
    raw = {
      format: 'slotforge.custom-library',
      version: 2,
      activePackId: 'custom',
      packs: [{ id: 'custom', name: 'Custom / unbranded', inLibrary: true, pieces: raw }],
    };
  if (
    raw.format !== 'slotforge.custom-library' ||
    ![2, 3, 4].includes(raw.version) ||
    !Array.isArray(raw.packs) ||
    !raw.packs.length ||
    raw.packs.length > 100
  )
    throw Error('Invalid saved track pack library.');
  const ids = new Set<string>(),
    pieceIds = new Set<string>();
  let total = 0;
  // any: untrusted saved pack, checked here
  const packs: CustomPack[] = raw.packs.map((p: any): CustomPack => {
    if (
      !p ||
      typeof p.id !== 'string' ||
      !(p.id === 'custom' || /^custom-pack-[-\w]{1,100}$/.test(p.id)) ||
      ids.has(p.id) ||
      !Array.isArray(p.pieces) ||
      typeof p.inLibrary !== 'boolean'
    )
      throw Error('Invalid or duplicate custom pack.');
    ids.add(p.id);
    total += p.pieces.length;
    if (total > MAX_CUSTOM) throw Error(`The custom library supports up to ${MAX_CUSTOM} pieces.`);
    const pieces = p.pieces.map((d: unknown) => {
      const clean = validatePiece(d);
      if (!clean.id.startsWith('custom:') || pieceIds.has(clean.id))
        throw Error('Invalid or duplicate custom piece ID.');
      pieceIds.add(clean.id);
      return clean;
    });
    return {
      id: p.id,
      name: name(p.name),
      inLibrary: p.inLibrary,
      pieces,
      ...(p.curveFamily ? { curveFamily: curveParameters(p.curveFamily) } : {}),
    };
  });
  const stock = readStock(raw.stock);
  return {
    packs,
    activePackId: ids.has(raw.activePackId) ? raw.activePackId : packs[0].id,
    ...(Object.keys(stock).length ? { stock } : {}),
    ...(raw.hideStarter === true ? { hideStarter: true } : {}),
  };
}
/** The library as saved (format slotforge.custom-library). */
function serialize(library: CustomLibrary) {
  return {
    format: 'slotforge.custom-library',
    version: library.packs.some(p => p.pieces.some(d => d.parameters?.laneAdjustment))
      ? 4
      : library.packs.some(p => p.pieces.some(d => d.parameters?.squeeze))
        ? 3
        : 2,
    activePackId: library.activePackId,
    packs: library.packs.map(p => ({ ...p, pieces: p.pieces.map(definition) })),
    // Older versions of Circuit ignore stock, so the library version stays as it is.
    ...(library.stock && Object.keys(library.stock).length ? { stock: { ...library.stock } } : {}),
    ...(library.hideStarter ? { hideStarter: true } : {}),
  };
}
// any: untrusted pack JSON from an imported file, checked field by field here
function importPack(raw: any, library: CustomLibrary): CustomPack {
  if (
    raw?.format !== 'slotforge.custom-pack' ||
    ![1, 2, 3].includes(raw.version) ||
    !Array.isArray(raw.pieces) ||
    raw.pieces.length > MAX_CUSTOM
  )
    throw Error('Choose a SlotForge custom pack v1, v2 or v3 JSON file.');
  if (Object.hasOwn(raw, 'units') && raw.units !== 'mm') throw Error('Track packs support millimetres only.');
  if (
    library.packs.length >= 100 ||
    library.packs.reduce((sum, p) => sum + p.pieces.length, 0) + raw.pieces.length > MAX_CUSTOM
  )
    throw Error(`The library supports 100 custom packs and ${MAX_CUSTOM} custom pieces.`);
  const packName = name(raw.name, 'Imported track pack'),
    validated: SF.PieceDefinition[] = raw.pieces.map(validatePiece);
  if (new Set(validated.map(d => d.id)).size !== validated.length)
    throw Error('Duplicate piece IDs in the imported pack.');
  return {
    id: 'custom-pack-' + F.uid(),
    name: packName,
    inLibrary: true,
    ...(raw.curveFamily ? { curveFamily: curveParameters(raw.curveFamily) } : {}),
    pieces: validated.map(d => ({ ...d, id: 'custom:' + F.uid(), pack: packName })),
  };
}
/** A pack as a file to share (format slotforge.custom-pack). */
function exportPack(pack: Pick<CustomPack, 'name' | 'pieces' | 'curveFamily'>) {
  return {
    format: 'slotforge.custom-pack',
    version: pack.pieces.some(d => d.parameters?.laneAdjustment)
      ? 3
      : pack.pieces.some(d => d.parameters?.squeeze)
        ? 2
        : 1,
    name: name(pack.name),
    units: 'mm',
    ...(pack.curveFamily ? { curveFamily: curveParameters(pack.curveFamily) } : {}),
    pieces: pack.pieces.filter(d => d.parameters).map(d => ({ ...definition(validatePiece(d)), pack: pack.name })),
  };
}

function addRouted(
  library: CustomLibrary,
  raw: SF.PieceDefinition | null | undefined,
  { packId, packName = 'My routed sections', flip = false }: { packId?: string; packName?: string; flip?: boolean } = {}
) {
  const next = read(serialize(library));
  if (!raw?.parameters?.routed) throw Error('Choose a routed section to save.');
  if (next.packs.reduce((n, p) => n + p.pieces.length, 0) >= MAX_CUSTOM)
    throw Error(`The custom library supports up to ${MAX_CUSTOM} pieces. Export a pack before making room.`);
  let pack: CustomPack | undefined;
  if (packId && packId !== 'new') {
    pack = next.packs.find(p => p.id === packId);
    if (!pack) throw Error('The selected track pack is no longer available.');
  } else {
    if (next.packs.length >= 100) throw Error('The library supports up to 100 custom packs. Choose an existing pack.');
    pack = { id: 'custom-pack-' + F.uid(), name: name(packName), inLibrary: true, pieces: [] };
    next.packs.push(pack);
  }
  const d = validatePiece({ ...raw, id: 'custom:' + F.uid(), pack: pack.name, catalogueFlip: !!flip });
  pack.pieces.push(d);
  pack.inLibrary = true;
  next.activePackId = pack.id;
  return { library: next, pack, definition: d };
}
function removePieces(library: CustomLibrary, packId: string, ids: string[]): CustomLibrary {
  if (!Array.isArray(ids) || !ids.length || ids.some(id => typeof id !== 'string') || new Set(ids).size !== ids.length)
    throw Error('Choose one or more pieces to delete.');
  const pack = library.packs.find(p => p.id === packId);
  if (!pack) throw Error('This custom pack is no longer available.');
  const chosen = new Set(ids);
  if (ids.some(id => !pack.pieces.some(d => d.id === id)))
    throw Error('One of these pieces is no longer in this pack. Close this dialog and select the pieces again.');
  return {
    ...library,
    packs: library.packs.map(p => (p.id === packId ? { ...p, pieces: p.pieces.filter(d => !chosen.has(d.id)) } : p)),
  };
}
/** The library without one pack. Removing the last pack leaves the empty starter pack, which is hidden. */
function removePack(library: CustomLibrary, packId: string): CustomLibrary {
  if (!library.packs.some(p => p.id === packId)) throw Error('This pack is no longer available.');
  const packs = library.packs.filter(p => p.id !== packId),
    stock = library.stock && Object.keys(library.stock).length ? { stock: { ...library.stock } } : {};
  if (!packs.length) return { ...empty(), ...stock, hideStarter: true };
  return {
    ...library,
    packs,
    activePackId: packs.some(p => p.id === library.activePackId) ? library.activePackId : packs[0].id,
  };
}
/** The empty starter pack left after you deleted your last pack: kept for older versions of Circuit, not shown. */
function placeholder(library: CustomLibrary, p: { id: string; pieces: unknown[] }): boolean {
  return !!library.hideStarter && p.id === 'custom' && !p.pieces.length;
}
export {
  MAX_CUSTOM,
  removePack,
  placeholder,
  STORAGE,
  name,
  empty,
  read,
  serialize,
  importPack,
  exportPack,
  curveParameters,
  addRouted,
  preferredFlip,
  removePieces,
  readStock,
  setStock,
};
