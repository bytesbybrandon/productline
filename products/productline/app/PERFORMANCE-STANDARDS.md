# productline app performance standards

> The page a person opens loads fast, and every key they type shows its effect before they look for it.

`products/productline/app` is one React app built four ways: archline's build, productline's build, frontline's from spec 075 and eventline's own app from spec 099.
Stack: React 19, TypeScript and Vite 8, served as static files from GitHub Pages; no server; storage is the browser's `localStorage`.
The engines run in the page: archline's, the project store's and frontline's, each held to its own `PERFORMANCE-STANDARDS.md`.
This document covers what the app adds: what each route loads, how fast a key shows its effect, and how complex the app's own code may be.

## Route weights

The compressed JavaScript each route loads, counted by `scripts/check-route-weights.mjs` after the builds in `npm run build`, which CI runs on every pull request.

| Build | Route | Kind | Ceiling | Measured 2026-12-31 |
|---|---|---|---|---|
| archline | `/` | public page | 200 kB | 173.25 kB |
| archline | `/docs/<slug>` | public page | 200 kB | 187.38 kB |
| archline | `/app` | tool page | 282 kB | 280.15 kB |
| archline | "Copy for your AI": the dialog, the tasks and the guide, loaded on the press | chunk | 12 kB | 9.38 kB |
| productline | `/` | tool page | 285 kB | 247.26 kB |
| productline | completion, loaded after `/` with the drawing | chunk | 14 kB | 10.72 kB |
| productline | the drawing with the Context row, loaded after `/` | chunk | 80 kB | 78.82 kB |
| productline | the timeline, loaded when it is first drawn | chunk | 6 kB | 5.13 kB |
| productline | Screens, loaded when that side opens | chunk | 55 kB | 53.59 kB |
| productline | Architecture, loaded after `/` | chunk | 65 kB | 61.26 kB |
| productline | frontline's engine for a name's screen, loaded at the first chosen name that can be on one, while Screens is on | chunk | 25 kB | 21.62 kB |
| productline | the code for files, loaded when one is opened, dropped or downloaded | chunk | 5 kB | 4.45 kB |
| productline | "Use your AI": the dialog, the tasks and the guide, loaded on the press | chunk | 12 kB | 11.93 kB |
| productline | "Paste the answer", loaded when it is opened in that dialog | chunk | 8 kB | 7.98 kB |
| eventline's own app | `/` | tool page | 245 kB | 240.30 kB |
| eventline's own app | completion, loaded after `/` with the drawing | chunk | 14 kB | 10.72 kB |
| eventline's own app | the drawing with the Context row, loaded after `/` | chunk | 80 kB | 73.34 kB |
| eventline's own app | the timeline, loaded when it is first drawn | chunk | 6 kB | 5.12 kB |
| eventline's own app | the code for files, loaded when one is opened, dropped or downloaded | chunk | 5 kB | 4.51 kB |
| eventline's own app | practice with its prompts, loaded when the list or an attempt opens | chunk | 8 kB | 7.39 kB |
| eventline's own app | "Use your AI": the dialog, the tasks and the guide, loaded on the press | chunk | 12 kB | 9.35 kB |
| eventline's own app | "Paste the answer", loaded when it is opened in that dialog | chunk | 8 kB | 7.97 kB |
| frontline | `/` | public page | 200 kB | 185.85 kB |
| frontline | `/docs` | public page | 200 kB | 189.93 kB |
| frontline | `/app` | tool page | 285 kB | 235.86 kB |
| frontline | "Copy for your AI": the dialog, the tasks and the guide, loaded on the press | chunk | 26 kB | 24.90 kB |
| the landing page | `/` | public page without an engine | 10 kB | 3.76 kB |
| the landing page | the Room, loaded when its place is about to be seen | chunk | 15 kB | 4.68 kB |
| productline's docs | `/docs/` | public page without an engine | 10 kB | 2.34 kB |
| productline's docs | the Room, the same chunk as on the landing page | chunk | 15 kB | 4.68 kB |
| the privacy page | `/privacy/` | public page without an engine | 10 kB | 2.05 kB |

A public page is one a visitor lands on; a tool page is one they work in.
frontline's `/` and `/docs` are public pages that also carry the engine, because they show what the engine finds.
productline's landing page and its docs load no engine and no framework, so their ceiling is their own (spec 094 FR-004).
The drawing is the pane beside the Model's text, the list of what the checks find, and eventline's engine; `/` works without it, and its limit is its own (spec 078 FR-004).
The builds leave out the `why` and `example` of eventline's rules, which no page shows: "why" links to the docs site.
Completion is the editor's suggestions, their sentences and frontline's annotations.
productline fetches it soon after the page, together with the drawing, so the split saves nothing in total: the two add 89.5 kB to the 247.26 kB of `/`.
frontline's `/app` fetches completion when its editor first gets the focus, so its row leaves out those 10.72 kB.
Screens is frontline's engine and the parts of its page, and the build fails when `/` would load any of them at first.
Practice leaves out the reference models, each a file of its own that loads when a person asks for it after Finish.
Architecture is archline's workspace, which productline fetches when the browser is idle or when that side is about to open.
frontline has no other dialog, so its copy part brings the dialog library too.
A new build or route is added to `BUILDS` in that script with one of these two ceilings.
A pull request that changes a route's weight reports each route before and after.

## Interaction budgets

Each budget runs from the key event to the change on screen, measured with the page's own clock: `performance.mark` in the app and the marks read back in a Playwright spec, in CI's pinned Playwright image.
A budget is the pause before the work plus the work, written as both, so a longer pause cannot hide slower work.

| Build | From a key to | Pause | Work | Total | Checked by | Measured 2026-12-25 |
|---|---|---|---|---|---|---|
| archline, productline | the redrawn architecture diagram | 140 ms | < 160 ms | < 300 ms | `e2e-productline/follow.spec.ts` (spec 071 SC-001) | 146 to 155 ms on `billing.dsl` and `twitter-pure.dsl` |
| archline, productline | the diagram redrawn from the `.arch` text | 140 ms | < 160 ms, < 360 ms on 72 kB of model | < 300 ms, < 500 ms on 72 kB | `e2e/arch-text.spec.ts`, `e2e-productline/arch-text.spec.ts` (spec 091) | 158 ms in archline on `twitter-pure.dsl`; in productline 153 to 172 ms on `billing.dsl`, 182 to 346 ms on `model-large.dsl` |
| archline | the diagram redrawn from the model's text | 140 ms | < 160 ms | < 300 ms | `e2e/model-text.spec.ts` (spec 091) | 160 to 168 ms on `twitter-pure.dsl` |
| archline, productline | the second tab's text and diagram | 2 s store burst | < 500 ms | < 2.5 s | `e2e-productline/tabs.spec.ts` (spec 071) | not recorded |
| productline | the editor's text and highlighting | none | < 50 ms | < 50 ms | `e2e-productline/editor-timing.spec.ts` (spec 074 SC-002) | 2.4 to 24.9 ms on both models |
| productline | the status line and the error mark | 140 ms | < 160 ms | < 300 ms | `e2e-productline/editor-timing.spec.ts` (spec 074 SC-003) | 141.9 to 154.9 ms on both models |
| productline | the redrawn model | 140 ms | < 160 ms | < 300 ms | `e2e-productline/drawing-timing.spec.ts` (spec 078 SC-001) | 147.6 to 155.0 ms on `twitter-pure.dsl`, 182.3 to 233.3 ms on `model-30k.dsl` |
| productline | one context of a large model, from the press on its card | none | < 100 ms | < 100 ms | `e2e-productline/contexts.spec.ts` (spec 078 SC-003) | 9.6 to 27.0 ms on `model-large.dsl` |
| frontline | the report and the wireframe | 300 ms | < 200 ms | < 500 ms | `e2e-frontline/budget.spec.ts` (spec 075) | 303.5 to 321.2 ms on `twitter-ui.dsl` |
| frontline | the screens, after an action in the coverage panel | none | < 300 ms | < 300 ms | `e2e-frontline/budget.spec.ts` (spec 081 FR-027) | 66 to 175 ms on `tool-library.dsl` ten times over, 58 kB |
| frontline | the message on the landing page's screen | none | < 100 ms | < 100 ms | `e2e-frontline/landing.spec.ts` (spec 076 FR-020) | 13.8 to 26.4 ms on `tool-library.dsl` |

Each timing spec runs on the largest example, `twitter-pure.dsl`, except frontline's, which run on the models in their rows; productline's editor and drawing also run on `e2e-productline/fixtures/model-30k.dsl`, a model of 30 kB, with everything drawn, and opening a context on `model-large.dsl`, a model of 72 kB with 20 contexts.
Marks are named `pl:<what>`, set only in the build that needs them, as `pl:key`, `pl:drawn` and `pl:painted` are today.

### On a slow processor

Targets for productline's Model side in Chromium with the processor slowed 4 times, on two models: `model-30k.dsl` with everything drawn, and `model-large.dsl` with one context.
No check in CI holds them, because its machines differ too much; measure by hand before and after a change to the editor or the drawing, both builds in turn.

| After a key | Target | `model-30k.dsl`, 2026-12-31 | `model-large.dsl`, 2026-12-31 |
|---|---|---|---|
| the model is redrawn, the 140 ms pause included | < 1,000 ms | 354 to 685 ms | 220 to 411 ms |
| the typed letter shows with its highlighting | < 300 ms | 60 to 143 ms | 93 to 215 ms |
| the longest single piece of work, which blocks the page | < 600 ms | 185 to 464 ms | 66 to 157 ms |

The numbers are the lowest and the highest median of four runs on one machine, which was twice as fast at one time of that day as at another.
`model-large.dsl` with everything drawn, and the Screens and Architecture sides, have no target yet (#649).

## Code tiers

The app's TypeScript is held to a cyclomatic complexity limit per folder by ESLint's `complexity` rule in `eslint.config.js`, which `npm run lint` runs in CI.

| Tier | Folders | Max CC |
|---|---|---|
| P1 | `src/lib/`, `src/hooks/` | 12 |
| P2 | every other folder in `src/`: `components/`, `pages/`, `docs/`, `route-tables/` | 15 |

Logic that a view needs goes in `src/lib/` or a hook, under the tighter limit, so a component stays a render.
The hard ceiling is CC 30 everywhere, as in the other products.

Six files are over their folder's limit today, each held at its highest CC so it cannot grow: `Workspace.tsx` 27, `layout.ts` 22, `DiagramCanvas.tsx` 18, `use-canvas-gestures.ts` 18, `use-project.ts` 17 and `TracePanel.tsx` 16.
The rule applies per file, so any function in a listed file may reach that file's value; this is weaker than `measure.js`'s allow list, which names one function.
A change that splits a listed function lowers or removes its entry in the same pull request.

### Why ESLint and not `scripts/measure.js`

`scripts/measure.js` reads only `.js`, `.mjs` and `.cjs` files: run on this package's `src`, it measured seven `.mjs` and `.js` files under `e2e/` and `scripts/` and no `.ts` or `.tsx` function.
It also takes branch coverage from `npm test` under V8, while the app's components and hooks are tested only by Playwright specs against the built bundles, so it could give no CRAP for them.
Teaching it TypeScript would need the TypeScript parser in its `npx` ESLint run and a coverage source for the browser, while the app's ESLint already parses TypeScript.
So the app is checked for CC only, with no new dependency, and has no coverage or CRAP limit; its unit tests in `test/` cover the pure functions of `src/lib/` only.

## Before writing code

```
[ ] Which build and route does this change, and what does it add to that route's weight?
[ ] Does a key now do more work before the screen changes? Which budget row covers it?
[ ] Is the logic in src/lib/ or a hook, under CC 12, rather than in the component?
```

## After writing code

```
[ ] npm run build passes check-route-weights; the PR lists each changed route before and after
[ ] A new interaction has a pl: mark, a Playwright spec with its budget, and its measured times in the PR
[ ] npm run lint passes; an entry for a split function is lowered or removed
```

## Code review red flags

1. A route over its ceiling, or a change in weight the pull request does not report.
2. An engine call in a render, rather than in a hook after the pause.
3. A raised CC entry in `eslint.config.js`, or a new file added to the list.
4. A new interaction on a key with no mark and no budget.
