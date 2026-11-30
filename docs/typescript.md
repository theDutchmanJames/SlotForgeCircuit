# TypeScript

The goal is for Circuit to be written in TypeScript. We get there in stages, and the app keeps working and shipping
at every stage.

## Now: type checking the JavaScript (stage 1, done)

```
npm run typecheck
```

This runs the TypeScript compiler (`tsc -p jsconfig.json`) in check-only mode. Nothing is built or changed and the app
runs exactly as before.

- Every app file is checked (its first line is `// @ts-check`), apart from `catalogue.js`, which is generated.
- Shared data shapes are in `app/types.d.ts`, in the `SF` namespace: placed piece, piece definition and parameters,
  routing profile, elevation, power marks and the desktop bridge. They are used in JSDoc comments:
  `/** @param {SF.PlacedPiece} p */`, `/** @type {SF.Point} */`.
- The app's modules are shared as globals (`Forge`, `RoutedTracks`, `Menus` …), declared with `declare var` in
  `types.d.ts`. Modules that also export for Node take their real types from that export; screens are still `any`
  there.
- **Page elements:** `app/dom-ids.d.ts` is generated from `index.html` by `desktop/dom-types.cjs`. It lists every id
  with its element type, and the named fields of each `<form id>`. So `$('help-dialog')` is a `<dialog>` and
  `$('piece-form').elements.lengthMm` an `<input>`. `npm run typecheck` fails if the file is out of date: after
  changing ids or form fields in `index.html`, run `node desktop/dom-types.cjs`.
- Elements found by selector or made by script are typed where they're used:
  `/** @type {NodeListOf<HTMLElement>} */ (host.querySelectorAll('[data-piece]'))`. In `app.js`, `nearest(e, selector)`
  finds the element an event happened on.
- The settings are loose for now (`strict` is off), so values with no known type are allowed.

When adding a file: put `// @ts-check` on its first line, run `npm run typecheck`, then fix what it finds. Where a
value really has a fixed shape, describe it in `types.d.ts` instead of the file.

## Stage 2: stricter rules

- Describe the remaining saved shapes in `types.d.ts`: layout, workspace and planning.
- Give the screen modules (`BuilderLayout`, `UpdateUI`, `SideRail` …) real types instead of `any`.
- Turn on `noImplicitAny`, then `strictNullChecks`, file by file. Use `// @ts-expect-error` only where there is a note
  saying why.
- Run `npm run typecheck` in the GitHub workflow alongside the tests.

## Stage 3: a build step

`index.html` loads plain scripts straight from `app/`, and the unit tests `require` the same files. Browsers can't run
`.ts` files, so this stage adds a build:

- `tsc` (or esbuild) writes the JavaScript to a build folder, keeping the same file names and the same
  `root.Name = factory()` globals. `index.html` and SlotForge Timing then see no difference.
- `npm start`, the tests, `build-desktop.cjs` and electron-builder's `files` list use the build folder.
- Before changing anything else, check that the built JavaScript behaves the same: all unit and interface tests pass,
  and Timing imports a saved track unchanged.

## Stage 4: rename to `.ts`

- Rename files one at a time, starting with the ones that are already fully typed. JSDoc types become ordinary
  TypeScript types, and `types.d.ts` becomes exported types.
- Change the UMD wrapper to `import` / `export` only when every file is TypeScript and a bundler joins them. This is
  the last change, because it decides how Timing embeds Circuit.

## Rules for every stage

- Each step is small and passes `npm test`, `npm run typecheck` and the interface tests before release.
- The saved file format, the design revision and the Timing integration never change because of a type change.
