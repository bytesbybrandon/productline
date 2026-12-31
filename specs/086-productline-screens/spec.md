# Feature Specification: Screens, the third side of a project in productline

**Branch**: `docs/productline-screens-spec` | **Created**: 2026-12-27 | **Status**: Approved, with [plan.md](./plan.md); question 7 waits for the owner

**Input**: A project in productline's app has a Model side and an Architecture side.
The owner wants the third, Screens, before productline's first release: frontline inside productline, in productline's theme.
[Spec 069](../069-productline/spec.md) left what a project saves for Screens to this spec.

## The idea

Screens answers "What do people see?".
It draws a wireframe or a full design of every screen the model states, says what is missing, and writes the correction into the model when asked.
All of it comes from the project's one model text, so Screens has no text of its own.
The only thing it adds to a project is a design tokens file.
The parts are frontline's own, shared and not copied, so a change to frontline's app reaches both.
frontline's app keeps its own saved models; projects are productline's only (the owner's decision).

## What the mock shows, and what the app will do

M numbers are rows of [spec 078's parity list](../078-productline-model-diagrams/parity.md).

| In the mock | In the app |
|---|---|
| Screens is the third side, off until "Add Screens" | The same; the button stands beside "Add Architecture" in the panel under the drawing (spec 091) |
| "Hide from project" on the side itself (M46) | "Hide from project" in Screens' part of the panel under the drawing, as for Architecture (spec 091) |
| Tabs: All screens, and one for each screen | The same, with frontline's count of gaps on each tab |
| Wireframe or Full design; it opens on Full design | Both; which one it opens on is question 3 |
| "Identity": `tokens.json` or Plain default | Both; the file is the project's own, where the mock uses one file for every model |
| A "Phone width" switch | frontline's Desktop, Tablet and Phone |
| The states of a screen | The same |
| A link in a screen opens that screen | The same |
| "Suggested" on a screen the model does not state (M45) | The same, in the tabs, on the screen and in the coverage panel |
| Pressing a part selects its name and lights its lines (M25) | It lights its lines, as the Model side's drawing does; the name does not follow to another side (question 4) |
| "The model names nothing for people to see yet." | The same |
| No coverage panel, no corrections and no Play, which the mock's README says it leaves out | All three, because Screens must feel like frontline's own app |
| The project's name as a heading, and the mock's navigation | Left out: the app keeps its own navigation (the owner's decision) |

### Left out here, and where it goes

| In the mock | Where it goes |
|---|---|
| One context at a time narrows Screens too (M34) | The later spec "The sides together", with Architecture's part |
| One selected name on all three sides, with "On ToolPage" and "On no screen yet" in its panel | "The sides together" |
| A cached read model whose screen does not say it can be old (M44) | Its own spec, after Screens: it needs Architecture and Screens at once |
| "2 to check" on a side (M43) | "The sides together" |
| The Room, with a floor for Screens (M53) | Its own spec, after Screens |
| A `billing.front` file | Waiting for the owner (question 7); left out until then |

All of these are still wanted before the first release; the last depends on the answer.

## User Scenarios & Testing

### User Story 1 - See the project's screens (Priority: P1)

**Independent Test**: open the billing example, press "Add Screens", and open InvoicesPage in the wireframe and in the full design.

1. **Given** a project without Screens, **When** the person presses "Add Screens", **Then** the side opens, the switch offers it from every side, and one Undo takes it away.
2. **Given** Screens is open, **When** they type in the model, **Then** the screens follow, as the Model side's drawing does.
3. **Given** a screen, **When** they press a part, **Then** its lines light up in the text. **When** the caret stands on a line that belongs to a screen, **Then** a button shows that screen.
4. **Given** a reload, or Back and Forward, **Then** the same side, screen, state, level and size are open.

### User Story 2 - Correct what is missing (Priority: P1)

**Independent Test**: in the tool library, write a missing message in the coverage panel, see the line on the Model side, and press Undo once in the header.

1. **Given** a gap, **When** they use its control, **Then** the model's text changes, the gap goes away, and the new lines are marked.
2. **Given** a correction, **When** they press Undo in the panel or in the header, **Then** exactly that correction goes away, and typing done just before it stays.
3. **Given** a correction, **When** they open Architecture, **Then** it draws the corrected model.

### User Story 3 - The project's own look (Priority: P1)

**Independent Test**: set the billing example's tokens file, reload, duplicate the project, and see the same colors in both.

1. **Given** no tokens file, **When** the full design opens, **Then** it has frontline's plain theme and the page says so.
2. **Given** a tokens file, **When** they choose or drop it, **Then** the drawn screens take its values, a message says what was set and what was not used, and nothing else on the page changes its look.
3. **Given** a file is set, **When** they choose another one or remove it, **Then** the drawing follows, and one Undo brings the first file back.
4. **Given** a file that is not design tokens, or is over 400 kB, **When** they choose it, **Then** the reason is given and the file already set stays.

### User Story 4 - Play a flow (Priority: P2)

**Independent Test**: play BorrowTool to its end with the keyboard alone, and press Exit.

Everything in spec 085 (frontline's Play and checks bar, on its own branch until it merges) holds here; productline's header stays in place.

### Edge Cases

- **The text does not parse**: the last screens stay, faded, with the line and the reason, and the panel's controls and Play are off.
  The same holds when the text stopped parsing on another side, before Screens was opened.
- **A reload while it does not parse**: there are no last screens, so the side gives the reason and a button to the line. The text can be edited.
- **An empty model, or one with nothing for people to see**: a sentence says what to write, with no empty tabs.
- **"Hide from project" on Screens**: the tokens file is kept for the next "Add Screens" and is never shared while hidden, as for Architecture.
- **Another tab changes the tokens file**: this tab shows the new look. If both changed it, the notice for two versions covers it as it covers Architecture. If both save in the very same instant, the later file wins without a notice, because a tokens file has no revision number.
- **A mistake in Architecture's text**: Screens is not affected.
- **A correction while the text is hidden**: it is made all the same, and the text stays hidden.
- **A read-only project**: screens, tabs and Play work; corrections and the tokens controls are off.
- **The code for the side does not load**: "Try again", as on the Model side. The text stays usable.

## Requirements

### What a project saves

- **FR-001**: A project MUST save Screens as one more part, beside `architecture`:

  | Field | What it is | When two tabs changed it |
  |---|---|---|
  | `project.screens.on` | Whether the side is shown | The later write |
  | `project.screens.tokens` | The tokens file's text as it was given; absent means the plain theme | The later write, after the notice |
  | `project.screens.rev` | How often `tokens` changed: each change raises it by one, removing the file included; absent means 0. A tab asks when another file is saved under its own revision or an older one (issue 637) | Goes with `tokens` |

- **FR-002**: Adding, hiding, setting, replacing and removing MUST each be one step in the project's one undo list.
- **FR-003**: The store MUST check only that `tokens` is text of at most 400,000 characters. Reading it is frontline's work, done when the side opens.
- **FR-004**: The open screen, state, level, size and "Plain default" MUST NOT be saved in the project. All but the last are in the address after `&side=screens`.
- **FR-005**: A project file, a duplicate and, while Screens is on, a shared link MUST carry the tokens file. A shared link MUST NOT hold its revision. "Text files" MUST give it as `<name>.tokens.json`.
- **FR-019**: While Screens is on, a shared link MUST be a `#share=` link that says so, also with no tokens file. Today such a project would get a `#play=` link, which opens without Screens. A link that carries Screens opens a project already saved here only when its Screens part, without the revision, is the same too, as for Architecture.
- **FR-020**: A dropped or opened `.json` file MUST count as design tokens when it has no `productline` key and holds a `$value`. Every other `.json` goes where spec 084 sends it. A file chosen in the tokens menu is always read as tokens.

### The side

- **FR-006**: The side MUST be built from frontline's own components. What is private to frontline's page today moves into shared components, and frontline's app MUST look and work as before.
- **FR-007**: These controls of frontline's app MUST appear, in the same places around the screens: the tabs, the wireframe and design pages, Wireframe or Full design, the tokens menu, the three sizes, Full screen, the states, the coverage panel with its corrections, and Play.
- **FR-008**: These MUST NOT appear, because productline has its own: frontline's mark, Docs link, models menu, name box, Download and "Hide model".
- **FR-009**: The text MUST be productline's editor, with completion, "Hide text" and the edge to drag. On this side it also marks the lines on a screen and the lines not covered, as frontline does. Its width is remembered apart from the Model side's and starts at frontline's narrower width, because three panes share the window.
- **FR-022**: The tokens file MUST be editable with one press on Edit look, from the wireframe and the full design, and from the tokens menu, in frontline's own editor, where the text stands, except in a read-only project. What is typed there is saved and undone as typing in the texts is. A text with a problem is not applied and says so, and leaving it asks first. An Undo or Redo MUST show what it changed: the full design for the tokens file, and the text for the model. It opens at its top, and on a phone it is the lower half of the window, under the chosen screen. One drag of a slider MUST be one step of Undo.
- **FR-021**: Pressing a part of a screen MUST light its lines in the text, and the caret on a line of a screen MUST offer that screen. No selection is shared with another side.
- **FR-010**: The page around the drawn screens MUST use productline's theme, light and dark. A drawn screen MUST take its look only from the tokens file or the plain theme.
- **FR-011**: A visit to Screens MUST NOT change how any other side looks.
- **FR-012**: Under 900 pixels the panes MUST stack: the screens, the text, then the coverage panel, with no sideways scrolling of the page at 390 pixels. It opens at the Phone size. From 900 pixels, the Model side's own limit, the panel stands beside the screens: under them, an open screen would show about half as much of itself.

### Corrections and parsing

- **FR-013**: A correction MUST go into the project's one model text through the editor, as a step of its own: typing before it and after it are other steps.
- **FR-014**: The panel's Undo MUST be the project's Undo, shown after a correction until something else changes the project. There is no second list.
- **FR-015**: A text MUST be parsed once for all sides, by the page's own cached parser, after productline's pause of 140 ms.

### Limits

- **FR-016**: The side's code MUST load only when the side opens. `/` MUST stay under its 285 kB, and the side MUST have its own ceiling of 55 kB on top of eventline's engine, which the Model side already loads. The build check that today refuses every frontline module in productline MUST keep refusing them in what `/` loads first.
- **FR-017**: Every control MUST work by keyboard, and axe MUST report no serious or critical finding on the side in light, dark, 390 pixels wide, and while playing. Opening the side moves the focus as opening the others does.
- **FR-018**: archline's build MUST stay byte for byte the same.

## Tests

- **The store**, in Node: each row of FR-001 with two tabs, each step of FR-002, a hidden side in a link, and a round trip through a link, a project file and a duplicate.
- **The browser**, in productline's suite: the four stories, the edge cases, 390 pixels and axe.
- **Two tests for the styles**: the Model side's computed styles are equal before and after a visit to Screens, and a drawn screen's are equal to those in frontline's app for the same tokens, both in light and dark.
- **frontline's own suite** passes unchanged after the first pull request.
- **The weight check** gets a line of its own for Screens.

## Measured first

A throwaway build put frontline's page, from the branch of spec 085, into productline behind a lazy import.
Its models hook was replaced by a small stand-in, so the real numbers will differ a little.
The build check that keeps frontline out of productline was switched off for it.

| Compressed | Before | With Screens |
|---|---|---|
| `/` | 272.5 kB | 272.7 kB |
| Screens, on top of eventline's engine | | 46.2 kB, and 5.8 kB of CSS |
| eventline's engine, shared with the Model side | 60.8 kB | 60.7 kB |

1. **The new switch, buttons and store code are not in the 272.7 kB.** They have 12.3 kB to fit in.
2. **The weight check would fail as it is**: it adds every later chunk to "the drawing", which would be about 116 kB against 80 kB.
3. **The styles leak both ways.** After one visit to Screens, the Model side had frontline's font size, text color and page background, in dark mode too, where the header's white text turned nearly black. The other way, productline's square corners reached a drawn screen's date field: 0 pixels where the plain theme says 6. No tokens file was tried. FR-010, FR-011 and the two style tests come from this.
4. **Typing is quick enough.** From a key to the new wireframes, without frontline's pause of 300 ms, took about 10 ms with 5 screens, 40 ms with 65 (a 30 kB model) and 75 ms with 120 (72 kB). Five runs each, on one computer.
5. **A tokens file makes a link longer**: by about 1,600 characters for both examples that have one. The tool library then passes the 6,000 characters above which spec 084 warns, but it already does so without the file.

## Pull requests

1. **Share frontline's parts.** Move the stage, tabs, states and top controls out of frontline's page; split `frontline.css` into the page's rules and the shared parts' rules. Nothing changes for anyone. It starts when spec 085 is on `main`.
2. **The side.** The saved part, the switch, "Add Screens", the screens, the coverage panel with corrections, Play, the address, the styles and the weight check. The full design has the plain theme.
3. **The tokens file.** Set, replace and remove in the tokens menu, then links and project files. Dropping it and "Text files" need spec 084's files pull request on `main`; if that is late, they follow on their own.

## Files shared with other work

| Files | Who else changes them | How we stay apart |
|---|---|---|
| `components/frontline/*`, `pages/Frontline.tsx`, `styles/frontline.css`, `hooks/use-play.ts`, `lib/frontline*.ts`, `types/frontline.d.ts`, `vite.config.ts`, `scripts/app-suites.js`, the app's `PERFORMANCE-STANDARDS.md` | Spec 085 | Pull requests 1 and 2 both change some of them, and 1 waits for 085 to merge |
| `hooks/use-project.ts`, `hooks/use-model-view.ts`, `lib/model/link-view.ts`, `pages/Project.tsx`, `ProjectBar.tsx`, `ProjectNotices.tsx`, `types/productline.d.ts`, `src/project/links.js` | Spec 084, links | Pull request 2 waits for it to merge |
| `src/project/files.js`, `lib/project-files.ts`, `ProjectsMenu.tsx`, `DropFile.tsx` | Spec 084, files | The drop and "Text files" wait for it; the files lane keeps the one drop handler, and Screens adds the tokens case to it |
| `src/project/record.js`, `store.js`, `lib/model/side.ts`, `SideSwitch.tsx`, `ModelPanel.tsx`, `check-route-weights.mjs` | Nobody now | This work owns them until pull request 2 merges |

New code goes into new files where it can: `components/productline/ScreensSide.tsx`, `hooks/use-screens.ts` and `src/project/screens.js`.

## Questions, answered 2026-12-27

The recommendations on questions 1 to 6, 8 and 9 were accepted.
Question 7 is waiting for the owner and blocks nothing.

1. **Which text pane does Screens get?** Recommended: productline's editor with frontline's line marks added (FR-009). It is the same text on every side, so it should be the same editor with the same Undo.
2. **Can people edit the tokens on the page?** Recommended: no, only choose, replace, remove and download the starter file, as in frontline. A small built-in editor can come later if someone asks. It came before the first release: frontline's editor stands where the text stands (FR-022, issue 472).
3. **Wireframe or full design first?** The mock opens on the full design and frontline on the wireframe. Recommended: the full design when the project has a tokens file, else the wireframe.
4. **Does a chosen name follow to another side now?** Today the Model side shares its selection with no other side. Recommended: no. Inside Screens, the text and the screens find each other (FR-021), which is as far as the Model side goes. The other way is to let Model and Screens share one selection now, as they show the same text, with Architecture to follow in "The sides together".
5. **What does "Fit height" mean for a screen?** Recommended: nothing. It is for diagrams. A screen is drawn as in frontline: the largest size that fits the width at 45% or more.
6. **What else may a tokens file set?** Recommended: exactly what frontline's engine reads on the day pull request 3 starts. A new token belongs in the engine, so that frontline's app and CLI get it too, and it needs no change here.
7. **Is a `billing.front` file still wanted?** Waiting for the owner. frontline's README calls it the home of these facts, "in a later slice". Today frontline reads them from `billing.dsl` and writes its corrections there. Recommended: not in this work, and not needed for the first release. It would be a new format in the engine first, and frontline's app and CLI would need it too.
8. **Where does a dropped tokens file (FR-020) go when Screens is not open?** Recommended: nowhere. A message says to open Screens and drop it there, so a file never changes a side that is out of sight.
9. **Is Play part of the first release of this side?** Recommended: yes, in pull request 2. It comes with the shared parts, and leaving it out would take extra work.
