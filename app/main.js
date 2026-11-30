// The app's entry point, bundled into circuit.bundle.js by desktop/build-app.cjs.
// Imports every module in the order index.html used to load them, so they run in that order;
// app.js comes last and starts the app. catalogue.js (the pack data) stays a plain script.
import './routed-spline.js';
import './table-stock.js';
import './table-boards.js';
import './table-shape.js';
import './routed.js';
import './elevation.js';
import './freeform.js';
import './table-stock-ui.js';
import './table-designer.js';
import './table-shape-editor.js';
import './freeform-editor.js';
import './preview-car.js';
import './plastic-lanes.js';
import './planning-data.js';
import './power.js';
import './core.js';
import './routed-checks.js';
import './routed-curve-editor.js';
import './routed-editor.js';
import './routed-bench.js';
import './dialog-family.js';
import './reference-artwork.js';
import './integration.js';
import './custom-packs.js';
import './catalogue-folders.js';
import './design-library.js';
import './storage-upgrade.js';
import './local-workspace.js';
import './track-exports.js';
import './cad-export.js';
import './table-panel-export.js';
import './cad-export-ui.js';
import './track-drawing.js';
import './pdf-library.js';
import './table-panel-pdf.js';
import './pdf-report.js';
import './elevation-editor.js';
import './piece-colours.js';
import './plastic-lanes-ui.js';
import './design-tools.js';
import './freeform-tools.js';
import './freeform-tools-ui.js';
import './design-tools-ui.js';
import './power-ui.js';
import './units.js';
import './update-ui.js';
import './side-rail.js';
import './pit-wall.js';
import './builder-layout.js';
import './menus.js';
import './help.js';
import './templates.js';
import './elevation-profile.js';
import './app.js';

// The few modules the page still offers as globals, on purpose: the desktop shell calls them through
// executeJavaScript (save before quitting, Help → Keyboard shortcuts), and so do the interface and
// monkey tests. Everything else is reached through imports.
import LocalWorkspace from './local-workspace.js';
import * as CircuitHelp from './help.js';
import * as DesignLibrary from './design-library.js';
import * as DialogFamily from './dialog-family.js';
Object.assign(window, { LocalWorkspace, CircuitHelp, DesignLibrary, DialogFamily });
