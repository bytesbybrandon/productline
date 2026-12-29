# Feature Specification: The sides together

**Branch**: `docs/productline-sides-together-spec` | **Created**: 2026-12-27 | **Status**: Approved on 2026-12-27, with the answers under [Questions](#questions)

**Input**: Item 4 of the [brief's order of work](../069-productline/brief.md): the three unfolded sides with their fixes, one selection across them, `billing.arch` beside `billing.dsl`, and writing eventline directly in archline.
[Spec 078](../078-productline-model-diagrams/spec.md) and [spec 086](../086-productline-screens/spec.md) both left parts of the owner's mock to this spec.

## The idea

A project has up to three sides: Model, Architecture and Screens.
Today each side forgets what the others were looking at.
After this work:

1. A name chosen on one side is chosen on all of them.
2. A context chosen on one side is the only one drawn on all of them.
3. A panel under every drawing says what the chosen name is on each side, with the mock's corrections and what there is to check.
4. The architecture follows its text as you type, in productline and in archline, and archline's model text does the same.

The mock is `specs/069-productline/mocks/app` on `chore/dev-all-products`.
It has not changed since `243b26f`, the version [spec 078's parity list](../078-productline-model-diagrams/parity.md) was written from, so that list's M numbers are used here.

## What the mock shows, and what the app will do

| # | In the mock | In the app |
|---|---|---|
| M08 | `billing.dsl` and `billing.arch` as two buttons over the text; the second also shows Architecture | The two buttons stand over the text on Model and Screens, while Architecture is on. `billing.arch` opens Architecture with its Arch tab in front, which already is that text beside that drawing |
| M23 | Pressing a part of Architecture chooses a name it stands for and lights the lines of the others of its kind more weakly; pressing again goes to the next | The same; archline's Trace opens too, as it does today |
| M24 | The chosen name lights its lines in `.arch`, and a click on a name there chooses it | The same |
| M25 | Pressing a name on a screen chooses it | The same, except while a flow plays, when a press plays it |
| M30 | "Find a name" beside Context, on every side; on Screens it opens the screen that has the name | The same |
| M34 | The chosen context narrows Architecture and Screens too, and the overview stands in their place | The same, with the two differences under [Left out](#left-out-and-why) |
| M37 | The panel under the drawing, folded to its headings at first | The same, on all three sides |
| M39 | Architecture's part: what stands for the name | One sentence that is true in every style: "In this design it is part of: API Server." |
| M40 | "Cache it for 5 minutes" and "Remove the cache" on a read model | The same |
| M41 | "remove it" on a `cache` line whose name is gone | The same |
| M42 | "change it" on any other line whose name is gone | The same: Architecture opens, with that line selected in its text |
| M43 | "2 to check" on a heading and on `billing.arch` | The same; what is counted is in FR-024 and FR-025 |
| M45 | "On `ToolPage`", or "On no screen yet. Suggested for `ToolPage`" | The same; the second gets a button "Show it on Screens", where the coverage panel has the correction |
| M46 | "Add" on a side that is not there, and "Hide from project" on one that is | The same; the buttons under the text go away (question 6) |
| M51 | The drawing follows `.arch` as you type | The same, also in archline |

### Left out, and why

| # | In the mock | Why not here |
|---|---|---|
| M53 | The Room: blocks, walls, turning, its zoom, and "Full drawing" | Its own spec, after this one, as decided in spec 078 |
| M44 | A warning on a cached read model whose screen does not say it can be old | The warning could never go away: frontline has no fact with which a screen says that. It needs one first (question 5) |
| M35 | The panel's headings are also the switch between sides | The switch stays above the drawing (spec 078 D12). A heading only names its part |
| M08 | The two buttons on the Architecture side | The workspace's Model and Arch tabs are the same two texts there |
| M34 | A screen drawn with only the chosen context's parts | A screen with parts in the context is drawn whole, because half a screen looks like a mistake. None of the 132 screens measured below mixes contexts, so nobody sees a difference there |
| M39 | "Handled by the API Server." and four more sentences for archline's default style | They are fixed words that are wrong as soon as the style changes. The one sentence of M39 above replaces them |
| M28 | "Outside any context" drawn by itself | eventline refuses to draw it, on every side |
| M50 | "Add a line" with this model's names in every example | The Arch tab's reference already adds lines; it fills in the services and keeps fixed names for the rest |
| M06, M09, M10 | The large project name, "Large model", "Start again", "Docs" | Decided in spec 078: the app keeps its own navigation, and there are no productline docs to link to |
| | The mock's home page and docs page | Not part of this item of the brief |
| | Nothing for a retyped name in `.arch` but "remove it" and "change it" | This is what the mock has. Spec 069 FR-017 wants more (question 7) |

## User Scenarios & Testing

### User Story 1 - The architecture follows its text (Priority: P1)

**Independent Test**: in the billing example, open `billing.arch`, change `monolith` to `microservices`, and see the drawing and the Topology control follow with no button pressed; press Undo once.

1. **Given** the Arch tab, **When** they type and pause, **Then** the drawing and every control follow.
2. **Given** a line with an error, **Then** the drawing keeps its last good version and says so, and the line is named under the text.
3. **Given** that error, **When** they press a control that writes in the text, **Then** nothing changes and a message names the line to correct first.
4. **Given** a run of typing, **When** they press Undo in the header, **Then** the whole run goes away in one step, and the timeline had one entry for it.

### User Story 2 - Write the model in archline (Priority: P1)

**Independent Test**: in archline, fix a cache on a read model, then add a command in the model's text: the drawing follows and the cache is still there.

1. **Given** archline with nothing in it, **When** they type or paste a model, **Then** it is drawn, and choices already made in the architecture text are kept.
2. **Given** a model, **When** they change its text and pause, **Then** the drawing follows, and positions, loads, services and data choices are kept.
3. **Given** a text that does not parse, **Then** the last drawing stays, and the error and its line are under the text, as they are today.
4. **Given** a model, **When** they load an example or open a file, **Then** archline asks: "Keep the architecture", "Start again" or "Cancel".

### User Story 3 - One name on every side (Priority: P1)

**Independent Test**: press `OverdueInvoices` in the Model's drawing, open Architecture and then Screens: its part and its place on a screen are marked, without choosing again.

1. **Given** a chosen name, **When** they open another side, **Then** it is marked and in view there, and Screens opens the screen that has it.
2. **Given** Architecture, **When** they press a part that stands for three commands, **Then** the first is chosen, and each further press goes to the next.
3. **Given** the chosen name has nothing on this side, **Then** nothing is marked, the drawing stays where it was, and the panel says so.
4. **Given** a name is retyped in the model, **Then** it stays chosen on every side.

### User Story 4 - What a name is on each side, and what to check (Priority: P1)

**Independent Test**: choose `OverdueInvoices`, unfold the panel, press "Cache it for 5 minutes", and rename it in the model: the Architecture heading says "1 to check"; press "remove it", and the count goes away.

1. **Given** a read model, **When** they press "Cache it for 5 minutes", **Then** `cache OverdueInvoices redis ttl 5m` is in `billing.arch`, the drawing has the cache, and one Undo takes it away.
2. **Given** a line that names something gone, **Then** the panel shows the line on every side, whatever name is chosen, until someone corrects it.
3. **Given** the panel is folded, **Then** its headings still say how much there is to check.
4. **Given** a side is not in the project, **Then** its part says only what it answers and offers "Add"; it adds no count.

### User Story 5 - One context on every side (Priority: P2)

**Independent Test**: in a model of 20 contexts, open `Orders` on the Model side, then Architecture and Screens: each draws only Orders. Find `addShipment` on Screens: its screen opens, and the context is Shipping.

1. **Given** a chosen context, **When** they open another side, **Then** only that context is drawn there.
2. **Given** a large model with no context chosen, **Then** every side shows the overview's cards.
3. **Given** a name of another context is found or pressed, **Then** the drawing goes to that context.
4. **Given** a context is drawn on Architecture, **When** they open the Load, Services, Data or Metrics tab, **Then** it is about the whole design, and says so.

### Edge Cases

- **Two contexts have the same name for something**: Model and Screens tell them apart. archline marks the parts of both, because its parts carry names only.
- **A name archline adds and the model does not have**, such as `policy`: it is traced on Architecture as today, and the chosen name does not change.
- **A timer or a context** has no part in Architecture: the panel says so.
- **An event**: "It is on no screen, and it needs none."
- **The model does not parse**: each side keeps its last drawing, and a name can still be chosen in it.
- **frontline's or eventline's code does not load**: the panel's part says so and offers "Try again"; the texts and the other parts work.
- **A message, such as "Project deleted" with its Undo**: it stands in the middle of the drawing, 8 px above the panel or Architecture's zoom bar, and covers no button of either.
- **A read-only project**: names, contexts and the panel work; corrections, "Add" and "Hide" are not there.
- **Another tab changes the `.arch` text while this one types in it**: the run ends first, and the notice for two versions covers it as it covers the model.
- **Practice attempts and drafts from a link**: as the Model side treats them today.

## Requirements

### Text that follows

- **FR-001**: The Arch tab MUST apply its text 140 ms after the last key, in productline and in archline. "Apply", "Discard" and "Not applied" go away.
- **FR-002**: While the text has an error, the drawing MUST keep its last good version and say it is behind. A warning does not stop it.
- **FR-003**: While the text has an error, a control that would write in it MUST change nothing and say which line to correct. Moving a part still works.
- **FR-004**: Typing in `.arch` MUST be saved in runs, as the model's text is (spec 069 FR-019 and FR-020): one undo step and one timeline entry for each run.
- **FR-005**: productline MUST save the `.arch` text as typed, with its errors. archline's document cannot hold a text with an error, so there the last good text stays saved.
- **FR-006**: archline's "Import model" tab MUST become "Model": its text is applied 140 ms after the last key, with the engine's `updateModel`, in runs as in FR-004. "Import model", "Update model" and "Import as new" go away.
- **FR-007**: The first model typed into archline MUST keep the architecture text, which the engine's import alone would reset.
- **FR-008**: "Load" and "Open .dsl" MUST fill the text at once when there is no model. When there is one, they MUST ask first: "Keep the architecture" is today's update, and "Start again" is today's import.
- **FR-009**: An emptied model text in archline MUST be followed like any other: the parts of the model go away, and the architecture text stays.
- **FR-010**: While archline holds text that it cannot save, it MUST say so beside the text, with a button that downloads the text as it is, and the browser MUST ask before the page closes.
  Pull request 1 does this for the `.arch` text and 2 for the model.
- **FR-011**: An undo, or a change from another tab, MUST replace the text in the box.

### One name

- **FR-012**: There MUST be one chosen name for each open project, kept where the Model side keeps it today (`useModelView`). It is the id of a box in eventline's drawing, such as `cmd:refundInvoice`, so `&n=` in links that people already have keeps its meaning.
- **FR-013**: One module without React MUST turn that id into a name of the model and back, from the parsed model alone, because no drawing is there on the other sides. A named policy stands for its workers, as on the board.
- **FR-014**: Architecture MUST mark the parts whose `sourceRefs` hold the name. A press chooses the first model name of the part, or the next one when one of them is chosen already.
- **FR-015**: The `.arch` text MUST light the lines that hold the name, and a click or a caret key on a model's name there MUST choose it.
- **FR-016**: Screens MUST open the screen that has the name when the name is chosen or the side is opened from the switch. On a reload, Back and Forward, the address wins.
- **FR-017**: A press on a part of a screen MUST choose its name, except during Play. By keyboard, Tab goes to a command's own button and to a read model's name, which is a button that looks like the heading it was, and Enter or Space chooses it. Pointing at a part only lights it, as spec 086 has it.
- **FR-018**: Escape on Architecture MUST put the chosen name away, as it clears the selection today.
- **FR-019**: archline's own app MUST look and work as before: the workspace takes the chosen name from outside only when it is given one.

### The panel

- **FR-020**: The panel MUST stand under the drawing on every side, folded at first, and stay folded or open from one side to the next.
  Below 900 pixels the open panel MUST be as high as what it says, without a scroll of its own.
- **FR-021**: It MUST have a part for each side: its name, what it says about the chosen name, its corrections, and "Add" or "Hide". Without a chosen name each part says what the side answers.
  A part MUST have room for one more warning, because M44 comes before the first release (question 5).
- **FR-022**: Each correction MUST be one step of the project's undo and one timeline entry, and keep the focus in the panel.
- **FR-023**: "Remove the cache" MUST also work when the model's annotation or a load line asks for the cache: it then writes `cache <name> none`.
- **FR-024**: A heading's count MUST be the number of things in that part to check, as in the mock:

  | Part | Counted | Whose |
  |---|---|---|
  | Model | Nothing: the checks have their own list, with its own count | |
  | Architecture | Each `.arch` line that names something the model lacks | The whole project |
  | Screens | 1, when the chosen name needs a screen and is on none | The chosen name |

- **FR-025**: `billing.arch` MUST show the number of errors and warnings in that text.
- **FR-026**: The coverage panel's gaps MUST NOT be added to a heading's count: a model can have hundreds, and Screens already shows them for each screen.
- **FR-027**: What the page says today above Architecture about names that are gone MUST move into the panel, so it is said once. Positions that name nothing stay where they are.
  Other warnings about the `.arch` text name parts that exist, so they stand only in the Arch tab, and in the count on `billing.arch`.

### One context

- **FR-028**: The chosen context MUST be one for the project on every side, with the Context list, its neighbours, "Find a name" and the overview's cards from the Model side.
- **FR-029**: Architecture in one context MUST draw the parts that stand for a name of it, and the parts without names that are joined to those. A shared part and the words on a line show only that context's names.
  A worker of another context that uses an event of this one stands for that event, so it is drawn too.
- **FR-030**: A context's parts MUST be placed by the automatic layout and cannot be moved there, so that a drag in a small drawing never disturbs the large one. A line says to choose "Everything" to move them.
- **FR-031**: Screens in one context MUST show its screens, in the tabs, on the board and in the coverage panel.
  The panel's heading counts and its list holds the gaps of that context. The bar of cells is about the whole project (FR-032), so it is left out there, and the line under it starts with "The whole project:".
  A link to a screen opens it in its context, and another context puts away an open screen that is not in it.
  While a flow is played, the screens of every context take part.
- **FR-032**: The texts, the tabs, the metrics and the counts MUST stay about the whole project.
  Choosing a context also brings its first line into view in the model's text, as on the Model side.
  Opening another side while a context and no name is chosen opens the text at that line too; a chosen name wins.
  The choice lasts as long as the project is open: a reload shows again what the model opens on.

### Limits

- **FR-033**: `/` MUST stay under 285 kB. Archline's workspace loads after the page, behind a frame that shows at once and does not move (PR 432), which took `/` from 282.18 kB to 226.67 kB. Pull request 3 adds 2.0 kB instead of the 1 kB planned, because the chosen name and the two texts as buttons are on every side. That gives 228.68 kB, to which 4 and 5 together MUST add at most 1.5 kB; they add 0.45 kB and 0.10 kB.
- **FR-034**: The panel's texts and corrections, the Context row and the overview MUST load after the page, inside the 80 kB for the drawing, which the panel takes from 73.34 kB to 75.5 kB and the row for the other two sides to 76.35 kB. Architecture asks for them after its own drawing.
- **FR-035**: The panel needs frontline's engine to know which screen has a name. It MUST load only while Screens is on, after the page, as a chunk of its own with a line in the weight check: 20.6 kB, of at most 25 kB.
  It is asked for at the first chosen name that can be on a screen. The check that keeps it out of what `/` loads first stays.
- **FR-036**: archline's `/app` MUST stay under its 285 kB, and the build check of spec 071 FR-004 MUST stay as it is.
- **FR-037**: Every control MUST work by keyboard, axe MUST report no serious or critical finding in light, dark and at 390 pixels, and the page MUST NOT scroll sideways on any side at 390 or 320 pixels, with all three sides on.

## Measured first

Read in Node from the engines on `main` (5e05f22f), with the mock's large example of 20 contexts and three real models.

| | Large example | billing | swipe-right | tool-library |
|---|---|---|---|---|
| Parts of Architecture, monolith | 91 | 8 | 4 | 10 |
| Parts that belong to several contexts | 28 | 1 | 0 | 0 |
| Screens | 120 | 3 | 1 | 8 |
| Screens that mix contexts | 0 | 0 | 0 | 0 |
| One run of frontline's engine | 50 ms | 3 ms | 3 ms | 6 ms |
| Findings of its coverage | 300 | 4 | 2 | 5 |

1. **A context is a good cut.** Shared parts such as the API Server stay, with fewer names.
2. **Counting coverage on a heading would say "300 to check"**, which is why FR-026 leaves it out.
3. **Every name of billing has a part, except its timer and its two contexts.** Its parts also carry `Invoice`, which is a boundary and can be chosen, and `policy`, which is no name of the model.
4. **eventline's editor cannot simply be put into archline.** A trial build stopped at the check of spec 071 FR-004, which lists ten modules that archline must not hold. Its weight there was not measured.

5. **frontline's engine is 17.9 kB compressed** without eventline's, which the drawing already loads.
6. **Following an edit is quick.** The engine's work from an edit to the parts to draw, without the page's own drawing, 20 runs each on one computer:

| | Large example (72 kB) | billing (1.6 kB) |
|---|---|---|
| An edit of the model | 9 ms, at most 17 | 0.7 ms, at most 1.1 |
| An edit of the `.arch` text | 3 ms, at most 5 | 0.7 ms, at most 1.7 |

7. **The engine's import forgets a choice made before the model**, and its `updateModel` keeps it; FR-007 comes from this.

## What this needs from Screens (PR 397)

Nothing new has to be built there.
These four must stay as they are on that branch, because this work calls them:

| What | For |
|---|---|
| `show(screen, state, target)` in `ScreensSide.tsx`, with `target` lighting a part's lines | FR-016, "Find a name" and "Show it on Screens" |
| `onPress(part)`, called once for each press outside Play | FR-017 |
| `lib/frontline.ts` with no import from the side's components, so it can load without them | FR-035 |
| `shown.drawn`, whose parts carry their line, from which the context is read | FR-031 |

The Screens lane leaves out: a count on the switch, "Find a name", the Context list, and any line in the panel.
This work adds the row above the stage, the panel under it, the filter on `shown.drawn`, and the weight check's line for the engine.

## Pull requests

Each leaves `main` whole, and each is useful if the next never comes.

| # | Holds | Needs on `main` | Adds to `/` |
|---|---|---|---|
| 1 | `.arch` follows as you type, in both apps, with runs: FR-001 to FR-005, FR-011, and FR-010 for that text | Nothing | 0.5 kB |
| 2 | archline's model text follows: FR-006 to FR-009, and FR-010 for it | 1, for the runs | 0 |
| 3 | One name on every side, and `billing.dsl` beside `billing.arch`: FR-012 to FR-019, FR-025 | 397 for its Screens part | 2 kB, measured |
| 4 | The panel, its corrections and counts: FR-020 to FR-024, FR-026, FR-027, FR-035 | 3, and 397 for its Screens part | 0.5 kB, measured |
| 5 | One context and "Find a name" on every side: FR-028 to FR-032 | 3, and 397 for its Screens part | 0.1 kB, measured |

If 397 is late, 3 to 5 merge with Model and Architecture, and one small pull request brings Screens.
The kilobytes are limits I set, not measurements; each pull request reports its own.

### What changes on purpose

- **archline's build changes** in 1 and 2, which ends "archline's build stays byte for byte the same" from specs 084 and 086. In 3 to 5 its files may change and its behaviour may not: its suite passes unedited.
- **Tests that press Apply, Import model, Update model or Import as new** have to change: 84 lines in 24 files of archline's and productline's suites (question 1). Each keeps what it checks.
- **Docs**: the app's Getting started and Arch language pages, and `products/archline/docs/guardrails/FRONTEND.md`, through docs-steward, with the pictures of those pages.

### Files shared with other work

| Files | Who else | How we stay apart |
|---|---|---|
| `components/archline/*`, `lib/document-tab.ts`, `use-archline-document.ts` | Nobody now | This work owns them until 5 merges |
| `ScreensSide.tsx`, `ScreensPage.tsx`, `SideSwitch.tsx`, `ModelPanel.tsx`, `pages/Project.tsx`, `use-project.ts`, `check-route-weights.mjs` | Spec 086 | 1 and 2 touch only `use-project.ts` of these; 3 to 5 start once 397 is on `main`, or leave these files out until it is |
| `src/project/history.js`, `architecture.js` | Spec 086, tokens file | 1 changes how a run ends; the tokens file only adds a step |

## Tests

- **In Node**: a run of `.arch` typing gives one step and one entry; every name of the bundled examples goes to an id and back; which parts and screens are in a context; the counts, with nothing, one line and several lines to check.
- **In the browser, productline**: the five stories on all three sides, each edge case, 390 pixels, and axe in both modes.
- **In the browser, archline**: User Stories 1 and 2, and leaving with an unsaved text.
- **Timing**: from a key to the new Architecture drawing, on the large example, in both apps.

## Questions

Answered on 2026-12-27: yes to every recommendation, with what is added below.

1. **May "Apply" and the three import buttons go away in archline too?** Recommended: yes. The brief asks for it, and two ways to apply one text would confuse. It changes the 84 test lines above.
2. **Does archline's model text get eventline's editor, with colors and completion?** Recommended: no, it keeps its plain box and only follows. The editor would reopen spec 071 FR-004, and nobody asked for more than following. productline is where the full editor is.
3. **What happens in archline to a text that cannot be saved yet?** Recommended: say so, and ask before closing (FR-010). The other way is to keep it in a storage key of its own, which also survives a crash.
   Added: the message offers to download the text as it is, so that an error never costs work.
4. **"N to check" stands beside each side's name in the panel. Does it also go on the switch above the drawing?** Recommended: no, only on the panel's headings, as in the mock, which are under the drawing on every side. The same number twice on one page says nothing more, and the switch would change its width once frontline's engine has loaded.
5. **Is the warning on a cached read model (M44) left out?** Recommended: yes, until frontline has a fact such as "this can be 5 minutes old" that a screen can show. That is a small spec of its own in frontline, and still wanted before the first release.
   Added: that frontline spec is other work, and the panel leaves room for the warning.
6. **Do "Add" and "Hide" move from under the text into the panel?** Recommended: yes, as the mock and spec 078's M46 have it. They stay in the page's first load, so a side can be added before the rest arrives.
7. **Should a line whose name is gone also offer the names it could point to?** Spec 069 FR-017 asks for that, and the mock has only "change it". Recommended: the mock's now, because archline's own message beside the line already lists the names that exist; the menu needs archline's engine to say which word is wrong. This leaves FR-017 met in part.
   Added: this stays open, and it is the first thing to add when this spec is done.
8. **Is it right that parts cannot be moved while one context is drawn?** Recommended: yes (FR-030). The other way is to save positions for each context, which changes what a project saves.
9. **Does a click in the model's text on Screens choose the name there, as on the other sides?** Decided on 2026-12-28: no, it only places the caret. Spec 081 wins over the mock here.
