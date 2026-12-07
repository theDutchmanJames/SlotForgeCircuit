# Design critique: SlotForge Circuit 0.7.0

Live product, every section, dark and light themes at 1440 × 900 (design-critique skill).

## Context

- **Who:** slot-car hobbyists and club organisers, from first-timers to people who plan a layout over weeks.
  Most are perpetual intermediates: they know their track system, not CAD.
- **Task:** plan a layout that fits a table, check it, and turn it into a parts list, a PDF or a routed-wood
  drawing.
- **Posture:** sovereign. People keep it open for an hour at a time, so it wants a dense, calm layout with
  muted chrome, the track as the brightest thing on screen, and shortcuts.

## Five-second scan (Track Builder)

What the screen is for is clear: the track is in the middle and the parts are on the left. The primary action is
not. Seven red things compete for the eye: the logo, **Save to Library**, the **Snap on** outline, the Lane 1
bar, the Track Sheet tab icon, "Storage: disk" in the footer, and the SLOTFORGE word mark. Red is also the error
colour.

## Findings, most severe first

| #   | Where         | Finding                                                                                                                                                                                                                                                                                                                   | Principle                    | Sev. | Recommendation                                                                                                                                                                           |
| --- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Builder       | The accent red marks the primary action, a toggle state (Snap on), Lane 1, a tab, status text and the brand. Nothing stands out, and red status text ("Storage: disk") reads as an error.                                                                                                                                 | Von Restorff, H4 Consistency | 3    | Keep the accent for the one primary action and the selection. Use neutral styling for toggles, keep lane colours only in lane data, and never put status in red.                         |
| 2   | Global        | Save state is shown three times in three wordings: "Saved on disk" (nav pill), "Saved to disk" (by the title) and "Storage: disk" (footer, red), plus "Ready".                                                                                                                                                            | H1 Visibility, H8 Minimalism | 3    | One save indicator next to the track name, which changes as you work (Saving… / Saved / Not saved). Move storage mode into the Settings and Storage dialog.                              |
| 3   | Builder       | The selection toolbar (Rotate, the degrees field, Mirror, Duplicate, Delete, Layer order) stays on screen, greyed out, when nothing is selected. That's about 45% of the second bar's width.                                                                                                                              | H8, Excise                   | 2    | Show selection tools only when something is selected: a contextual bar above the canvas, or a floating bar near the selection. The second bar is then free for the title, undo and save. |
| 4   | Builder       | The piece list header cuts off its key context ("Carrera Evo…", "1:32 / 1:24 …"). The folder tabs "Straights 3 · Corners 5 · Digital 3 · Extras 13" are crammed into 140px. The filter's red "1" badge doesn't say what is filtered.                                                                                      | H6 Recognition, Fitts        | 2    | A wider rail (280px), the pack name on its own line, folders as a wrapping chip row, and a filter chip that names the active filter.                                                     |
| 5   | Builder       | The right rail's vertical tabs are eight icons with no labels (Track sheet, Select, Measure, Flags, Power, …).                                                                                                                                                                                                            | IA: icon-only labels, H6     | 2    | Add a short label under each icon or a wider labelled rail. At least show the name on hover and focus with no delay.                                                                     |
| 6   | Global        | Type: 24 different font sizes (9, 10, 10.5, 11, 12, 12.5, 13, 13.5, 14, 14.5 … 32px). Monospace spreads beyond "numbers that are data" to subtitles and card hints. Every heading down to card titles is condensed italic uppercase, so headings at four levels all look alike.                                           | Visual hierarchy, Similarity | 2    | A 6-step scale (11/12/13/15/18/24). Condensed italic only for page titles (h1), sentence case for h2 and h3, mono only for figures.                                                      |
| 7   | Routed Wood   | On an empty layout, the thing to do first (**Start a layout**: Empty table, Routed oval …) sits at the bottom, under two diagrams of nothing. "Your build" is a panel of zeros. The profile form on the left ends in an explicit **Apply routed profile** with a checkbox, while everything else in the app updates live. | Visual hierarchy, H4         | 2    | When there's no layout, lead with the start choices. Collapse "Your build" until there's something to count. Apply profile changes live, with undo.                                      |
| 8   | FreeForm      | Three strips of controls for one task: a top toolbar (Draw/Edit/Insert, Close loop, Stretch, Smooth joins…), a floating step bar (1 Draw the line … 5 Check & use) and a bottom bar (hint, Snap, All settings, ← Back, Next: Close the loop →). Snap appears twice. "Cancel" in the top bar doesn't say what it cancels.  | Prägnanz, H4, Excise         | 2    | One guide: the step bar on top with Back/Next on it, the mode tools beside the canvas, and the hint as a small line under the steps. "Cancel" becomes "Discard drawing".                 |
| 9   | Track Library | With an empty library, the "Start from a template" card is outlined in red for no stated reason. "Save the current design" repeats **Save to library** on the bench card just above it.                                                                                                                                   | Similarity, H8               | 1    | Neutral cards, one save action, and the bench card as the hero.                                                                                                                          |
| 10  | Track Packs   | 14+ pack chips in a single horizontal scroller with a thin scrollbar. Packs off to the right are hidden (Hick's Law: there is no way to scan them).                                                                                                                                                                       | Recognition, Discoverability | 2    | A pack picker grouped by maker, or a wrapping grid with a search field, and the current pack pinned first.                                                                               |
| 11  | Global nav    | The groups "Design" and "Files" exist in the markup but have no visible labels. The Light/Dark switch takes permanent nav space in an app you open for an hour.                                                                                                                                                           | IA, H8                       | 1    | Show the two groups with a thin divider. Move the theme switch into Settings, or into a small menu by the help button.                                                                   |
| 12  | Settings      | The "Updates" card is a dead end in the browser build ("Update checks are part of the desktop app"). The toggles are small (~28 × 16px), and their off state is a dark pill barely different from the card.                                                                                                               | H8, Fitts, contrast          | 1    | Hide desktop-only cards in the browser. Use 36 × 20px toggles with a visible track in the off state.                                                                                     |
| 13  | Code          | 24 stylesheets (9,500 lines), loaded in sequence, each a "Restyle" layer overriding the last with `html[data-theme] …` and 20 `!important`. Radii are 4/5/6/7/8/10/12px, and spacing has no scale.                                                                                                                        | Consistency (design system)  | 2    | One token layer (space, radius, type, surface, accent) the components read from. That lets a redesign change the look in one place.                                                      |

## What works, keep it

- The welcome dialog: four clear starts, a skip, and the shortcut tip.
- Track Packs' piece detail: real dimensions drawn on the piece, a compact spec grid, and one primary button.
- The Import & Export layout: source on the left, live preview in the middle, options and one action on the right.
- The Settings colour themes as real swatches, and units shown with examples ("345 mm · 5.2 m").
- The canvas: a calm grid, a clear zoom cluster, and the lap-per-lane bars on the track sheet.

## Priorities for the redesign

1. One accent, used only for the primary action and the selection (findings 1 and 9).
2. One save indicator, and storage moved out of the chrome (2).
3. Contextual selection tools, and a lighter builder header (3).
4. A type scale and fewer title styles (6).
5. A labelled right rail and a readable piece rail (4 and 5).
6. Empty-state-first Routed Wood, and one guide strip in FreeForm (7 and 8).
7. A token layer that the rest of the CSS reads (13).
