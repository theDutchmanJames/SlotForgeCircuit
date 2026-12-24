<p align="left">
  <img src="app/icon.svg" alt="SlotForge Circuit icon" width="96" align="right">
  <img src="docs/images/slotforge-brand.png" alt="SlotForge — Slotcar App Collection" width="400">
</p>
<br clear="both">

# SlotForge Circuit

**Design it. Build it. Race it.**

SlotForge Circuit is a slotcar track designer for planning your next circuit before building it for real. Snap together branded track pieces, create your own pieces with matching artwork, design routed wood sections, or draw a complete circuit with FreeForm.

Check the space you need, count your pieces, compare lane lengths and watch cars follow your design. Save your tracks and custom packs, export plans for the workshop, and share track geometry and animation profiles with **SlotForge Timing**.

**One browser app for Windows, macOS and Linux. Your designs stay on your computer. No account required.**

[Download Circuit](https://github.com/theDutchmanJames/SlotForgeCircuit/releases/latest) · [See the app](#pictures-of-the-app) · [Explore the features](#features-and-functionality) · [How to install](#how-to-install) · [Report a problem](#reporting-problems)

## SlotForge App Collection

SlotForge Circuit is part of the **SlotForge App Collection**—apps for running your races, designing and 3D printing tracks, bodies and chassis, managing your cars, designing their appearance and exploring their performance.

- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeTiming/main/build/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Timing](https://github.com/theDutchmanJames/SlotForgeTiming)** — Time laps, manage races and championships, and create custom race displays for analogue slotcar tracks.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeGrid/main/build/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Grid](https://github.com/theDutchmanJames/SlotForgeGrid)** — Race management for digital tracks with Slot.it oXigen and Carrera Digital: control the cars and race up to 39 of them.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgePaddock/main/assets/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Paddock](https://github.com/theDutchmanJames/SlotForgePaddock)** — Organize your slotcar collection, photographs, parts, setups and maintenance in a virtual garage and workshop.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeFoundry/main/assets/slotforge-foundry.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Foundry](https://github.com/theDutchmanJames/SlotForgeFoundry)** — Turn slotcar track into printable parts, plan a layout and edit any STL.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeAnvil/main/desktop/build/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Anvil](https://github.com/theDutchmanJames/SlotForgeAnvil)** — Turn any car model into a light, printable slotcar body.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeFrame/main/desktop/build/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Frame](https://github.com/theDutchmanJames/SlotForgeFrame)** — Design a printable slotcar chassis and motor pod around your wheels, motor and gears.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeTelemetry/main/assets/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Telemetry](https://github.com/theDutchmanJames/SlotForgeTelemetry)** — Explore gearing, motors, tyres and weight, compare setups, and analyse recorded lap times.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeLivery/main/assets/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Livery](https://github.com/theDutchmanJames/SlotForgeLivery)** — Plan paint schemes, stripes, race numbers and decals on editable 2D car templates.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeDecals/main/assets/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Decals](https://github.com/theDutchmanJames/SlotForgeDecals)** — Size and arrange artwork into decal sheets, then export a PDF for printing.

Visit each app's repository for its features, downloads and getting-started guide. Circuit was previously called SlotForge Track Builder; its repository is now SlotForgeCircuit.

## Pictures of the app

**Track Builder** — plan a circuit with a locked space guide, lane lengths and a start/finish line.

[![Track Builder showing a complete circuit inside a locked available-space guide](docs/screenshots/track-builder.png)](docs/screenshots/track-builder.png)

| Track packs                                                                                                              | Custom-piece editor                                                                                                                         | Export                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| [![Built-in track packs and the custom pack editor](docs/screenshots/track-packs.png)](docs/screenshots/track-packs.png) | [![Custom curve editor with dimensions and matching radius families](docs/screenshots/custom-piece.png)](docs/screenshots/custom-piece.png) | [![Export page with track selection and PDF, SlotForge Timing, PNG and CSV options](docs/screenshots/export.png)](docs/screenshots/export.png) |
| Browse branded packs or create your own.                                                                                 | Define dimensions, lane spacing and matching curves.                                                                                        | Choose a track and the format you need.                                                                                                        |

Click any screenshot to view it at full size. These pictures show an earlier interface under the SlotForge Track Builder name; the app is now SlotForge Circuit.

## Features and functionality

### Build with the track pieces you own

Choose a track pack, browse **Straights, Corners, Digital pieces and Extras**, then add pieces to the canvas. Each pack has artwork that reflects its own track system.

The right-hand **Track tools** panel keeps a compact track summary above expandable folders. **Selected piece** puts editing actions first, with position and rotation inside their own folder. Open **Heights & bridges**, **Timing line & direction**, **Lengths & measurements**, **Routed materials & checks**, or **Parts list** as needed. Check badges remain visible on closed folders. **Tune profile** has its own tab.

- **Drag and snap:** magnetic connections join track ends. Side snapping aligns parallel straights and matching nested curves for layouts with more than two lanes. Hold Shift while dragging to bypass snapping.
- **Arrange your layout:** rotate, mirror and duplicate pieces, select several at once, and use Undo/Redo while experimenting. Remembered mirroring makes it easier to keep adding corners in the direction you want.
- **Include the finishing touches:** add matching borders to selected roads and change the foreground/background order where sections overlap.
- **Keep saved tracks up to date:** when a track pack gets better sizes, **Update older pieces** shows what changes and whether every joint still fits, then lays the track again with the new pieces.
- **Check the plan:** see open ends, piece quantities, the footprint including borders, and calculated track and lane lengths where the geometry supports them.

**Quickly identify your pieces:** switch **Colour by piece** on above the left-hand catalogue. Curve radii and straight lengths get distinct colours in the catalogue and layout. Expand **Piece colour key** for the legend. Switch it off to restore normal artwork; saved colours and exports are unchanged.

Dimensions are physical **millimetres**. A pack's model scale describes the cars and track system; it does not shrink or enlarge the pieces in your plan. Prefer inches? Choose **Settings → Measurement units → Imperial** to see lengths, footprints, speeds and the PDF report in inches and feet; number fields stay in millimetres and show the inch equivalent beside them.

### Start quickly and work faster

- **Welcome screen:** the first start asks what you want to plan (plastic track, routed wood, a free drawing or the example) and takes you there. Open it again from the **?** button in the header.
- **Templates:** **File → Start from a template…** builds a compact oval, long oval, club rectangle or wide oval from your system's standard straight and curves, so it closes exactly. A **figure eight with a bridge** starts in FreeForm.
- **File menu:** Save to Library stays one click away; New track, Open, Export and the PDF report sit under **File ▾**.
- **Right-click** a piece to rotate, mirror, duplicate, add borders, set heights, lock or delete it; right-click empty canvas to fit the track or add a space guide.
- **Keyboard shortcuts:** press **?** for the full list. Ctrl+Z/Y undo and redo, R rotates, M mirrors, Ctrl+D duplicates, Delete removes, Ctrl+N/O/S for new, open and export.
- **Shorter help:** long explanations show their first sentence with a **More** link.

### Measure, organise and check a design

Open **Track Builder → right panel → Planning tools** to measure distances and angles, trace a calibrated reference image, locate warnings, or compare used pieces against the quantities you own. The shopping CSV lists what is missing. Measurements, reference images and owned quantities are saved with that design; selected dimensions can appear in its PDF report.

Under **Selection → Group, lock, replace & ramp**, group pieces for editing together, lock finished sections, preview a compatible replacement anchored at either end, or distribute heights across a connected stretch. Click a **Parts list** entry to find those pieces on the canvas. The **Gap assistant** searches combinations of up to four catalogue pieces using their fixed dimensions, then lets you preview and add a connection.

**Curvature colours** reveal tight slot radii. **Car clearance envelope** uses the car dimensions from Tune profile, plus an optional drift allowance, to show approximate overhang and sampled conflicts. These are planning checks, not guarantees of physical clearance.

### Built-in track packs

Circuit includes built-in packs for the systems below, alongside its routed wood tools and custom pack editor:

| Track system                      | Model scale | Coverage                                                       |
| --------------------------------- | ----------- | -------------------------------------------------------------- |
| Carrera Evolution / Digital       | 1:32 / 1:24 | Every piece: roads, borders, special track and trackside items |
| Scalextric Sport / Digital        | 1:32        | Every piece: roads, borders, special track and pit kits        |
| Policar                           | 1:32        | Every piece, including adapters to Ninco and Fleischmann       |
| ScaleAuto Pro Track               | 1:32        | Every piece, including the adapter to Carrera                  |
| Ninco Classic / N-Digital         | 1:32        | Every piece: roads, striped borders, special track, barriers   |
| SCX Universal / Classic / Advance | 1:32        | Every piece, on a 160 mm grid measured from the catalogue      |
| AFX Racing / Tomy                 | HO / 1:64   | Every piece, banked curves and special track included          |
| Carrera GO!!!                     | 1:43        | Every piece, crossing and lane changer included                |
| Carrera Hybrid                    | 1:50        | Every slotless piece; cars follow the middle of the road       |
| Fleischmann Auto-Rallye           | 1:32        | Every piece, crossing and banked curves included               |
| Polistil 1/32                     | 1:32        | A series; curve radii worked out from track plans              |
| SCX Compact                       | 1:43        | Main pieces; curve radii worked out from catalogue layouts     |
| Scalextric Classic                | 1:32        | Ring-connector track; converter C8222 joins it to Sport        |
| Carrera Universal                 | 1:32        | Main pieces; sizes from a hobbyist track library               |
| Märklin Sprint                    | 1:32        | Main pieces; brochure sizes, via collectors                    |
| Artin 1:32                        | 1:32        | Main pieces; sizes from a hobbyist track library               |
| Airfix / MRRC Motor Ace           | 1:32        | Main pieces; radii worked out from catalogue sets              |
| VIP Viptrak                       | 1:32        | Main pieces; radii worked out from catalogue sets              |
| Strombecker 1/32                  | 1:32        | Main pieces; sizes from a hobbyist track library               |
| Revell / Riggen 1/32              | 1:32        | Main pieces; sizes from a hobbyist track library               |
| Eldon 1/32                        | 1:32        | Five pieces, every size estimated                              |
| Jouef Record 64                   | 1:40        | Main pieces; slot spacing measured from photos                 |
| Artin 1:43                        | 1:43        | Main pieces; sizes from a hobbyist track library               |
| Carrera 160                       | 1:60        | Main pieces; sizes measured by a collector                     |
| Micro Scalextric (1995–2018)      | 1:64        | Straights, curves and main special pieces                      |
| Micro Scalextric 9 V (from 2019)  | 1:64        | Five pieces; curve radius worked out                           |
| Auto World HO                     | HO / 1:64   | Joins modern AFX / Tomy track; Tyco adapter                    |
| Aurora A/FX (vintage)             | HO / 1:64   | 1979 catalogue pieces; adapter to modern AFX                   |
| Aurora Model Motoring (T-Jet)     | HO / 1:64   | Lock and joiner track; slot spacing estimated                  |
| Tyco / Mattel HO                  | HO / 1:64   | Main pieces; adapter to AFX and Auto World                     |
| Life-Like / Rokar HO              | HO / 1:64   | Main pieces; adapters to Tyco and AFX                          |
| Marchon MR-1 HO                   | HO / 1:64   | Main pieces; sizes from one collector                          |
| Faller AMS                        | HO          | Catalogue sizes; junctions and single-lane pieces left out     |

The **Track Packs** page brings built-in catalogues and your own packs together. Search by name or scale, filter by **Built-in** or **My packs**, browse pieces, and choose **Use in builder** without replacing your current layout.

To tidy your own packs, choose **Edit pack**. Use **Delete from pack** on a piece, or select several and choose **Delete selected**. Deletion is saved automatically after confirmation. Existing layouts and saved Track Library designs keep their copies; an empty pack stays available for new pieces.

Every piece places, snaps and counts in lap lengths. Where the maker publishes no exact measurements (banked curves, lane changers, crossovers, pit lanes, power bases), the sizes come from the catalogue drawings and the pack's own grid: close enough to plan a layout. Crossovers swap the lanes, so each car drives both and the lap shown is the average. Pit lane entries and exits have an end of their own for the pit lane, which is left out of the lap. Barriers, gantries and other trackside items are drawn from above at their size. Carrera Hybrid is slotless: cars follow the middle of the road. The AFX pack covers modern Tomy/AFX; vintage Aurora track has packs of its own, with the adapters that join them.

Pack catalogues identify their dimension sources and assumptions. Calculated lengths are nominal planning values; check actual pieces and physical fit before building.

### Make your own pieces and reusable packs

**Define the dimensions; Circuit draws the piece and its matching icon.** Create a named custom pack and fill it with straights, curves, borders and lane changers. Set the surface width, lane count, slot spacing, road colour and connector family.

For corners, use **matching radius families** to create R1, R2, R3 and larger curves that nest together. The editor shows the inner and outer road radii and previews how the family fits. Slot spacing and road width are separate settings, so you can describe your own system accurately.

Save the set to the **Track Pack Library**, add more pieces later, or export it for another user. Imported packs appear in **My packs**. These packs contain piece definitions and dimensions, not executable plugins; users can add new systems without waiting for an app update.

### Squeeze or spread lanes inside a plastic piece

Select a straight or circular corner, then open **Track tools → Selected piece → Squeeze / Spread lanes**. Set the spacing you want at the middle of the piece and check the live preview. Slots and rails change smoothly, returning to normal at both ends; the road outline, borders and connections stay fixed. Straights adjust around their centre. Corners can keep the innermost lane fixed or adjust around the centre.

Apply the change to just that selected piece, and optionally **save the variant to a custom pack** for reuse. The custom piece editor has the same **Lane spacing** controls. **Reset spacing** restores uniform slots. The tool checks for rails leaving the road, folding or getting too close. It supports roads with two or more lanes, excluding lane changers, crossovers and borders. Modified catalogue pieces become custom designs.

### Design routed wood tracks

Use **Routed Wood** to plan straights, circular corners and flowing Bézier curves. The routing profile sits in a side panel on the left, with its preview, materials estimate and planning checks beside it. Work with separate wooden sections or route slots into a continuous tabletop:

- **Individual piece:** each section has its own wood outline and edge clearances.
- **Tabletop routing:** the table defines the boundary, so imaginary section edges do not limit a continuous routed layout.

Set your lane count and spacing, slot width and depth, board thickness, edge clearances, and braid or tape dimensions. Circular corners use the **innermost slot radius**. Flowing curves have draggable handles, direction locks and exact coordinates for controlled adjustments.

Edge clearances belong to the first and last slots. New flowing bend presets match the profile preview, and new routed straights align their margins when connected to a bend. Mirroring is reflected in the section preview; existing saved sections keep their geometry.

Save useful sections into a named pack, add them to a layout, and reuse them on another design. Convert circular corners into editable flowing approximations when you need a less uniform bend.

**Need to close a loop?** Use **Fill closing gap**, **Bridge selected ends** or **Reshape to close**. Preview the proposed connection and adjust it while keeping the other sections in place. Undo lets you try another approach.

**Adjust lane spacing on a straight or bend.** Choose **Squeeze** to bring lanes closer—for example, **100 → 80 → 100 mm**—or **Spread** to move them apart, such as **100 → 140 → 100 mm**. **Smooth midpoint / apex** blends gradually toward the target and restores normal spacing at both ends. New routed spreads keep the bundle centre fixed on straights and the innermost lane fixed on corners, so the other lanes expand outward. You can still choose another anchor. Existing spreads keep their saved settings; use **Lane spacing → Spread outward** to update a corner. The preview, calculated lengths and exports follow the adjusted paths.

Circuit checks for slot and conductor folds or overlaps, highlights tight radii, and estimates slot and conductor lengths. These are design aids; cutter setup, car clearance and construction decisions remain part of the physical build.

**Keep an unfinished idea:** the flowing-curve editor has an **Override folds · planning only** option. It lets you save, edit and snap a section even when its wood edge, slots or braid fold or cross. You can still export pictures and PDF plans with piece counts. Planning-only sections are excluded from calculated lengths and materials; a layout containing one cannot run Live Preview or export SVG/DXF construction geometry. Repair the shape and turn off the override to restore those functions.

### Draw a circuit freely with FreeForm

**Start with one lane. Shape the circuit first, then generate the others.** FreeForm Drawing gives you a dedicated editor for a continuous slot, with smooth Bézier curves instead of a catalogue of fixed pieces.

Place points, drag curve handles and close the loop. Add points without changing the existing curve, move several anchors together, lock finished points, and experiment with Undo/Redo. The **Points, Lanes, Table and Checks** tabs keep the controls organised.

Your drawn slot can become **any lane**. If it is Lane 3 of a four-lane circuit, choose Lane 3, set the spacing and generation side, and Circuit places the other lanes around it. New drawings start with one lane; saved designs retain their settings.

Use **Points → Lane spacing — next stretch** to squeeze or spread the other lanes smoothly toward a straight or curved stretch’s midpoint while leaving the drawn slot in place. For a figure eight, give the upper passage enough height and headroom using the point height controls.

Save unfinished drawings and continue later. Send a finished design to the builder, keep it in the **Track Library**, and use **Edit FreeForm** to return to its editable points. Supported closed loops can use Live Preview and the normal exports.

[FreeForm controls and limits](app/FREEFORM-TOOLS.txt)

### Refine a continuous routed layout

In **FreeForm Drawing**, **Stretch spacing / ramp** works across several curves at once. Choose the start and finish anchors, set a squeeze or spread, then choose where it reaches its peak and how far the transition runs. The drawn slot stays fixed. Spacing eases through the joins and returns to normal at the limits. The same tool can distribute ramp heights and add anchors without changing the reference path.

**Smooth selected joins** previews aligned handles while keeping the selected anchors in place. **View & measure** contains curvature colours, car envelopes, reference images and measurements.

For an existing layout made from routed sections, choose **Planning tools → Convert routed layout to FreeForm**. Review the approximation before replacing the sections with one editable tabletop drawing. Undo restores the previous layout. Conversion needs consistent section settings; it asks you to reconfirm the timing line and lane mapping. [Design tools guide](app/DESIGN-TOOLS.txt) explains the controls and limits.

### Plan your table, space and bridges

Create a **rectangle or L-shaped table / space guide** with your actual dimensions. For an L shape, choose the removed corner and its cut-out size. Move and resize the guide, then lock it so it stays out of the way while arranging track. Routed and FreeForm plans include the table in fit checks and relevant exports.

**Build a table from boards:** choose **Table Designer** in the table settings. Add boards with your own dimensions, drag and snap their edges together, duplicate them, rotate them 90°, and lock finished boards. The track stays in place while you arrange its support. Fit checks follow the combined surface, including gaps and openings.

**Split it for transport or construction:** select a board and preview a horizontal or vertical cut. The two resulting panels share an exact edge. Open **Splits & stock sheets** to preview suggested cuts that fit your sheet and transport limits. Review the seams over your track before applying; locked boards stay intact.

For flat routed layouts, open **SVG / DXF** and choose a panel to export, or download **all panels as a ZIP**. Each numbered SVG/DXF includes the board outline and the selected slot and braid/tape paths, neatly trimmed at its boundary. The ZIP also includes an assembly PDF and panel positions. Full-size geometry is preserved; no kerf or cutter compensation is applied. Save a stock plan to include sheet layouts with the track geometry arranged in place. Set sheet dimensions, margins, panel gaps and optional 90° rotation; compare the estimated sheet count and material usage. The arrangement is not guaranteed to be optimal. Bridge panel assignment and arbitrary cuts are not yet included.

[Table Designer and panel export guide](app/TABLE-PANELS.txt)

Use **Heights & bridges** on track pieces to set start and end surface heights, deck thickness and required headroom. FreeForm provides the same planning through its point controls. Joined ends need matching heights, and crossings need enough clearance for the lower passage.

The editor remains a **2D planning tool**. Lengths and CAD geometry are plan-view values; Circuit does not engineer ramps, check structural supports or provide a 3D simulation. Special pieces without published measurements use approximate footprints.

[Height controls and limitations](app/HEIGHTS-AND-BRIDGES.txt)

### Watch your layout and tune the animation

Run **Live Preview** on a supported closed circuit to watch two cars follow its slots. Adjust the profile's speed, acceleration, braking, cornering and outward visual drift to change how they move through the layout.

In **Tune profile → Car size**, choose **1:32, 1:24, 1:42 or 1:64**, or enter a custom car length and width in millimetres. Both preview cars use those physical dimensions and zoom with the track. The presets scale a generic 4.5 m × 1.8 m car; use Custom for the dimensions of your actual model. Car size is saved with the track and does not change the driving profile.

**Lap times:** **Tune profile → Lap times** shows a lap time and average speed for every lane, and how far each lane is behind the fastest. They use the same speed plan as Live Preview, so they are as realistic as your profile: set top speed, acceleration, braking and cornering to match your cars. Real laps also depend on motor, tyres, guide and driver; the preview does not check collisions or replace physical testing.

**3D view:** click **3D** beside the zoom controls, or press **3**, to see the track with its slopes and bridges. Drag to turn, Shift and drag to move, scroll to zoom, and click a piece to select it. The preview cars drive here too.

**Side view of heights:** once a circuit has heights, **Heights & bridges** shows the height along the lap for lane 1, with the highest point and the steepest climb; climbs over 10% are flagged. FreeForm shows the same side view under **Checks**.

### Keep a Track Library

Use **Save to Library** to keep named designs you can reopen, compare, share or export. Your current drawing and custom packs are saved locally as you work; saving to the library keeps a named snapshot.

With the installed launcher, the workspace is stored in a **local SQLite database on your computer**. Closing the browser, restarting or clearing browser data does not remove it. Existing JSON workspaces migrate automatically after verification; their original files are kept. No database setup is needed.

Browse **24 tracks per page**, search by name, and open only the design you need. Cached previews keep browsing lightweight. The installed library supports up to **5,000 tracks**, within a 200 MiB saved-data limit. Custom pack contents are paged too; their existing limits remain 100 packs and 500 custom pieces overall.

The **Storage** button in the **bottom-right footer** shows **Storage: disk** or **Storage: browser**. Open it to check the storage location, download a workspace backup or import a workspace transfer. **Download previous save** lets you recover the preceding saved workspace without changing your current work. Keep a backup on another device as well: recovery history inside the database is not a separate backup.

After migration, the older JSON files are recovery copies from that moment; new edits go into SQLite. Stop the app before copying its data folder, and use workspace exports when moving between installations. [Storage and recovery details](app/SQLITE-STORAGE.txt)

Opening the HTML file directly uses browser storage instead of the installed disk workspace. That workspace can differ between browsers, folders and addresses. Use the installed launcher for consistent local file storage.

### Import, share and export

The **Import & Export** page separates **Tracks** from **Track Packs**, with a selector for exactly what you want to export.

**In the desktop app:** **File → Open track file…** and every export use your system's Open and Save dialogs, starting in the folder you used last. Track files are saved as **`.slotforge`** by default; double-click one to open it in Circuit. Choose _Track JSON for SlotForge Timing_ in the Save dialog for a `.slotforge.json` file. Recently used files are listed in the **File** menu (and in the Windows jump list or macOS Dock menu).

**To share an editable track:** choose your current builder track or a saved Track Library entry, then click **Export track JSON**. The `.slotforge.json` file carries the layout and its piece definitions. On another computer, choose **Import track JSON**, open the file, then **Save to Library** to keep a named copy. Importing offers a chance to export the current track before replacing it.

**To share reusable pieces:** choose **Track Packs**, select a pack and click **Export pack JSON**. **Import pack JSON** adds a pack to My packs without replacing the track being built. Built-in pack exports contain every piece definition.

| Format          | What you can do with it                                                                                                                          |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Track JSON      | Reopen and edit a complete design in Circuit, or transfer supported track data to SlotForge Timing                                               |
| Track pack JSON | Share a reusable collection of pieces                                                                                                            |
| PDF             | Download a printer-friendly report with the track name, drawing, piece quantities and available calculated lengths; choose portrait or landscape |
| PNG             | Save a transparent track picture, with optional borders                                                                                          |
| CSV             | Open the parts list in a spreadsheet                                                                                                             |
| SVG / DXF       | Take routed construction geometry into drawing and CAD software                                                                                  |

PDFs are generated **inside Circuit** and downloaded directly—there is no browser print dialog to configure.

### Take routed designs into CAD

Export slot centrelines, slot edges, braid or tape edges, surface contours and the table on separate SVG/DXF layers.

**SVG** defaults to full size. Choose **Compact page** or a fixed scale for a smaller drawing document; the export dialog tells you how much to enlarge it again. **DXF** uses full-size millimetres and retains native circular arcs. An optional 100 mm scale-check bar helps verify the import.

SVG exports use **clear black lines** by default so the drawing is easy to see on a white page. In **SVG / DXF → SVG appearance**, choose **Layer colours · fine CAD lines** if you prefer coloured construction layers. This also applies to panel and stock-sheet SVGs. The choice changes line appearance only; dimensions, paths and DXF geometry stay the same.

Use your CAD/CAM software to configure cutters, machining depths and toolpaths. Circuit supplies planning geometry, not machine-ready cutting instructions.

[SVG / DXF export details](app/CAD-EXPORTS.txt)

### Connect your design to SlotForge Timing

The **track JSON export** also carries lane routes, timing-line settings and the tuned car-animation profile for [SlotForge Timing](https://github.com/theDutchmanJames/SlotForgeTiming). It provides the design data for track database and Live Tracker integration, so your race display can follow the layout you planned.

The Timing importer must support the features used by the design. Imported lengths are calculated nominal values. During a race, **real sensor crossings remain authoritative**: animation profiles only shape estimated movement and cannot award laps or change results.

### Make Circuit look the way you want

Use the prominent **Light / Dark** switch for a quick change, or open **Settings → App Theme** for the SlotForge theme presets and custom colours. Set backgrounds, panels, text, lines and accents, with an immediate preview.

Track artwork keeps its physical colours, and PDF reports remain printer-friendly regardless of your chosen app theme.

## How to install

Circuit is a desktop app for **Windows, macOS and Linux**. Pick the **installer** to add it to your computer, or the **portable app** to run it from any folder or USB stick without installing. Open the **[latest release](https://github.com/theDutchmanJames/SlotForgeCircuit/releases/latest)** and download the file for your system from its Assets:

| System                          | Installer                                      | Portable app                                       |
| ------------------------------- | ---------------------------------------------- | -------------------------------------------------- |
| Windows                         | `SlotForgeCircuit-<version>-Setup-x64.exe`     | `SlotForgeCircuit-<version>-Portable-x64.exe`      |
| macOS (Intel and Apple Silicon) | `SlotForgeCircuit-<version>-mac-universal.dmg` | `SlotForgeCircuit-<version>-mac-universal.zip`     |
| Linux                           | `SlotForgeCircuit-<version>-linux-amd64.deb`   | `SlotForgeCircuit-<version>-linux-x86_64.AppImage` |

- **Windows installer:** run Setup and choose where to install. It adds Start menu and desktop shortcuts and can be removed from _Settings → Apps_. Windows may show a SmartScreen warning because the app is not code-signed: choose **More info → Run anyway**.
- **Windows portable:** put the `.exe` in a folder of its own and double-click it.
- **macOS installer:** open the DMG and drag **SlotForge Circuit** into **Applications**. The first time, right-click the app and choose **Open**, because it is not notarised by Apple.
- **macOS portable:** unzip, then use Finder to move the folder holding **SlotForge Circuit** out of Downloads (for example to Documents or a USB drive) before opening it.
- **Linux installer:** open the `.deb` with your package manager, or run `sudo apt install ./SlotForgeCircuit-<version>-linux-amd64.deb`.
- **Linux portable:** mark the AppImage as executable (`chmod +x`), then run it.

**Where your work is saved**

- **Installed app:** the same data folder as earlier Circuit / Track Builder installs (`%LOCALAPPDATA%\SlotForgeTrackBuilder\data` on Windows, `~/Library/Application Support/SlotForgeTrackBuilder/data` on macOS, `~/.local/share/SlotForgeTrackBuilder/data` on Linux). Your existing Track Library opens straight away. Uninstalling keeps it.
- **Portable app:** a **SlotForge Circuit Data** folder created beside the program. Copy or move them together. Nothing is stored elsewhere on the computer.

**Updates:** Circuit tells you when a new version is published: a small **Circuit x.y.z is available** notice appears, with **Download** (opens the release page in your browser) and **Not now** (hides it until an even newer version appears). It asks GitHub for the newest version number about 15 seconds after starting and at most twice a day; nothing about you or your tracks is sent, and Circuit never downloads or installs anything by itself. **Settings → Updates** shows your version, has **Check now**, and turns the automatic check off. To update, download the new installer or portable app and run it as before; your saved work stays where it is.

_Help → Show data folder_ opens the folder in use. Close the browser edition (Storage → Stop local app) before opening the desktop app on the same data; Circuit warns you if it is still running.

### Build the downloads yourself

The installers and portable apps are built with Electron. On each system, with Node.js 24 or newer, run **Build Windows.cmd**, **Build macOS.command** or `sh "Build Linux.sh"`. Each one installs its build tools, runs the tests, builds the installer and portable app into `dist/desktop/v<version>/`, and checks that the built app starts.

For development, `npm install` then `npm start` opens the app from the source files. The app is written in TypeScript (ES modules in `app/`, run directly by Node and Electron); `npm run build` bundles them into the two scripts the page loads (`app/circuit.bundle.js` and `app/theme.bundle.js`, not kept in git), and `npm start`, the interface tests and the builders run it for you. Run `npm run build` yourself before opening `app/index.html` straight from a checkout, or use `npm run build:watch` while editing. `npm run typecheck` checks the types (see [docs/typescript.md](docs/typescript.md)). `npm test` runs the unit tests, `npm run test:ui` clicks through the real app in a hidden window (49 interface tests), and `npm run format` tidies the code with Prettier. The version number is set only in `app/integration.ts`; `npm run version:sync` (and every build) copies it into `package.json`.

### Browser edition (previous installer)

The earlier browser-based setup is still available. It runs Circuit in your web browser with a small local helper. You do not need an account, npm or a manual Node.js installation.

1. Open the **[latest release](https://github.com/theDutchmanJames/SlotForgeCircuit/releases/latest)** and download the **complete ZIP package** from its Assets.
2. **Extract the entire ZIP** into a folder.
3. Run the installer for your operating system:

| System  | File to run                                         |
| ------- | --------------------------------------------------- |
| Windows | Double-click **Install Windows.cmd**                |
| macOS   | Open **Install macOS.command**                      |
| Linux   | Run `sh "Install Linux.sh"` in the extracted folder |

The installer opens Circuit in your browser. Choose a track pack or open **Routed Wood** or **FreeForm Drawing** to start designing.

First-time setup needs an internet connection to download the local runtime. **After setup, Circuit works offline.** Next time, use the **SlotForge Circuit** desktop shortcut on Windows, or **Start SlotForge** in the installed folder on macOS/Linux. The installer shows that location.

Windows installation has been tested. The macOS and Linux installers are available for testing but have not yet been tested on those systems.

### Update an installed copy

1. In Circuit, click **Storage: disk** in the **bottom-right corner** and choose **Download workspace backup**. Keep that JSON file somewhere safe.
2. In the same Storage window, choose **Stop local app**, then close the tab.
3. Download and fully extract the latest complete ZIP, then run its installer again. **Your saved data is kept.**

If the footer reads **Storage: browser**, there is no local helper to stop. If saving has failed, use **Storage → Download workspace backup** before reloading or updating.

### Moving to SQLite: automatic, with your originals kept

The installed app now keeps its workspace in **`data/workspace.sqlite`**. SQLite is included with Circuit's local helper: there is nothing extra to install, and your data stays on your computer.

On the first launch after updating, an **Upgrading your saved library** message appears. Circuit automatically checks your existing JSON workspace, copies its tracks, custom packs and current drawing into a separate database, and verifies the result before using it. No manual conversion, export or import is needed for an installed workspace. When the check finishes, a summary shows what was carried over; choose **Continue to Circuit**.

Your original **`workspace.json` and `backups` folder stay untouched**. Saved track identities, custom piece definitions and empty packs are retained. If conversion fails, the error stays visible and the editor remains closed, so it cannot overwrite your work with a new drawing.

After that, new saves go into SQLite. The old JSON files are **migration-time recovery copies**, not up-to-date backups. Do not delete the database or start an older app against the same data folder to roll back. If migration reports a problem, keep the complete data folder and report the message; Circuit does not silently replace an invalid database with an empty library.

Use **Storage → Download workspace backup** for a portable backup of your latest work. **Download previous save** retrieves the preceding saved workspace without changing the current one. To copy the data folder itself, stop the local app first, then copy the **whole folder**. The database's built-in recovery history is useful, but does not replace a backup on another drive.

This upgrade also makes the **Track Library** lighter to browse: 24 tracks per page, name search and cached previews, with full designs loaded when needed. Custom pack pieces are paged as well. Opening the HTML directly still uses browser storage; use **Import workspace transfer** to bring that work into an installed copy.

[SQLite storage, migration and recovery details](app/SQLITE-STORAGE.txt)

### Bring your existing work with you

In the original app, choose **Storage → Download workspace backup**. In the installed copy, choose **Storage → Import workspace transfer**, select the file, then **Reload imported workspace**. Imported tracks and packs are added to the library; existing work is kept. You can also transfer tracks and packs individually using JSON exports.

Circuit was previously called SlotForge Track Builder. Older shortcuts still work, and the installation and data folders retain the `SlotForgeTrackBuilder` name so your saved workspace stays intact.

[More setup details](START-HERE.txt) · [Installer and storage details](installer/README.txt)

## Reporting Problems

Found a bug, an incorrect piece or a tool that could work better? **[Open a GitHub issue](https://github.com/theDutchmanJames/SlotForgeCircuit/issues)**. Feature suggestions are welcome too.

Please include:

- Your Circuit version, operating system and browser.
- What you were trying to do, the steps to reproduce it, and what happened instead.
- Any error message and a screenshot where useful.
- For a layout problem, a small exported track JSON that reproduces it.
- For a track-piece problem, its brand, product code and any published dimensions or reference pictures.

If the launcher does not open the browser, check its error message and `data/launcher.log` in the installed folder. Windows shows the local address in its error dialog; macOS/Linux launchers print the log location in the terminal. Re-running the latest installer can repair an older shortcut while keeping saved data.

If a save fails, download a workspace backup from **Storage** before reloading. Only attach files and logs you are comfortable sharing publicly.

## License and Copyright

**Copyright © 2026 theDutchmanJames and contributors.**

Circuit uses the **[SlotForge Source-Available License 1.0 — No Software Sales or Paid Access](LICENSE)**.

- **Free to use**, including personal, educational, club and internal business use.
- **Free to study, modify and share**, with the license and notices retained.
- **Selling the software or charging for access is prohibited**, including modified or hosted versions, without separate written permission from the relevant copyright holders.
- **Your own track designs, custom packs and exports may be used commercially**, subject to rights in any third-party material they contain. This does not permit selling copied stock catalogues or the software itself as an output.

These are **source-available** terms, not an OSI-approved open-source license. Bundled libraries, fonts and the Node.js runtime retain their [own licenses](THIRD-PARTY-NOTICES.txt). The full license controls over this summary.
