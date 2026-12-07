# Design elevation: SlotForge Circuit 0.7.0

Done with the design-elevation skill. It splits every decision into functional patterns (structure) and
perceptual patterns (feel), and maps the values to the Tailwind scales. Circuit is plain CSS, so the
Tailwind values become CSS custom properties rather than utility classes.

## Foundation

- **Core message:** your track, on your table. The canvas, or the drawing in Routed Wood and FreeForm, is the
  focal point. Everything else is a tool around it.
- **Design language:** technical, precise and systematic, with one motorsport cue: the red accent and the
  condensed italic display type, used sparingly. Linear is a useful reference for the dark mode: quiet
  chrome, sharp hierarchy, keyboard-first.
- **Hierarchy:** primary is the work surface and the one main action. Secondary is the pieces and the track
  sheet. Tertiary is the selection tools and the zoom. Metadata is the save state and the counts.

## Perceptual patterns

### Colour: one accent, a graphite ladder

The six theme colours (`bg`, `panel`, `ink`, `muted`, `line`, `accent`) stay the source. The nine presets and
custom themes keep working because every new token is a `color-mix()` of them.

| Token                                    | Mix                           | Role (Tailwind analogue)                           |
| ---------------------------------------- | ----------------------------- | -------------------------------------------------- |
| `--r-surface-0`                          | `bg`                          | app background (gray-950)                          |
| `--r-surface-1`                          | `bg` 50% `panel`              | rails and bars (gray-900)                          |
| `--r-surface-2`                          | `panel`                       | cards and panels (gray-800)                        |
| `--r-surface-3`                          | `ink` 6% on `panel`           | hover, inputs on cards                             |
| `--r-border`                             | `line`                        | 1px separators (border-gray-800)                   |
| `--r-border-strong`                      | `ink` 14% on `line`           | input borders, focus-adjacent                      |
| `--r-text` / `--r-text-2` / `--r-text-3` | `ink` / `muted` / `muted` 70% | primary, secondary, tertiary text                  |
| `--r-accent`                             | `accent`                      | primary action, selection, active nav. That's all. |
| `--r-accent-soft`                        | `accent` 14%                  | selected rows, active tab tint                     |

The 60-30-10 rule: neutrals cover about 90% of the screen, the track artwork brings its own colour, and the
accent stays under 2% of pixels. Toggle states ("Snap on"), lane colours and status text no longer use the
accent. Status is green when good and amber when it needs attention, never red unless something failed.

### Type: a six-step scale, three voices

| Step           | Size / line height | Use                                                              |
| -------------- | ------------------ | ---------------------------------------------------------------- |
| `--r-text-2xs` | 11 / 14            | eyebrows (uppercase, +0.06em), badges                            |
| `--r-text-xs`  | 12 / 16            | meta, hints, piece numbers                                       |
| `--r-text-sm`  | 13 / 18            | body, controls (the dense-app body size, as in Polaris)          |
| `--r-text-md`  | 15 / 20            | panel and card titles (system font, semibold, sentence case)     |
| `--r-text-lg`  | 18 / 24            | dialog titles, section headers                                   |
| `--r-text-xl`  | 24 / 28            | page titles (Barlow Condensed italic, uppercase, tracking-tight) |

- Barlow Condensed italic is the display voice for the page title (h1), the track name and the brand only.
  Card and panel titles change to semibold sentence case, which gives four heading levels real contrast.
- Roboto Mono only for figures (lengths, counts, zoom, versions), always `tabular-nums`. Subtitles such as
  "18 pieces · 5.21 m" go back to the system font, with the numbers in mono.
- `font-semibold` (600) for emphasis rather than 700. Secondary text gets a colour, not a smaller size.

### Space: a 4px grid

`--r-1` 4, `--r-2` 8, `--r-3` 12, `--r-4` 16, `--r-5` 20, `--r-6` 24, `--r-8` 32px (Tailwind 1–8). Controls are
32px high (h-8) and 28px in dense rows (h-7). Panel padding is 16px (p-4), card padding 12px (p-3), and gaps
8px within a group and 16px between groups.

### Shape and depth

- Radius: `--r-radius-sm` 6px for controls (rounded-md), `--r-radius` 8px for cards (rounded-lg) and
  `--r-radius-lg` 12px for dialogs and floating bars (rounded-xl). The 4, 5, 7 and 10px radii go.
- Panels sit flat on 1px borders. Only floating things get a shadow: zoom, the selection bar, menus and
  dialogs (`0 8px 24px -4px rgb(0 0 0 / 40%)`, shadow-xl), as in Linear's dark mode.
- Motion: `transition-colors 150ms ease-out` on interactive elements, and nothing that moves layout.

## Functional patterns

- **App bar (one row, 48px):** brand and the two nav groups with a divider on the left; help and settings on
  the right. The storage pill and the Light/Dark switch leave the bar (the theme stays in Settings).
- **Work bar (one row, 48px):** the track name and save state on the left; undo/redo, Tools, File and the
  primary action on the right. Selection tools leave this bar.
- **Selection bar:** floats above the canvas, centred at the top, only while something is selected (a Figma or
  Linear-style contextual toolbar).
- **Rails:** the left piece rail is 288px (w-72), with its header on two lines. The right tool rail gets labels.
- **Empty states lead:** a section with nothing in it shows its start choices first (Routed Wood, Library).
- **Status bar:** a single 24px strip, muted. It no longer repeats the save state.

## Interrogation, the questions that changed the plan

- _Is there a clear focal point within 2 seconds?_ Not yet: the accent is spread over seven places. It drives
  the one-accent rule.
- _Are corner radii and shadows a system?_ No: seven radii, shadows used ad hoc. It drives the shape tokens.
- _Could I remove a level of hierarchy?_ Yes: card titles and page titles share one style. Card titles change.
- _Is placement on a grid?_ Mostly, but the builder header is two bars of different heights with disabled
  tools in them. It drives the two clean 48px bars.
