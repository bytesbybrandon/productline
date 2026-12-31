# Architecture

A short map of the code, for people changing it.

## The pipeline

```text
.dsl text  ->  parser  ->  Model  ->  commands (inspect, validate, deps, triggers, scenarios)
                                  ->  diagram builders  ->  svg | mermaid | dot
```

| Piece | File | Job |
| :--- | :--- | :--- |
| Parser | `lib/parser.js` | A recursive-descent parser. Reads statements in any order and reports the line and what it expected. |
| Model | `lib/model.js` | Holds the statements and, after `finalize()`, an event index: who emits each event, who reads it, which facts nobody emits. |
| Commands | `lib/commands/*.js` | One file per CLI command. They read the model and print. |
| Board | `lib/diagram/board.js` | Builds the event model board: lanes, columns, slices, boundary brackets. |
| System diagrams | `lib/diagram/system.js` | Builds the context diagram and the context map as one generic graph. |
| Layout | `lib/diagram/layout.js` | Layering shared by the diagrams. Edges that close a loop are set aside, so loops never break placement. |
| Board geometry | `lib/diagram/geometry.js` | Works out where the board's boxes, notes, brackets, arrows and labels go, in pixels. |
| Renderers | `lib/diagram/svg.js`, `export.js` | SVG with no dependencies. Mermaid and DOT from the same graph. |
| Folder models | `lib/folder.js` | Reads a file or a folder of `.dsl` files as one model, with the sidecars of loaded extensions and a source map back to each file. Node only. |
| Node entry | `lib/node.js` | `eventline-axi/node`: exports `load`, so file reading stays out of the pure entry. |
| Parser entry | `lib/parse.js` | `eventline-axi/parser`: exports `parse`, `ruleBoxId` and `senderBoxId`, so a parse-only bundle leaves out the rules and the diagram (#282). |
| Check entry | `lib/check.js` | `eventline-axi/check`: exports `parse` and `check` without the SVG drawing and the Mermaid and DOT exports, so a bundle that shows no diagram stays smaller (#420). |
| Flows | `lib/flows.js` | What each step of a `flow` names, model-wide, and what connects one step to the next; the model, the check, the flow diagram, its links and the playground highlight all read it. |
| Flow checks | `lib/rules/flows.js` | `flow-step` and `flow-gap`. |
| Flow diagram | `lib/diagram/flow.js` | Draws each flow as a row of its steps, with an arrow only where two steps connect. |
| Rules | `lib/rules/` | The validation rules. `core.js` is the language, `profile.js` the rule sets on top of it, `catalogue.js` says what each rule means. |
| Comments | `lib/comments.js` | Finds the block comments of a model text. The parser reads through them, and the playground and the app editor paint and skip the same ones. |
| Library entry | `lib/index.js`, `lib/diagram/index.js` | The public API: `parse`, `check`, `render`. Nothing in this path touches the file system. |

## One rule

A diagram draws only what the model states.

- A command's `on [...]` fact that nobody emits is named in the command's `checks` note, as `(assumed)`, or as `(declared)` when the model declares it.
  It gets a box only when a policy starts on that event or a read model is fed by it.
- The board draws an unnamed `automation` processor for a rule with no worker, which the model does not write.
- Under `eventmodeling`, `opinionated` and `slicerm` the board also draws an implied read model, dashed, because those rule sets teach the to-do read model.
  An event from outside gets none, and under `core` no event does.
- A command that a policy calls but nobody declared is drawn dashed and marked "not modeled".
- A repeat draws an element the model states again where it is used, so arrows run forward in time; it is not a new element and is not counted.
- A board of one context (`--context`) draws an element another context states dashed and marked with that context, such as `recorded in Catalog`, not as assumed or not declared.

If a diagram needs something the model cannot say, change the language, not the diagram.
That is how `in Boundary(key)` came to exist.

## Rules

| File | What it holds |
| :--- | :--- |
| `lib/rules/catalogue.js` | Every rule: its set, severity, category, why and fix. Also the four profiles. |
| `lib/rules/profiles.js` | Which rules a list of profiles runs, and at what severity. |
| `lib/keywords.js` | The keywords and annotations. |
| `lib/explanations.js` | One sentence for each keyword and annotation. |

After changing the catalogue, run `node scripts/build-rules-doc.js` to write `docs/RULES.md`.
After changing the keywords or explanations, run `node scripts/build-words-doc.js` to write the two tables in `docs/LANGUAGE.md`.
Tests fail when a page is stale, a rule is not in the catalogue, or an example does not behave as it says.

The editor shows findings beside the lines, on the boxes and in a list, opens with the `eventmodeling` profile, and keeps any other in the address as `&p=`.

## The board

The board has three rows: `ACTOR` (actors, timers and processors; a screen or other trigger names the actor's arrow), `COMMAND · READ MODEL`, and `EVENT`.
Columns come from causality, as in [EVENTLINE-AXI.md](../EVENTLINE-AXI.md#derived-diagrams).
The board graph is internal, not public API; the library API and the output keys keep the word `views`.

The processors and the derived boxes have these ids:

| Box | Id | How often |
| :--- | :--- | :--- |
| A worker that sends a command the model also gives to it, as in `shipper -> ship` | `actor:<command>`; when several actors send the command, `actor:<command>@<name>` from the second on | Once above each such command |
| Any other worker of a policy | `pol:<worker>` | Once |
| A named policy (`policy NotifyLiker = ...`), with its name and its workers | `policy:<Name>` | Once; every rule hangs off it, and each result edge carries its rule's guard |
| A policy rule with no worker, labelled `automation` | `auto:<policy line>:<rule index>` | Once per rule, with the policy's source lines and no links |
| An implied read model | `implied:<event>` | Once per triggering event, with the source lines of every policy it triggers and no links |
| A repeat, marked `↻` and `repeat` | `rep:<n>:<original id>` | Where a loop is cut |

What the rule set changes:

- `buildBoard` and `render` take `profile`, `profiles` and `extensions` as `check` does: `core` by default, and an unknown profile throws.
- When an event starts a policy and feeds no `from [...]` read model of it, `core` draws a solid `triggers` arrow to the processor, in the next column.
  The arrow carries the rule's guard for an unnamed policy and no label for a named one.
- With `eventline:eventmodeling` among the resolved profiles, an implied read model stands between the two instead, unless nothing in the model records the event.

What is drawn:

- A policy that starts on `from [...]` has no event; its processor sits right of the latest read model it reads.
- A declared event that nothing records has a filled box with a dashed outline that says `declared` instead of `assumed`.
  When nothing uses it either, the box stands after everything else, in written order and without an arrow.
- A dotted "decides from" arrow runs from each event box a command reads in `on [...]` to the command.
  Facts with no box stay in the command's `checks ...` note and still count for its place.
- A repeat looks like its original and leads where it leads, and is left out of the counts, the slices, the boundary brackets and the Mermaid and DOT exports.
- `showUnused: false`, which the playground uses while "Show loose ends" is off, leaves out the read models and declared workers that nothing uses.
  Declared events that nothing uses stay, because a model starts with them.
  The comments of `unusedIds` and `liveEvents` in `lib/diagram/board.js` say what counts as used.
- `systemName` is what every diagram calls a model that has no `system` block; productline gives the project's name.
  Without it, the board says `eventline model` and the other diagrams say `System`.

Order and geometry:

- A command, its actors and the events under it move as one, and an event waits for its first recorder only.
- A boundary's next cards move up to the ones before them only when it is then drawn in fewer parts and no effect gets further from its cause.
- A loop is cut at the arrow that comes back: it goes to a repeat of its target just right of its source, or under the second command that records an event.
  A command's own event keeps its short return arrow.
- A boundary gets one bracket for each run of columns with its cards.
  The parts share its `data-id`, and the `id` and the link badges are on the first.
- An arrow never passes through another box, a note or a bracket label.
  It crosses a bracket's outline once when exactly one of its ends is inside, and otherwise not at all; when no route keeps that rule, it takes the first that breaks it least.
- `boardGeometry(board)` in `lib/diagram/geometry.js` lays all of this out, and `renderBoard` only draws what it returns.
  Its header explains the grid, the tracks and the labels.

`test/board-crossings.test.js` checks the geometry for every example, the guarantee models and the model in issue #102, under every rule set, with loose ends shown and hidden.

## The site

Links between diagrams are in `lib/diagram/links.js`: one place that knows how the diagrams name the same box, with `@link` annotations overriding what it derives.
`render(..., { links: true })` hands the result to the SVG, Mermaid and DOT writers.

`site/` is eventline's part of the GitHub Pages site, served at `/productline/eventline/`, and is published by `.github/workflows/pages.yml`.
Its example file, its board image and the browser bundle come from the model, so run this after changing an example, the diagram code or anything in `lib/`:

```bash
node scripts/build-site.js
```

| File | What it holds |
| :--- | :--- |
| `site/eventline.js` | `lib/index.js` bundled for the browser and minified with terser, so the Write one section uses the same parser, checks and board renderer as the CLI. |
| `site/diagrams.js` | Every diagram but the board and the timeline (#196). The page loads it the first time it opens another tab, turns links on, or checks a model whose `@link` names another diagram. |
| `site/timeline.js` | The timeline alone (#478), for a page to load when the timeline is first opened, or when it checks a model whose `@link` names it. |

- Until one of these files has loaded, `site/eventline.js` has stubs for its modules that throw an Error with code `NOT_LOADED`; the page then loads it and draws again.
  The modules they share are bundled once, on `window.eventline.modules`.
- `window.eventline.RULES` leaves out each rule's `why`, `fix` and `example` (#213); each finding's "why" links to the rule's section of the docs site.
- `test/site.test.js` fails when a bundle is over its gzip limit in `bundle-limits.json`, when `site/diagrams.js` or `site/timeline.js` draws anything differently from `lib/`, or when the page's counts, DSL listing, board, bundle or example copies drift from `examples/`.

The board SVG tags every node and edge with `data-id`, `data-from` and `data-to`, which light a box's lineage.
Command, read model and policy nodes also carry `data-lines`, their source lines, so a click on a box finds its text and the caret finds its box.
A processor's box carries the lines of its policies and not those of the command below it, so the caret on `shipper -> ship` finds the command.

A model is shared as `/productline/eventline/#play=<base64url of the text>`, or with the same hash in the app, `/productline/eventline/app/#play=...`, which the docs link to.
The link can also name a diagram and a box, `&d=context&n=actor%3Auser`, and turn on links between diagrams, `&links=1`.
The editor's diagram tabs and Links button read and write those parts, and the back button walks the links you followed.

## The app

The app at `/productline/eventline/app/` is a build of `products/productline/app/` with the Model side alone and practice.
It uses the published engine, so a new rule or drawing reaches it with a release.
Model text never leaves the browser.

`site/app/` holds the page that was the app before, which is no longer published.
The new app, the command line's benchmark or their tests still use its `store.js`, `session.js`, `complete.js`, `editing.js`, `zip.js`, `practice.js` and `prompts.json`.

| File | Job |
| :--- | :--- |
| `index.html`, `app.css`, `app.js` | The page, its styles and its wiring |
| `store.js` | Keeps models in the browser's `localStorage`, and nowhere else |
| `session.js` | The open model's state, the page address, the check of imported files |
| `editor.js` | Attaches the completion popup and the editing help |
| `complete.js` | Completions; an app can pass it the annotations of an extension |
| `editing.js` | Indentation, Tab, bracket pairs and matching |
| `zip.js` | The zip a set of models is exported as |
| `practice.js` | The rules of a practice attempt: timer, pausing, finishing, past attempts |
| `practice-ui.js` | The practice screens; stores each attempt as a model |
| `prompts.json` | The practice prompts, their requirements and reference models in `site/examples/` |

`store.js`, `session.js`, `complete.js`, `editing.js`, `zip.js` and `practice.js` are pure and tested under Node.
"Open in the app", in the Write one section and in the docs, opens `app/#play=<base64url of the text>`, which is not saved until the person saves or changes it.

## The docs site

`docs-site/` at the repository root builds the documentation site at `/productline/eventline/docs/` with Astro Starlight.
The Markdown in `docs/`, `EVENTLINE-AXI.md` and the repository's `CONTRIBUTING.md` stays the source, and nothing generated from it is committed.

When the site builds, `docs-site/scripts/sync-docs.mjs` turns each file into a Starlight page:

- the first heading becomes the title, and links between docs become site routes;
- code blocks that hold eventline source are highlighted, and one that parses as a model with a command, read model or policy gets an Open in the app link;
- the diagrams derived from `examples/billing.dsl` are drawn, and each `<!-- board: NAME -->` line becomes the event model board of `examples/NAME.dsl`.

The build fails on a broken link between pages.
A new file in `docs/` needs an entry in `PAGES` in the sync script and in the sidebar in `docs-site/astro.config.mjs`; `test/docs-site.test.js` fails if either is missing.

`scripts/build-pages.js` puts a few lines into every page that count a visit, when `visits` in `pages.json` has a website id; no model is in what they send.
`.github/workflows/pages.yml` runs `scripts/build-pages.js` and deploys the result as one Pages artifact:

| Under `/productline/` | What |
| :--- | :--- |
| the top, `docs/` | productline's landing page and its docs |
| `eventline/`, `eventline/docs/` | eventline's landing page and app, and these docs |
| `archline/` | archline's app |
| `frontline/` | frontline's pages |
| `app/` | productline's app |

To preview locally, run `npm ci && npm run build` in `docs-site/` and `npm run build` in `products/productline/app/`.
Then run `node scripts/build-pages.js <dir>/productline` at the repository root, and serve `<dir>` so the artifact appears at `/productline/`.

## The kernel

`@productline/kernel`, at `packages/kernel` in this workspace, is the contract that lets other tools add their own facts and rules to an event model.
It has no dependencies and stays pure (no file system, network or process), so it can run in the browser.
eventline depends on it; an extension depends on the kernel and never on eventline's internals.

| Part | Exports | Job |
| :--- | :--- | :--- |
| ids | `ids` | The id form, the element kinds, element keys, and resolving `#id` and name references, with broken and ambiguous ones reported. |
| extension | `defineExtension`, `createRegistry` | Checks a definition and a set of them, sorts them by `requires`, and checks version ranges (exact, `^` and `~`). |
| overlay | `runCarrier`, `buildOverlay`, `createView`, `runRules` | Runs an extension's parsers, merges their facts into its overlay, and runs its rules on a view that holds only what it may read. |
| diagnostics | `finding`, `TIERS`, `SEVERITIES`, `acceptRule`, `canAccept`, `KernelError`, `createSourceMap` | The finding shape and tiers, `@accept` rule text, and mapping lines back to files. |
| profiles | `resolveProfiles` | Which rules run under a list of profiles, and at what severity. |
| conformance | `@productline/kernel/conformance` | A Node-only test helper every extension runs; it is not reachable from the pure entry. |

The words every later issue uses:

- A namespace is the one id an extension owns, such as `arch`; `eventline` and `kernel` are reserved.
- The element kinds are `command`, `view`, `policy`, `boundary`, `event`, `context`, `actor`, `service` and `worker`.
- An element key is `<kind>:#<id>` when the element has an id, otherwise `<kind>:<name>`; it is not a diagram box id.
- A reference names an element by `#id` or by name; one that matches nothing, or several elements, is an error, never a guess.
- An overlay is plain data an extension produces, keyed by element key, that sits beside the model and never changes it.
- A view is what a rule sees: the model and the overlays of its own namespace and the ones it requires.
- A tier is `invariant` (the model cannot be read; no profile or `@accept` changes it), `core` or `extension`.
- eventline is the host: its namespace reaches the registry only through the host definition, never through `defineExtension`.

The package ships an example extension, `@productline/kernel/example`, which the tests load.
`site/eventline.js` holds only four of its modules, which `scripts/build-site.js` resolves through the kernel's `exports`:

| Module | Used for |
| :--- | :--- |
| `@productline/kernel/id-form` | The id form the parser reads |
| `@productline/kernel/nearest` | Suggesting the nearest known annotation |
| `@productline/kernel/profiles` | Composing profiles |
| `@productline/kernel/diagnostics` | Reading `@accept` rule text |

`test/site.test.js` fails if registry, carrier or overlay code reaches the bundle.

`check(model, { extensions })` loads extensions through `lib/rules/extensions.js`, which:

1. adds the package version to eventline's host definition and builds one element per element of the model, as `lib/rules/ids.js` identifies it;
2. runs every annotation, extension block and sidecar of a loaded namespace through the kernel's `runCarrier`; a block whose parser is missing, returns no list or throws becomes one error at its line, so it never stops `check`;
3. merges each namespace's entries into an overlay with `buildOverlay`: inline annotations in written order, then blocks, then sidecars;
4. resolves the profiles against the registry and runs the rules with `runRules`, which turns a rule that throws or reports outside its namespace into one `rule-failed` finding with a `cause`.

`check()` returns only the findings, and `load()` returns the overlays.
The site bundles a stub in place of the module, so the browser runs no extension.

`load(target, { extensions })` in `lib/folder.js` reads the sidecars and builds a source map with `createSourceMap()`: origin `model` for the joined `.dsl` text, each sidecar's file name for its own lines.
It records both against the model in a `WeakMap`:

- Only for a model with that record does `check()` read sidecars, map sources to each file's own numbering and report `fact-twice` findings; a model from `parse()` has none.
- `load()` and `check()` each run the carriers, so each extension parser runs twice per `validate`.
- Known limit: `parse()` turns a lone `\r` into a line break that the file's line count does not, so the `source` lines of a single-file model with lone `\r` line endings can be off.

`lib/rules/host.js` holds eventline's own rules in an extension's shape (#161); its header says which run as a `check(view)` and which are built in.
With extensions the kernel's `runRules` runs them, and without extensions `runSets` does, so the browser never loads the registry; `test/rulesets.test.js` pins the two to the same findings.
The kernel's conformance suite runs on the host definition for every example.

An extension rule's finding gets eventline's shape without a docs link, takes its severity from the resolved profiles, and can be accepted.
A carrier or kernel finding keeps the kernel's rule, namespace and tier, skips the catalogue and `@accept`, and has no docs link either.

## Tests

`npm test` runs the parser, diagram, CLI and site tests with Node's built-in runner.
