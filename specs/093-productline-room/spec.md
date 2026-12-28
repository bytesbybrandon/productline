# Feature Specification: The Room

**Branch**: `docs/productline-room` | **Created**: 2026-12-27 | **Status**: Decided on 2026-12-28: before the first release as an introduction with one small model on productline's landing page and docs, and not in the app

**Input**: Item 5 of the [brief's order of work](../069-productline/brief.md): the model as blocks with a wall for each side.
It is M53 in [spec 078's parity list](../078-productline-model-diagrams/parity.md), which asked for a try on a large model before anything is promised.
The mock is `specs/069-productline/mocks/app` on `chore/dev-all-products`.

## What was decided

The owner decided on 2026-12-27, and made clear on 2026-12-28:

1. The Room is an introduction to productline, with one small model, the billing example.
   It stands on the landing page and in the docs before the first release.
2. In the app, as a view of a person's own project, it is not in the first release ([issue 411](https://github.com/bytesbybrandon/productline/issues/411)).

The rest of this spec was written before that, for a room in the app, and is kept as the record of the try.
For the introduction, this is what counts:

| Part | For the introduction |
|---|---|
| FR-001 to FR-004, the canvas and its colors | Stay |
| FR-007, code that loads by itself in at most 15 kB | Stays, without frontline's engine |
| FR-011 to FR-016, keyboard, screen readers, reduced motion and weak devices | Stay |
| FR-005, FR-006 and FR-008 to FR-010, for a person's own project, large models and the app's `/` | Fall away |
| FR-017 | Falls away: there is no project |
| User Story 1 | Stays, without "Full drawing" and the panel |
| User Story 2 | Stays, without going to a side |
| User Story 3, "Room" and "Full drawing" in the app, one context at a time, gliding | Fall away |

[Spec 094](../094-productline-landing-and-docs/spec.md) says where it stands on both pages, and holds its requirements there (FR-015 to FR-017).

## The idea

Every command, event, read model and automation is one block.
Its front, its side and its top face a wall each, and each wall shows the same blocks as one side of the project draws them.
So one picture says that Model, Architecture and Screens are three views of one thing.

## What the try showed

Two throwaway prototypes were measured: the mock's own room, made of HTML blocks turned with CSS, and the same picture drawn on a plain 2D canvas.
Neither is in the repository.
The mock uses no WebGL, and the canvas needs none: the room has no perspective, so every face is a flat, slanted rectangle.

The mock's room can already draw one context of a large model; its README says that everything in one room was never tried.
Three models were used: `billing` (8 blocks), one context of the mock's large example (Orders, 29 blocks), and that example whole (20 contexts, 240 commands, 566 blocks).

### Frames per second

Each number is the slowest and the fastest of four motions of 3 seconds: turning at whole size, turning close up, tilting and zooming.

| Where | Blocks | HTML, as in the mock | Canvas |
|---|---|---|---|
| 1280 x 800, Chrome's hardware path | 8 | 33 to 39 | 57 to 60 |
| | 29 | 8 to 26 | 60 |
| | 566 | 2 to 12 | 22 to 60 |
| 390 x 844, processor slowed four times, hardware path | 8 | 24 to 36 | 60 |
| | 29 | 8 to 29 | 60 |
| | 566 | 2 to 12 | 22 to 60 |
| 1280 x 800, Chrome without hardware drawing | 8 | 2 to 3 | 60 |
| | 29 | 1 to 2 | 60 |
| | 566 | 0.3 to 3 | 60 |

The 22 is turning all 20 contexts at whole size; every other canvas motion on that model reached at least 59.

### Start, script and weight

| | HTML | Canvas |
|---|---|---|
| First frame, 8, 29 and 566 blocks, 1280 | 40, 52 and 155 ms | 32, 44 and 76 ms |
| The same on the slowed phone | 88, 167 and 1,082 ms | 70, 119 and 269 ms |
| Main thread for each frame, 566 blocks, 1280 and slowed phone | 88 and 190 ms | 2 and 7 ms |
| Compressed code, without engines | 6.0 kB and 1.9 kB of CSS | 8.4 kB |

The first frame includes parsing the text, and starts after the code and the fonts have loaded.
The code is the prototype's, with the mock's placing, camera and walls.
Opening the room in a project with Screens also loads Screens' own code, 45 kB, when that side has not been opened yet.

### How far these numbers can be trusted

- The computer that measured has no graphics card that Chrome could use, so "hardware path" is that path run by the processor.
  A real graphics card should make the HTML faster, perhaps fast enough for 8 and 29 blocks: there the page's own thread needs only 1 to 4 ms for each frame.
  It cannot take away the 88 and 190 ms of 566 blocks.
- Slowing the processor slows the page's own thread only, not the drawing behind it.
  No real phone was tried.
- Each case was measured once.
- The canvas draws the tops as plain lines of text, simpler than the mock's small forms, and at most two dots for each px, where the HTML phone run had three.
- At 1280, `billing` whole is already as large as "close up", so its two turning runs are the same size.
- The canvas prototype had the camera and the pictures only: no keyboard, no reduced motion, no pressing, no gliding and no grouping by service.

### What was wrong with the mock's way

- Without hardware drawing, Chrome paints the three walls over each other in the wrong order, also on the mock's own home page: the blue wall is gone, and white text stands on a pale floor.
- On 566 blocks no graphics card helps, because the page's own thread is busy for 88 ms for each frame.

So for the sizes worth drawing, the canvas is chosen for one reason: it is right and smooth also where the browser has no hardware drawing.
Its price is that nothing on it can have the focus or be read out, so the list of FR-012 has to be built beside it, and the small forms on the tops go.
Question 4 can still change this choice.

### How many blocks can be read

A name is 20 px high at full size.
This is its size when the whole room fits in 1280 x 800, with nothing beside it.

| Model | Blocks | Name |
|---|---|---|
| `starter` | 3 | 13 px |
| `billing` | 8 | 10.5 px |
| `payment-webhook` | 9 | 6.7 px |
| `rate-limiter` | 15 | 4.6 px |
| `tool-library` | 24 | 4.4 px |
| One context of the large example | 29 | 3.6 px |
| `twitter-pure`, `twitter-ui` | 26 | 3.1 px |
| The large example whole | 566 | 0.2 px |

On a phone of 390 px, `billing` whole has names of 6 px, so not even a room of that size can be read whole there.

So on a desktop the whole room can be read up to about 8 blocks.
One context at a time does not solve it: Orders alone gives 3.6 px.
Above 8 blocks a person sees either all of it without names, or a few blocks with names and almost nothing of the walls.
The placing rules cause this: no two blocks of one tier share a place in time or a slot, so the room grows along both walls with every block.
With 20 contexts it is 72,300 px by 95,300 px, nearly all of it empty.

## Is it worth its cost?

**As a place to work: no.**
It shows nothing that the three sides do not show better.
Blocks hide each other, names stand at an angle, and most real models have more than 8 blocks.
After spec 091 a chosen name is already marked on every side, and the panel says what it is on each: that is the room's message, readable, for any size of model.

**As an explanation: yes, for a small model.**
Nothing else says in one look that the three sides are one thing.
That is worth most to somebody who meets productline for the first time.

Speed and weight are not the reason to say no: on a canvas it is fast, and `/` should grow only by a button and the loading, which I estimate at under 0.5 kB and have not measured.
The cost is a second drawing of everything, with its own placing, theme, keyboard use and tests, which has to follow each change of the three sides.

**Recommendation**: do not hold the first release for it.
If it is built, build what is below: the canvas, one context at a time, opened by those who ask for it.
The owner decided that everything in the mocks comes before the first release, so this is the owner's to decide (question 1).

## What the mock shows, and what the app would do

| In the mock | In the app |
|---|---|
| "Room" and "Full drawing" | The same two buttons, beside the switch between sides |
| The drawing fades while the room faces its wall, then the room turns to the corner | The same |
| Minus, plus and the wheel | The same; a pinch too. A wheel zooms only with Ctrl held, so that the page still scrolls |
| Dragging turns the room, and it springs back | The same; on touch only sideways, because up and down is scrolling |
| Pressing a block, or its place on a wall, chooses it | The same; it is the one chosen name of spec 091 |
| Threads from the chosen block to its place on each wall | The same |
| A side that is not in the project is a blank wall | The same |
| A block that is still in the model glides to its new place | The same, in 300 ms instead of 650, and only for models of up to 60 blocks |
| A press on a block unfolds it into three sides under the room | Spec 091's panel, which says the same for every side |
| "Room" on a large model enters the first context | The overview's cards stand there until a context is chosen, as on every side after spec 091 |
| One look, navy and blue | Light and dark, as productline |

### Left out, and why

These would be left out for good, not for later, so they need the owner's yes.

| In the mock | Why not |
|---|---|
| Blocks made of HTML | See the numbers above |
| "Everything" of a large model in one room | It is a line of dots, as the try showed |
| Small forms with fields and buttons on the blocks' tops | The name and up to three lines of text. The real screen is one press away |
| Blocks that drop in one after the other when the room opens | It delays the first look by more than a second, each time |
| The room on a home page and in the docs | Built after all, as the introduction ([spec 094](../094-productline-landing-and-docs/spec.md)) |

## What it shows for each side

| Wall | What is on it | From |
|---|---|---|
| Model, in front | Each block's place in time and tier, and what follows what | eventline's parsed model |
| Architecture, to the side | Each block's place in where it runs: the service, the event store, the read models, the workers; and a cache where there is one | The project's `.arch` text |
| Screens, the floor | Each screen as a sheet, with the blocks that stand on it; a suggested one says so | frontline's result, as the Screens side uses it |

The Architecture wall is simpler than archline's drawing: it says where something runs, not how it is connected.
In the mock it always shows archline's default style, which would be wrong for a project with services; FR-005 corrects that.

## User Scenarios & Testing

### User Story 1 - See that the sides are one thing (Priority: P1)

**Independent Test**: open the billing example with all three sides, press "Room", press `OverdueInvoices`: it is marked on both walls and on the floor.

1. **Given** a project, **When** they press "Room", **Then** the blocks stand in front of a wall for each side.
2. **Given** a chosen block, **Then** threads lead to its place on each wall, and spec 091's panel says what it is there.
3. **Given** the room faces a wall, **When** they press "Full drawing", **Then** that side opens with the same name chosen.

### User Story 2 - Use it without a pointer, or without motion (Priority: P1)

**Independent Test**: with the keyboard only, open the room, face each wall, choose a block and go to its side; do it again with reduced motion on.

1. **Given** the keyboard, **When** they press an arrow key in the room, **Then** the next block in that direction has the focus and is in view, and its name and kind are read out.
2. **Given** reduced motion, **When** the view changes, **Then** it changes at once, without a turn.

### User Story 3 - A large model (Priority: P2)

**Independent Test**: open the example of 20 contexts, choose Orders and press "Room": 29 blocks, and turning stays smooth.

1. **Given** no context is chosen, **Then** the overview's cards stand in the room's place, and choosing one opens its room.
2. **Given** a room too large to read at once, **Then** it opens close to the chosen name, with names of at least 10 px.

### Edge Cases

- **The text does not parse**: the room keeps its last blocks and says it is behind, as the drawings do.
- **An empty model**: "Room" is not there.
- **A model without contexts and with more than 60 names**: the room opens close to the chosen name, and says that the whole of it is too large to read.
- **The code does not load**: the side stays open, with a line that says so and "Try again".
- **The canvas gives no drawing context**: the same line, without "Try again".

## Requirements

### Drawing

- **FR-001**: The room MUST be drawn on a 2D canvas, without WebGL, CSS 3D or a library.
- **FR-002**: Words that would be lower than 3.5 px MUST NOT be drawn, and neither MUST anything outside the window.
- **FR-003**: It MUST draw a new frame only while something moves or changes.
- **FR-004**: It MUST use productline's colors in light and dark, and an event MUST have the color it has on the board.
- **FR-005**: The Architecture wall MUST group the blocks as the project's style and services do.
- **FR-006**: The room MUST use the model, the architecture and the screens that the sides already worked out, and parse nothing again.

### Loading and speed

- **FR-007**: Its code MUST load when the room is first opened, in a chunk of its own of at most 15 kB, with its own line in the weight check.
  frontline's engine loads with it only when Screens is in the project.
- **FR-008**: `/` MUST grow by at most 0.5 kB.
- **FR-009**: With 60 blocks, turning and zooming MUST keep the work for each frame under 8 ms at 1280, and under 16 ms with the processor slowed four times.
- **FR-010**: After the code has loaded, the first frame MUST come within 200 ms at 1280 and 400 ms with the processor slowed four times, for one context of the large example.

### Without a pointer, motion or a strong device

- **FR-011**: "Corner", "Model", "Architecture" and "Screens" MUST be buttons that turn the room, and minus and plus MUST be buttons, so nothing needs a drag.
- **FR-012**: The blocks MUST be one stop of the Tab key, as a list with real elements beside the canvas: left and right go through time, up and down through the tiers, Enter chooses.
- **FR-013**: Each item MUST be named by its name, its kind, where it runs and its screen, and the canvas itself MUST be hidden from screen readers.
- **FR-014**: The focused block MUST have a ring with a contrast of at least 3:1 on every wall, in both modes.
- **FR-015**: With reduced motion, every view MUST change at once, and nothing glides or fades.
- **FR-016**: When five frames in a row take longer than 50 ms, the room MUST stop animating its turns until it is opened again.
  Nothing else changes, because the canvas is the same on every device.
- **FR-017**: The room MUST NOT be in the address, a link or the project: a reload opens the side that was last in view.

The 60 blocks, the 15 kB and the 0.5 kB are my estimates, to be checked in the first pull request; the prototype's code was 8.4 kB without keyboard, themes from productline or grouping.

## Success Criteria

- **SC-001**: The three independent tests pass, at 1280 and 390 px, light and dark.
- **SC-002**: axe finds nothing in the room, and each step of User Story 2 is a browser test.
- **SC-003**: The budgets of FR-007 to FR-010 are measured in the build and in a browser test.
- **SC-004**: archline's build is unchanged, and so are frontline's styles.

## Order of work

The introduction on the landing page and in the docs, in spec 094's order and by the table under [What was decided](#what-was-decided).
Nothing in the app before the first release.

## Questions

1. **Is it built before the first release?** On the landing page and in the docs yes, in the app no (owner, 2026-12-28).
2. **Or only as an explanation?** Yes: only as an introduction, with one small model (owner, 2026-12-27).
3. **Is one context at a time enough?** It no longer matters: the introduction has one small model and no contexts to choose from.
4. **Can somebody try both prototypes on a computer with a graphics card, and on a phone?** Not done, and nothing waits for it.
   The prototypes are not kept in the repository, so the plan for the introduction measures its own page on both.
