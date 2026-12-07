# Redesign preview: the plan

This plan combines the critique ([1-critique.md](1-critique.md)) and the elevation ([2-elevation.md](2-elevation.md)).
It is built on the `ui-redesign-preview` branch only, and not merged into main.

## How the preview is built

- **One new stylesheet, `app/redesign.css`, loaded last.** Every rule in it starts with `html[data-look='new']`,
  so the old look is still all there underneath.
- **A switch to compare:** Settings → Building → **New look (preview)**. It changes the look instantly and is
  remembered (`slotforge.look` in this browser). It starts on.
- **No behaviour change:** markup, ids, the saved file format and the Timing hand-off stay as they are.
  Everything is CSS, apart from the switch and one attribute (`data-empty` on `#routed-view`) that tells
  the stylesheet when a routed layout has no sections yet.
- **Every theme still works:** the new tokens are mixes of the six theme colours, so the presets and custom
  themes carry over.

## What changes, in priority order

| #   | Change                                                                                                                                                                                                                  | From the critique | From the elevation   |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | -------------------- |
| 1   | The accent is only for the primary action, the selection and the active place. Snap, the track-sheet tab, the footer storage text and the library template card become neutral.                                         | 1, 9              | colour: one accent   |
| 2   | One save indicator: the storage pill leaves the app bar. The save state by the track name stays, and the footer keeps the storage button, now muted.                                                                    | 2                 | functional: app bar  |
| 3   | The selection tools (Edit, Order) show only while something is selected. Snap stays.                                                                                                                                    | 3                 | functional: work bar |
| 4   | Type: card and panel titles change to semibold sentence case. Condensed italic stays for page titles and the track name. Sizes snap to the six-step scale. Facts lines go back to the system font with tabular figures. | 6                 | type scale           |
| 5   | The piece rail is wider, with the pack name on two lines (Make a custom piece and Hide stack beside it) and folder tabs that fit. The right rail shows each tab's name instantly on hover and focus.                    | 4, 5              | functional: rails    |
| 6   | Routed Wood leads with "Start a layout" when there's no layout yet.                                                                                                                                                     | 7                 | empty states lead    |
| 7   | Track Packs: the pack chips wrap into rows instead of scrolling sideways.                                                                                                                                               | 10                | —                    |
| 8   | Nav: a visible divider between Design and Files. The Light/Dark switch moves to Settings, which already has every theme.                                                                                                | 11                | functional: app bar  |
| 9   | Settings: larger toggles with a visible off state.                                                                                                                                                                      | 12                | —                    |
| 10  | Shape and depth: radii 6 / 8 / 12, flat panels on 1px borders, shadows only on floating things, 150ms colour transitions.                                                                                               | 13                | shape, depth, motion |

## Left for later (needs markup or behaviour changes)

- A floating selection bar on the canvas instead of the work bar (moving DOM and focus order).
- One guide strip in FreeForm: merging the step bar and the bottom bar (the FreeForm editor builds both).
- Live routed profile instead of **Apply routed profile** (a behaviour change, with undo).
- Merging the 24 stylesheets into one token-driven sheet. This preview shows the target tokens; the merge
  is its own project.
