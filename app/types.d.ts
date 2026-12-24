// Shapes of Circuit's data, for type checking only (`npm run typecheck`). Nothing here runs or ships
// in a way that changes the app. Refer to these from JSDoc as e.g. `/** @param {SF.PlacedPiece} p */`.
// When a file moves to TypeScript these become ordinary exported types; see docs/typescript.md.

declare namespace SF {
  /** A position in millimetres: [x, y]. */
  type Point = [number, number];

  /** Where a piece sits: position in millimetres, rotation in degrees, and reflection. */
  interface Pose {
    x: number;
    y: number;
    /** Degrees. */
    angle: number;
    flip?: boolean;
  }

  /** Piece definitions by id, as a layout and the catalogue keep them. */
  type Definitions = Record<string, PieceDefinition>;

  /** Heights for a piece that rises or falls (app/elevation.ts). */
  interface Elevation {
    version: 1;
    startMm: number;
    endMm: number;
    thicknessMm: number;
    clearanceMm: number;
  }

  /** One piece placed on the track, as saved in a layout. */
  interface PlacedPiece extends Pose {
    id: string;
    definitionId: string;
    flip: boolean;
    locked?: boolean;
    groupId?: string;
    elevation?: Elevation;
    /** Joints you accepted although the ends do not quite meet; kept on one of the two pieces. */
    joins?: SlackJoin[];
  }
  /** End `index` of this piece counts as joined to end `toIndex` of piece `to`. */
  interface SlackJoin {
    index: number;
    to: string;
    toIndex: number;
  }

  /**
   * The shape of a track piece (track-packs/tools/geometry.ts derives its drawing from these).
   * Which fields are set depends on `type`; packs may add their own, hence the open index.
   */
  interface PieceParameters {
    type: string;
    /** Every piece has a width (core.ts validateDefinition() checks it). */
    widthMm: number;
    /** Straights, straight borders and trackside items. */
    lengthMm?: number;
    /** Curves and curve borders. */
    innerRadiusMm?: number;
    angleDeg?: number;
    /** Lanes as saved: a count and spacing, or explicit offsets (geometry.ts resolve() turns the first into the second). */
    laneCount?: number;
    laneSpacingMm?: number;
    /** Every piece with slots once resolved; borders and trackside items have none. */
    laneOffsetsMm?: number[];
    /** Slots that move along a straight or curve (a crossover, a squeeze): per lane, [fraction, offset] knots. */
    laneRoutes?: number[][][];
    /** A road without slots (Carrera Hybrid): its one lane is the driving line down the middle. */
    slotless?: true;
    /** Adapters: the far end belongs to another track system, of this width. */
    endFamily?: string;
    endWidthMm?: number;
    /** Track pieces of several parts or roads (track-packs/tools/shaped.ts): roads, pit branches, outline. */
    roads?: import('../track-packs/tools/shaped.ts').ShapedRoadInput[];
    spurs?: import('../track-packs/tools/shaped.ts').ShapedSpur[];
    outline?: number[][];
    /** Straight borders that run out at one end ('in' grows from the start, 'out' shrinks), to narrowMm. */
    taper?: 'in' | 'out';
    narrowMm?: number;
    /** Markings and housings (track-packs/tools/details.ts): a marking, a housing [x, y, w, h], its label, a colour. */
    detail?: string;
    box?: number[];
    label?: string;
    tint?: string;
    /** Routed wood only: the routing profile. */
    routed?: RoutedProfile;
    /** Flowing routed curves only. */
    controlPointsMm?: number[][];
    squeeze?: import('./routed-editor.ts').RoutedSqueeze;
    foldOverride?: true;
    /** Borders: which edge of the road they line. */
    side?: 'inner' | 'outer';
    /** Lane changers (straights only): which way cars can cross, and where. */
    laneChange?: 'left' | 'right' | 'both';
    switchStartMm?: number;
    switchEndMm?: number;
    /** From the switch start to where its straight diagonal meets the lane (and the same at the end); left out for one long S. */
    switchEaseMm?: number;
    /** Plastic track with moved slots (app/plastic-lanes.ts settings()). */
    laneAdjustment?: PlasticLaneAdjustment;
    /** FreeForm circuits: the whole drawn model (app/freeform.ts). */
    freeform?: import('./freeform.ts').FreeformModel;
    // any: pieces arrive from saved and imported files and packs; validateDefinition checks the known keys
    [key: string]: any;
  }

  /** A track piece in a pack or catalogue, placed on the track as a PlacedPiece. */
  interface PieceDefinition {
    id: string;
    name: string;
    sku: string;
    pack: string;
    family: string;
    parameters: PieceParameters;
    geometry: PieceGeometry;
    color: string;
    status: string;
    mirror: boolean;
    catalogueFlip?: boolean;
  }

  /** How routed wood track is cut (app/routed.ts settings()); all sizes in millimetres. */
  interface RoutedProfile {
    /** Set only for tabletop routing; individual pieces leave it out. */
    constructionMode?: 'table';
    laneCount: number;
    laneSpacingMm: number;
    innerClearanceMm: number;
    outerClearanceMm: number;
    slotWidthMm: number;
    slotDepthMm: number;
    conductor: 'braid' | 'tape';
    conductorWidthMm: number;
    conductorGapMm: number;
    conductorThicknessMm: number;
    adhesiveThicknessMm: number;
    recessDepthMm: number;
    boardThicknessMm: number;
    minRadiusMm: number;
    /** Percent. */
    allowancePct: number;
  }

  /**
   * A table that isn't a plain rectangle (app/table-shape.ts): an L with one corner cut out, or a
   * table built from boards (app/table-boards.ts).
   */
  interface TableShape {
    type: 'l' | 'boards';
    /** L-table: the corner that is cut out, and its size. */
    corner?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
    cutoutLengthMm?: number;
    cutoutWidthMm?: number;
    /** Board-built table. */
    version?: 1;
    boards?: import('./table-boards.ts').Board[];
    planning?: import('./table-stock.ts').StockSettings;
  }

  /** A piece's drawing, derived from its parameters (track-packs/tools/geometry.ts). */
  interface PieceGeometry {
    outlineSvgPath: string;
    /** [x, y, width, height] in millimetres. */
    boundsMm: number[];
    lanePaths: LanePath[];
    connectors: Connector[];
    /** Length along the middle of the road; 0 for borders, reference pieces and an open FreeForm circuit. */
    centrelineLengthMm: number;
    /** Lane changers: the crossing routes (track-packs/tools/geometry.ts switchingPaths()). */
    alternateLanePaths?: AlternateLanePath[];
    /** The dashes between the slots of a road with lane changers, clear of the changing slot. */
    centreDashSvgPath?: string;
    previewRouting?: string;
    /** Routed and FreeForm pieces: the outline as points, used instead of the template's shape. */
    sampledOutline?: number[][];
    /** Pieces with more than one road: which ends each road runs between (default [[0, 1]]). */
    through?: number[][];
    /** Pit lane branches: the path from a lane to the branch's own end. */
    branches?: { id: string; d: string; lengthMm: number; laneIndex: number }[];
    // Many files read per-kind extra fields (FreeForm, routed, elevation); naming them all is a larger change.
    // any: geometry also arrives in saved files and the pack catalogue; the extra fields are not named yet
    [key: string]: any;
  }

  /** A straight part of a lane path, from `from` to `to` (points are [x, y] in millimetres). */
  interface LineSegment {
    type: 'line';
    from: number[];
    to: number[];
    /** Set on route segments (core.ts worldSegments()) and lane changer routes; piece lanes leave it out. */
    lengthMm?: number;
  }

  /** A circular part of a lane path: centre, radius, and the angles it starts at and turns through (degrees). */
  interface ArcSegment {
    type: 'arc';
    center: number[];
    radiusMm: number;
    startAngleDeg: number;
    sweepDeg: number;
    /** Set on route segments (core.ts worldSegments()); piece lanes leave it out. */
    lengthMm?: number;
  }

  /** The crossing of a lane changer: a cubic Bézier curve (track-packs/tools/geometry.ts switchingPaths()). */
  interface CubicSegment {
    type: 'cubic';
    from: number[];
    control1: number[];
    control2: number[];
    to: number[];
    lengthMm: number;
  }

  /** A sampled lane (flowing routed curves, FreeForm, plastic track with moved slots). */
  interface PolylineSegment {
    type: 'polyline';
    samplingTargetMm: number;
    points: number[][];
    distancesMm: number[];
    headingsDeg: number[];
    curvaturesPerMm: number[];
    /** Where each sample sits along the reference line, 0 to 1. */
    referenceFractions: number[];
    lengthMm: number;
  }

  /** One part of a lane path, in the piece's own coordinates (or the world's, on a route); `type` says which. */
  type LaneSegment = LineSegment | ArcSegment | PolylineSegment;

  /** One part of a lane changer's crossing route (AlternateLanePath). */
  type SwitchSegment = LineSegment | CubicSegment;

  /** What every slot path across a piece has: from connector a to connector b. */
  interface LanePathBase {
    id: string;
    start: number[];
    end: number[];
    lengthMm: number;
    /** SVG path data. */
    d: string;
    // any: extra per-kind lane fields, also read from saved files and the pack catalogue (see PieceGeometry)
    [key: string]: any;
  }

  /** The path of one slot across a piece, from connector a to connector b. */
  interface LanePath extends LanePathBase {
    segments: LaneSegment[];
  }

  /** A lane changer's crossing from one lane to the other. */
  interface AlternateLanePath extends LanePathBase {
    segments: SwitchSegment[];
    fromLaneIndex: number;
    toLaneIndex: number;
    switchSvgPath: string;
  }

  /** Where a slot meets a connector. */
  interface ConnectorLane {
    pathId: string;
    position: number[];
  }

  /** A piece end that joins another piece, in the piece's own coordinates. */
  interface Connector {
    /** 'a', 'b', … */
    id?: string;
    position: Point;
    /** Degrees, pointing away from the piece. */
    outwardAngleDeg: number;
    lanes: ConnectorLane[];
    /** The road width at this end, when it differs from the piece's. */
    widthMm?: number;
    /** An adapter's far end: the track system it joins. */
    family?: string;
    /** How far along the piece the end is, 0 to 1, for its height (ends other than a and b). */
    along?: number;
    /** A pit lane branch's own end. */
    branch?: boolean;
  }

  /** Plastic track whose slots spread or squeeze mid-piece (app/plastic-lanes.ts settings()). */
  interface PlasticLaneAdjustment {
    version: 1;
    mode: 'squeeze' | 'spread';
    /** Slot spacing at the middle of the piece. */
    spacingMm: number;
    /** Straights always spread from the centre; corners may keep the inner slot. */
    anchor: 'centre' | 'inner';
  }

  /** The power check of a track (app/power.ts analyse()); which fields are set depends on state. */
  interface PowerAnalysis {
    state: 'empty' | 'unsupported' | 'open' | 'none' | 'nobase' | 'ok' | 'problems';
    message?: string;
    kind: PowerKind | null;
    rules: PowerRules;
    usual: PowerRules;
    settings: PowerData;
    feeds?: PowerFeed[];
    stretches?: PowerStretch[];
    /** The stretches that are too long. */
    problems?: PowerStretch[];
    /** Piece ids where an extra feed would fix the too-long stretches. */
    suggestions?: string[];
    lanes?: PowerLane[];
  }

  /** The power base or a tap, in driving order (B, T1, T2 …). */
  interface PowerFeed {
    pieceId: string;
    role: 'base' | 'tap';
    /** Place of the piece in driving order. */
    index: number;
    /** B, T1, T2 … */
    label: string;
    /** The piece's name. */
    name: string;
  }

  /** The track between two feeds, and the test point half way along it. */
  interface PowerStretch {
    from: PowerFeed;
    to: PowerFeed;
    joints: number;
    /** Length of the stretch on each lane. */
    lanes: { id: string; mm: number }[];
    worst: { id: string; mm: number };
    tooLong: boolean;
    /** 'metres' and/or 'joints'. */
    reasons: string[];
    test: { pieceId: string; label: string; name: string; afterBaseMm: number };
  }

  interface PowerLane {
    /** lane-1, lane-2 … */
    id: string;
    lengthMm: number;
  }

  /** Limits between two feeds; maxJoints is null where joints don't count (routed tracks). */
  interface PowerRules {
    maxMetres: number;
    maxJoints: number | null;
  }

  /** Test-sheet volts for one lane: at the power base and at each test point (by piece id). */
  interface PowerLaneReadings {
    base?: number;
    points?: Record<string, number>;
  }

  /** Power taps saved at workspace.power (app/power.ts). Not part of the design revision. */
  interface PowerData {
    version: 1;
    /** Piece id of the power base. */
    base: string | null;
    /** Piece ids of the extra feed wires, T1, T2 … in order. */
    taps: string[];
    rules?: PowerRules;
    /** By lane id: lane-1, lane-2 … */
    readings?: Record<string, PowerLaneReadings>;
  }

  type PowerKind = 'plastic' | 'braid' | 'tape' | 'freeform';
  type PowerRole = 'base' | 'tap' | null;
}

// Globals that are not modules: the bundled pack catalogue (catalogue.js, a plain script) and the
// PDF library scripts, which pdf-library.ts loads on first use.
// any: the generated pack catalogue data file (catalogue.js), read as saved pack data; typing it ripples into app.ts and tests
declare var TRACK_PACKS: any;
// any: the vendored jsPDF script global (no types; tests swap in stand-ins); pdf-library.ts types what the app uses
declare var jspdf: any;
declare var SlotForgePdfFonts: { regular: string; bold: string } | undefined;

// Ids from index.html give their own element type (see dom-ids.d.ts); other ids keep the usual type.
interface Document {
  getElementById<K extends keyof SF.Ids>(elementId: K): SF.Ids[K];
}

declare namespace SF {
  /** A track file read by the desktop app: its text, or why it couldn't be read. */
  type DesktopFile = { name: string; text: string; path: string } | { error: string };

  /** What desktop/preload.cts offers the page in the desktop app (absent in a plain browser). */
  interface DesktopBridge {
    desktop: true;
    platform: string;
    /** Resolves to null when the dialog is cancelled. */
    openTrackDialog(): Promise<DesktopFile | null>;
    recentFiles(): Promise<{ path: string; name: string; folder: string }[]>;
    openRecent(file: string): Promise<DesktopFile>;
    clearRecent(): Promise<unknown>;
    onOpenFile(callback: (file: DesktopFile) => void): void;
    /** Resolves to { ok, value } or { error }. */
    updateCheck(
      action: string,
      payload?: Record<string, unknown>
    ): Promise<{ ok?: true; value?: unknown; error?: string } | null | undefined>;
    onUpdateChange(callback: () => void): void;
  }
}
declare var slotforgeDesktop: SF.DesktopBridge | undefined;

// Offered to the desktop shell and the interface tests as page globals (app/main.ts).
interface Window {
  LocalWorkspace: typeof import('./local-workspace.js').default;
  CircuitHelp: typeof import('./help.js');
  DesignLibrary: typeof import('./design-library.js');
  DialogFamily: typeof import('./dialog-family.js');
}
