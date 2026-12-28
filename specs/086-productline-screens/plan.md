# Implementation Plan: Screens, the third side of a project in productline

**Branch**: `docs/productline-screens-spec` for pull request 1, one branch each for 2 and 3 | **Date**: 2026-12-27 | **Spec**: [spec.md](./spec.md)

## Pull request 1: share frontline's parts

1. **Move, do not rewrite.** The stage's tabs, state bar and drawing leave `pages/Frontline.tsx` for `components/frontline/Stage.tsx`, and its two hooks become `hooks/use-run.ts` and `hooks/use-full.ts`. Their code stays as it is.
2. **Two style files.** `frontline.css` keeps what belongs to frontline's pages: the reset, the header, the menus, the panes' grid. `frontline-parts.css` gets what the shared components need: buttons, picks, the stage, the board, the coverage panel, Play, the line marks and the wireframe.
3. **A scope that costs nothing.** Every rule in `frontline-parts.css` sits inside `:where(.fl)`, which adds no weight, so no rule wins or loses against another one that it did not before. frontline's entry puts `fl` on the root element; in productline only the Screens side will have it.
4. **Colors that a dark theme must change become variables**, with today's values in `frontline.css`: the focus ring, the hover and lit blues, and the white of the fields. The wireframe and the red film keep their own colors, because only a tokens file may change a drawn screen.
5. **The ids stay** (`#stage`, `#play`, `#model-pane`). productline has none of them, so its side can use the same ones, and no part needs a new property for it.

**Proof that nothing changes**: frontline's own suite passes with no test changed, and a script compares every element's computed styles, its `::before` and `::after` included, before and after, at 1280 and 390 pixels, on the landing page, the docs page and the app in its main states. archline's and productline's builds are byte for byte the same as main's.

## Pull request 2: the side

1. **The saved part** gets its own file, `src/project/screens.js`: the check, turning on and hiding, and the merge. `store.js`, `record.js` and `links.js` call it.
2. **`components/productline/ScreensSide.tsx`** puts the shared parts around productline's editor, and is loaded only when the side opens, as the drawing is.
3. **One parse**: `runFrontline` takes the parser, and the side passes the page's cached one.
4. **A correction** closes the open typing step, goes through the editor, and closes its own step.
5. **productline's own rules stop at a drawn screen**, and `fl` stops frontline's at the side.
6. **The panel's place** is settled with pictures at 1150, 1000 and 900 pixels, light and dark.
7. **The build check** splits in two: no frontline module in what `/` loads first, and none at all in archline's build. The weight check gets a line for Screens.

## Pull request 3: the tokens file

1. The tokens menu takes the four things it needs, not frontline's whole models object.
2. The field goes through links, project files and duplicates with the saved part of pull request 2.
3. The drop and "Text files" are a case in spec 084's one drop handler and one file writer (FR-020).

No dependency is added.

## Risks

- The two style files change the order of some rules of equal weight. The comparison of computed styles is there to find it; states that need a pointer or the keyboard, such as hover, are compared as rules instead.
- The landing page is being changed at the same time. It uses the buttons, the sheet, the film and the wireframe from the shared file, whose class names do not change.
