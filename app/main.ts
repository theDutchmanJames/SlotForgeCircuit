// The app's entry point, bundled into circuit.bundle.js by desktop/build-app.cjs.
// Imports every module in the order index.html used to load them, so they run in that order;
// app.js comes last and starts the app. catalogue.js (the pack data) stays a plain script.
import './routed-spline.ts';
import './table-stock.ts';
import './table-boards.ts';
import './table-shape.ts';
import './routed.ts';
import './elevation.ts';
import './freeform.ts';
import './table-stock-ui.ts';
import './table-designer.ts';
import './table-shape-editor.ts';
import './freeform-editor.ts';
import './preview-car.ts';
import './plastic-lanes.ts';
import './planning-data.ts';
import './power.ts';
import './core.ts';
import './routed-checks.ts';
import './routed-curve-editor.ts';
import './routed-editor.ts';
import './routed-bench.ts';
import './dialog-family.ts';
import './reference-artwork.ts';
import './integration.ts';
import './custom-packs.ts';
import './catalogue-folders.ts';
import './design-library.ts';
import './storage-upgrade.ts';
import './local-workspace.ts';
import './track-exports.ts';
import './cad-export.ts';
import './table-panel-export.ts';
import './cad-export-ui.ts';
import './track-drawing.ts';
import './pdf-library.ts';
import './table-panel-pdf.ts';
import './pdf-report.ts';
import './elevation-editor.ts';
import './piece-colours.ts';
import './plastic-lanes-ui.ts';
import './design-tools.ts';
import './freeform-tools.ts';
import './freeform-tools-ui.ts';
import './design-tools-ui.ts';
import './power-ui.ts';
import './units.ts';
import './update-ui.ts';
import './side-rail.ts';
import './pit-wall.ts';
import './builder-layout.ts';
import './menus.ts';
import './help.ts';
import './templates.ts';
import './elevation-profile.ts';
import './app.ts';

// The few modules the page still offers as globals, on purpose: the desktop shell calls them through
// executeJavaScript (save before quitting, Help → Keyboard shortcuts), and so do the interface and
// monkey tests. Everything else is reached through imports.
import LocalWorkspace from './local-workspace.ts';
import * as CircuitHelp from './help.ts';
import * as DesignLibrary from './design-library.ts';
import * as DialogFamily from './dialog-family.ts';
Object.assign(window, { LocalWorkspace, CircuitHelp, DesignLibrary, DialogFamily });
