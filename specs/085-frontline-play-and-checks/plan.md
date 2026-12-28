# Implementation Plan: play a flow and see the checks that pass, in frontline's app

**Branch**: `feat/frontline-play-checks` | **Date**: 2026-12-27 | **Spec**: [spec.md](./spec.md)

## Decisions

1. **The engine's own stops, unchanged.** The library also exports `walk`, which gives each stop with its screen and the pressed part as the result's own objects. `flowsOf` gives names, and two screens or two commands can share one. `src/lib/frontline-play.ts` adapts it, and the landing page does not load it.
2. **The engine marks the button in the full design**, through the `press` that `drawScreen` already takes. The wireframe is the app's own drawing, so it marks the same command itself.
3. **One press for both levels.** A press on the marked button goes to the next stop, any other says what it would record. The full design draws the marked button as a link, which the page catches.
4. **A stop is one number** in a hook of its own, because `Frontline.tsx` is at the complexity limit. A new engine result, another text or another model sets it back.
5. **The model pane is hidden as "Hide model" hides it**: clipped, still laid out and out of the tab order. With `display: none` the browser's undo loses edits (spec 081). The undo keys do nothing while playing, as in full screen.
6. **Each stop gets a fresh screen.** What a person typed into a drawn field goes away with it, so Undo after Exit finds only the edits to the model.
7. **The line that says what to press sticks to the top**, with its buttons, and the flow's steps scroll away: a long flow takes many rows on a phone. On narrow windows the page scrolls and not the stage.
8. **The button is scrolled to after the board has set its scale**, and before the next paint.
9. **Play stays reachable when it is off**, with `aria-disabled` and its reason as its description. A press says the reason on the page.
10. **A failed cell is taller**, and the cells form a grid whose columns are at least 4 pixels wide, so many checks take more rows.
11. **frontline-axi becomes 0.4.1** for FR-017. It changes the example values that `design` draws; what the other commands print is the same.

## Files

| File | Change |
|---|---|
| `products/frontline/src/examples.js`, `src/index.js` | The types of declared events, and `walk` in the library |
| `src/lib/frontline-play.ts`, `src/hooks/use-play.ts`, `src/components/frontline/Play.tsx` | New: the flows, the place in one, and what the page shows of it |
| `src/lib/frontline.ts`, `Coverage.tsx` | The checks in the order of the lines, the bar and the score |
| `Board.tsx`, `Design.tsx`, `Screen.tsx`, `pages/Frontline.tsx`, `styles/frontline.css`, `src/types/` | The marked button, the links while playing, and the page around it |
| `vite.config.ts`, `scripts/app-suites.js` | The new files are frontline's only |
| `test/frontline.test.js`, `e2e-frontline/play.spec.ts`, `budget.spec.ts` | Every fixture's stops and checks, every story and edge case, and the bar at ten times the size |
| README, docs page, `PERFORMANCE-STANDARDS.md` | Through docs-steward |

No dependency is added.

## Risks

- The flows are worked out on each new engine result, also when nobody plays. The budget test for the 10x model covers it.
- A word that a declaration gives as a type is no longer taken as an example value, as for the type of a parameter.
