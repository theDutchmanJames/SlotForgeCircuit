// SlotForge Circuit's layout runtime for SlotForge Timing, built into plain JavaScript by
// desktop/build-timing-runtime.cts (npm run build:timing):
//   runtime/slotforge-circuit-runtime.js   one script for a page; sets the same globals as the runtime files
//                                          Timing copied before (geometry.js … integration.js): Geometry,
//                                          TableShape, TrackElevation, RoutedSpline, RoutedTracks, FreeForm,
//                                          Forge, SlotForgeIntegration, and the modules they use
//   runtime/slotforge-circuit-runtime.cjs  the same for Node: require(…).SlotForgeIntegration
// Circuit itself is TypeScript (ES modules); once Timing is too, it can import these modules directly.
import * as Geometry from '../../track-packs/tools/geometry.ts';
import * as TableStock from '../../app/table-stock.ts';
import * as TableBoards from '../../app/table-boards.ts';
import * as TableShape from '../../app/table-shape.ts';
import * as TrackElevation from '../../app/elevation.ts';
import * as RoutedSpline from '../../app/routed-spline.ts';
import * as RoutedTracks from '../../app/routed.ts';
import * as FreeForm from '../../app/freeform.ts';
import * as PreviewCar from '../../app/preview-car.ts';
import * as PlasticLanes from '../../app/plastic-lanes.ts';
import * as PlanningData from '../../app/planning-data.ts';
import * as TrackPower from '../../app/power.ts';
import * as Forge from '../../app/core.ts';
import * as SlotForgeIntegration from '../../app/integration.ts';

export {
  Geometry,
  TableStock,
  TableBoards,
  TableShape,
  TrackElevation,
  RoutedSpline,
  RoutedTracks,
  FreeForm,
  PreviewCar,
  PlasticLanes,
  PlanningData,
  TrackPower,
  Forge,
  SlotForgeIntegration,
};
