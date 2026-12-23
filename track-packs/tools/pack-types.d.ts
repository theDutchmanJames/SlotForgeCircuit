// Shapes shared by the track-pack builders, validators and the design gallery (types only, nothing at run time).
// Dimension templates are SF.PieceParameters and derived geometry SF.PieceGeometry (app/types.d.ts).
/** A drawing: SVG body in millimetre coordinates and its bounds `[x, y, width, height]`. */
export interface Artwork {
  body: string;
  bounds: number[];
  geometry?: SF.PieceGeometry;
  /** Reference drawings: the nominal outline they stand for. */
  planning?: SF.PieceParameters;
}

/** The nominal geometry recorded on a piece. */
export interface NominalGeometry {
  template: string;
  parameters: SF.PieceParameters;
  derived: SF.PieceGeometry;
  status: string;
  [key: string]: unknown;
}

/** One line of a product's contents: a piece, or a described item without a piece. */
export interface ProductComponent {
  pieceId?: string;
  description?: string;
  quantity: number | null;
  [key: string]: unknown;
}

export interface Product {
  sku: string;
  name: string;
  contents: ProductComponent[];
  sourceIds?: string[];
  notes?: string[];
  [key: string]: unknown;
}

export interface Source {
  id: string;
  title: string;
  url: string;
  pages?: number[];
  note?: string;
  kind?: string;
  /** A local copy of the source, relative to the pack. */
  localReference?: string;
}

/** A source cited by page (Carrera). Other brands cite sources by id alone. */
export interface SourceRef {
  id: string;
  page?: number;
}

export interface SourceIssue {
  field: string;
  detail: string;
}

export interface PiecePreview {
  status: string;
  bounds: number[];
  units: string;
  representation?: string;
  [key: string]: unknown;
}

/** How a piece mirrors: reoriented, forbidden, or a separate counterpart piece. */
export interface PieceMirror {
  mode: string;
  pieceId?: string;
  note?: string;
  reason?: string;
  laneMapping?: string;
  relatedPieceId?: string;
}

export interface PieceEvidence<S = string> {
  sources: S[];
  identity?: string;
  geometry?: string;
  appearance?: string;
  missing?: string[];
  [key: string]: unknown;
}

/** Dimensions as the sources state them, apart from the nominal model. */
export type PublishedDimensions = Record<string, number | number[] | string | null>;

/** Sources that disagree on a value; the piece keeps every value until one is confirmed. */
export interface DataConflict {
  field: string;
  values: { value: number; sourceId?: string; sourceIds?: string[] }[];
  resolution?: string | null;
}

/**
 * A piece in a pack's `pieces` list; S is how its evidence cites sources. The optional fields at the end appear in
 * some brands only.
 */
export interface PackPiece<S = string> {
  id: string;
  revision: number;
  name: string;
  manufacturerSku: string;
  category: string;
  kind: string;
  systems: string[];
  asset: string;
  physicalTrackPieces: number | null;
  physicalAccessoryPieces: number | null;
  geometry: NominalGeometry | null;
  preview: PiecePreview;
  capabilities: Record<string, boolean>;
  mirror: PieceMirror;
  evidence: PieceEvidence<S>;
  notes: string[];
  publishedDimensions?: PublishedDimensions;
  assemblyInventory?: ProductComponent[];
  /** Kits drawn as one piece: the pieces they hold. */
  contents?: ProductComponent[];
  attachment?: { nominalAngleDeg?: number; angleDeg?: number; radiusMm?: number; [key: string]: unknown };
  endpointSystems?: string[];
  conflicts?: DataConflict[];
  [key: string]: unknown;
}

/** A track pack as written to pack.json. */
export interface TrackPack<S = string> {
  id: string;
  title: string;
  remark?: string;
  status: string;
  manufacturer: string;
  version: string;
  units?: string;
  modelScale?: string;
  trackSystem?: string;
  defaults: { laneSpacingMm?: number; [key: string]: unknown };
  scope: { basis: string; availability: string; excluded: string[]; [key: string]: unknown };
  sources: Source[];
  sourceIssues: SourceIssue[];
  pieces: PackPiece<S>[];
  products: Product[];
  outstanding: string[];
  /** SCX only: owner-reported measurements, kept apart from the published ones. */
  communityMeasurements?: {
    straightLengthsMm?: Record<string, number>;
    derivedSemicircleDiametersMm?: Record<string, number>;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

/** `[pieceId, title, subtitle]` of a featured drawing on the overview board. */
export type Featured = [string, string, string];

/** One passed check in a pack's validation.json. */
export interface CheckResult {
  name: string;
  result: string;
}

/** Options of a brand builder's `add(id, name, category, artwork, options)`. Each brand uses some of them. */
export interface PieceOptions<S = string> {
  sku?: string;
  /** Dimension template: the piece gets nominal geometry derived from it. */
  params?: SF.PieceParameters;
  /** Carrera: geometry already derived. */
  geometry?: NominalGeometry;
  geometryStatus?: string;
  kind?: string;
  systems?: string[];
  sources?: S[];
  /** Carrera: catalogue page of the default source. */
  page?: number;
  trackCount?: number | null;
  accessoryCount?: number | null;
  /** Whether the piece is road (snaps, has lanes) rather than a border or accessory. */
  road?: boolean;
  representation?: string;
  dimensions?: PublishedDimensions;
  mirror?: PieceMirror;
  notes?: string[];
  provisional?: boolean;
  /** Retail quantity of the piece's own product. */
  qty?: number | null;
  /** false: no product of its own. */
  product?: boolean;
  productNotes?: string[];
  /** Brand-specific fields copied onto the piece. */
  extra?: Record<string, unknown>;
}
