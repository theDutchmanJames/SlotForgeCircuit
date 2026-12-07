# The redesign: the plan

This plan combines the critique ([1-critique.md](1-critique.md)) and the elevation ([2-elevation.md](2-elevation.md)).
It was tried as a preview with a switch, and is now Circuit's only look.

## How it is built

- **One stylesheet for the app, `app/circuit.css`.** It holds what used to be 23 separate sheets, in the order they
  loaded, with the shared tokens at the top and a **Look** section at the end that sets the current look.
  Before the merge, every element's computed style was compared in all seven sections: no differences.
- **Three sheets stay separate because other pages share them:** `designs/slotforge-reference.css` (the theme
  presets), and `app/navigation.css` and `app/theme.css` (the track-pack galleries load them too). They load first.
- **Every theme still works:** the tokens are mixes of the six theme colours, so the presets and custom themes carry
  over.

## What changed

| #   | Change                                                                                                                                                                                                                         | From the critique | From the elevation   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------- | -------------------- |
| 1   | The accent is only for the primary action, the selection and the active place. Snap, the track-sheet tab, the footer storage text and the library template card are neutral.                                                   | 1, 9              | colour: one accent   |
| 2   | One save indicator: the save state by the track name. The storage light in the app bar appears only when saving falls back to the browser or stops. The footer keeps the storage button, now muted.                            | 2                 | functional: app bar  |
| 3   | The selection tools (Rotate, Mirror, Duplicate, Delete, Layer order) float over the canvas while something is selected. Snap and Tools stay in the bar.                                                                        | 3                 | functional: work bar |
| 4   | Type: card and panel titles are semibold sentence case. Condensed italic stays for page titles and the track name. Facts lines use the system font with tabular figures.                                                       | 6                 | type scale           |
| 5   | The piece rail is wider, with the pack name on two lines (Make a custom piece and Hide stack beside it) and folder tabs that fit. The right rail shows each tab's name instantly on hover and focus.                           | 4, 5              | functional: rails    |
| 6   | Routed Wood leads with "Start a layout" when there's no layout yet (`data-empty` on `#routed-view`).                                                                                                                           | 7                 | empty states lead    |
| 7   | The routed profile applies as you go: each finished change (leaving a field, a choice, a starting profile) is one Undo step. **Apply routed profile** is gone.                                                                 | 7                 | —                    |
| 8   | FreeForm has one guide strip: Back, the five steps, Next and All settings along the top. The drawer at the bottom holds only the current step's controls, the duplicate Snap is gone, and "Cancel" is now **Discard drawing**. | 8                 | functional           |
| 9   | Track Packs: the pack chips wrap into rows instead of scrolling sideways.                                                                                                                                                      | 10                | —                    |
| 10  | Nav: a visible divider between Design and Files. The Light/Dark switch is gone from the bar; Settings has every theme.                                                                                                         | 11                | functional: app bar  |
| 11  | Settings: toggles with a visible off state.                                                                                                                                                                                    | 12                | —                    |
| 12  | Shape and depth: radii 6 / 8 / 12, flat panels on 1px borders, shadows only on floating things, 150ms colour transitions.                                                                                                      | 13                | shape, depth, motion |
