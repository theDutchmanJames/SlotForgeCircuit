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

// Modules shared as globals in the app window (the `root.Name = factory()` pattern), usable as `window.Forge`
// or plain `Forge`. Files that also export for Node take their type from that export; the rest are screens.
declare var BuilderLayout: any;
declare var CADExportUI: any;
declare var TrackCAD: typeof import('./cad-export.js');
declare var CatalogueFolders: typeof import('./catalogue-folders.js');
declare var Forge: typeof import('./core.js');
declare var CustomPacks: typeof import('./custom-packs.js');
declare var DesignLibrary: typeof import('./design-library.js');
declare var DesignToolsUI: any;
declare var DesignTools: typeof import('./design-tools.js');
declare var DialogFamily: any;
declare var ElevationEditor: any;
declare var ElevationProfile: typeof import('./elevation-profile.js');
declare var TrackElevation: typeof import('./elevation.js');
declare var FreeFormEditor: any;
declare var FreeFormToolsUI: any;
declare var FreeFormTools: typeof import('./freeform-tools.js');
declare var FreeForm: typeof import('./freeform.js');
declare var CircuitHelp: typeof import('./help.js');
declare var SlotForgeIntegration: typeof import('./integration.js');
declare var LocalWorkspace: any;
declare var Menus: typeof import('./menus.js');
declare var PdfLibrary: any;
declare var TrackPDF: typeof import('./pdf-report.js');
declare var PieceColours: typeof import('./piece-colours.js');
declare var PitWall: any;
declare var PlanningData: typeof import('./planning-data.js');
declare var PlasticLanesUI: any;
declare var PlasticLanes: typeof import('./plastic-lanes.js');
declare var PowerUI: any;
declare var TrackPower: typeof import('./power.js');
declare var PreviewCar: typeof import('./preview-car.js');
declare var ReferenceArtwork: typeof import('./reference-artwork.js');
declare var RoutedBench: any;
declare var RoutedChecks: typeof import('./routed-checks.js');
declare var RoutedCurveEditor: any;
declare var RoutedEditor: any;
declare var RoutedSpline: typeof import('./routed-spline.js');
declare var RoutedTracks: typeof import('./routed.js');
declare var SideRail: any;
declare var StorageUpgrade: any;
declare var TableBoards: typeof import('./table-boards.js');
declare var TableDesigner: any;
declare var TablePanelExport: typeof import('./table-panel-export.js');
declare var TablePanelPDF: typeof import('./table-panel-pdf.js');
declare var TableShapeEditor: any;
declare var TableShape: typeof import('./table-shape.js');
declare var TableStockUI: any;
declare var TableStock: typeof import('./table-stock.js');
declare var TrackTemplates: typeof import('./templates.js');
declare var AppThemeModel: typeof import('./theme-model.js');
declare var TrackDrawing: typeof import('./track-drawing.js');
declare var TrackExports: typeof import('./track-exports.js');
declare var Units: typeof import('./units.js');
declare var UpdateUI: any;
declare var Geometry: any;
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
