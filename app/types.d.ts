// Shapes of Circuit's data, for type checking only (`npm run typecheck`). Nothing here runs or ships
// in a way that changes the app. Refer to these from JSDoc as e.g. `/** @param {SF.PlacedPiece} p */`.
// When a file moves to TypeScript these become ordinary exported types; see docs/typescript.md.

declare namespace SF {
  /** A position in millimetres: [x, y]. */
  type Point = [number, number];

  /** Heights for a piece that rises or falls (app/elevation.js). */
  interface Elevation {
    version: 1;
    startMm: number;
    endMm: number;
    thicknessMm: number;
    clearanceMm: number;
  }

  /** One piece placed on the track, as saved in a layout. */
  interface PlacedPiece {
    id: string;
    definitionId: string;
    x: number;
    y: number;
    /** Degrees. */
    angle: number;
    flip: boolean;
    locked?: true;
    groupId?: string;
    elevation?: Elevation;
  }

  /**
   * The shape of a track piece (track-packs/tools/geometry.cjs derives its drawing from these).
   * Which fields are set depends on `type`; packs may add their own, hence the open index.
   */
  interface PieceParameters {
    type: string;
    widthMm?: number;
    lengthMm?: number;
    innerRadiusMm?: number;
    angleDeg?: number;
    laneCount?: number;
    laneSpacingMm?: number;
    laneOffsetsMm?: number[];
    /** Routed wood only: the routing profile. */
    routed?: RoutedProfile;
    /** Flowing routed curves only. */
    controlPointsMm?: number[][];
    squeeze?: any;
    foldOverride?: true;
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
    geometry: any;
    color: string;
    status: string;
    mirror: boolean;
    catalogueFlip?: boolean;
    referenceImage?: string;
  }

  /** How routed wood track is cut (app/routed.js settings()); all sizes in millimetres. */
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
   * A table that isn't a plain rectangle (app/table-shape.js): an L with one corner cut out, or a
   * table built from boards (app/table-boards.js).
   */
  interface TableShape {
    type: 'l' | 'boards';
    /** L-table: the corner that is cut out, and its size. */
    corner?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
    cutoutLengthMm?: number;
    cutoutWidthMm?: number;
    /** Board-built table. */
    version?: 1;
    boards?: any[];
    planning?: any;
  }

  /** A piece's drawing, derived from its parameters (track-packs/tools/geometry.cjs). */
  interface PieceGeometry {
    outlineSvgPath: string;
    /** [x, y, width, height] in millimetres. */
    boundsMm: number[];
    lanePaths: any[];
    connectors: any[];
    centrelineLengthMm?: number;
    /** Planning (artwork) pieces: their connectors and outline on the artwork. */
    planningConnectors?: any[];
    planningOutline?: Point[];
    [key: string]: any;
  }

  /** The artwork of a planning piece (core.js validatePlanning): a straight or a curve. */
  interface PlanningArtwork {
    type: string;
    widthMm: number;
    lengthMm?: number;
    innerRadiusMm?: number;
    angleDeg?: number;
    reflectX: boolean;
    artworkPaddingMm: number;
  }

  /** The power check of a track (app/power.js analyse()); which fields are set depends on state. */
  interface PowerAnalysis {
    state: 'empty' | 'unsupported' | 'open' | 'none' | 'nobase' | 'ok' | 'problems';
    message?: string;
    kind: PowerKind | null;
    rules: PowerRules;
    usual: PowerRules;
    settings: PowerData;
    feeds?: any[];
    stretches?: any[];
    problems?: any[];
    suggestions?: any[];
    lanes?: any[];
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

  /** Power taps saved at workspace.power (app/power.js). Not part of the design revision. */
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
// PDF library scripts, which pdf-library.js loads on first use.
declare var TRACK_PACKS: any;
declare var jspdf: any;
declare var SlotForgePdfFonts: any;

// Ids from index.html give their own element type (see dom-ids.d.ts); other ids keep the usual type.
interface Document {
  getElementById<K extends keyof SF.Ids>(elementId: K): SF.Ids[K];
}

declare namespace SF {
  /** A track file read by the desktop app: its text, or why it couldn't be read. */
  type DesktopFile = { name: string; text: string; path: string } | { error: string };

  /** What desktop/preload.cjs offers the page in the desktop app (absent in a plain browser). */
  interface DesktopBridge {
    desktop: true;
    platform: string;
    /** Resolves to null when the dialog is cancelled. */
    openTrackDialog(): Promise<DesktopFile | null>;
    recentFiles(): Promise<any>;
    openRecent(file: string): Promise<any>;
    clearRecent(): Promise<any>;
    onOpenFile(callback: (file: DesktopFile) => void): void;
    /** Resolves to { ok, value } or { error }. */
    updateCheck(action: string, payload?: any): Promise<any>;
    onUpdateChange(callback: () => void): void;
  }
}
declare var slotforgeDesktop: SF.DesktopBridge | undefined;

// Offered to the desktop shell and the interface tests as page globals (app/main.js).
interface Window {
  LocalWorkspace: typeof import('./local-workspace.js').default;
  CircuitHelp: typeof import('./help.js');
  DesignLibrary: typeof import('./design-library.js');
  DialogFamily: typeof import('./dialog-family.js');
}
