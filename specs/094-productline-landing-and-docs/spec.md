# Feature Specification: productline's landing page and docs

**Branch**: `docs/productline-landing-and-docs` | **Created**: 2026-12-27 | **Status**: Draft, waits for the answers under [Questions](#questions)

**Input**: productline's app has no page that says what it is, and no docs.
`/productline/` is a plain list of three tools that leaves the app out.
The owner decided in [spec 069](../069-productline/spec.md) that `/productline/` is the landing page and `/productline/app/` the app.
The mock is `specs/069-productline/mocks` on `chore/dev-all-products`: `index.html` is the home page and `docs/index.html` the one docs page it draws.

## The idea

**The landing page** says one thing: you write a system once, and three sides of it follow.
It shows that with the three real drawings of the billing example, side by side, and one line through the same name in all three, as in productline's mark.
A person can type a new name and see it change on every side.

**The docs** are one page about what belongs to productline alone: how the sides fit, and what happens to your work.
Each language keeps its own docs, and the page links to them.

## Every part of the mock

"Built" means it exists today, "to build" is this spec's work, and "left out" has its reason.

### Home page

| In the mock | State | In the proposal |
|---|---|---|
| Mark, "Docs", "eventline", "archline", "Open the app" | To build | The same, with frontline and a light and dark switch. On a phone the three tools are only at the end of the page |
| "Describe your system once." and the button "Write your first sentence" | To build | The same |
| The room, turned by scrolling through six stops | Waits for spec 093's answer (pull request 408) | Three real drawings stand in its place; see [With and without the Room](#with-and-without-the-room) |
| The stops "event model", "architecture" and "screens", each with its text | To build | Three sections, one for each side, with that side's whole drawing |
| "Rename it once." with a field | To build | The same field, directly over the three drawings, on the first screen |
| "Leave a wall blank." with two switches | To build as text; switches left out | Without walls there is nothing to blank. The files section says that Architecture is added later and that hiding it loses nothing |
| Buttons Corner, Model, Architecture, Screens, and dragging | Waits for spec 093 | They belong to the room |
| "You leave with plain text." with three files | To build | The same, with `billing.tokens.json` in place of `billing.front`, which does not exist: Screens keeps no text of its own (spec 086) |
| "Fill in the blanks. That's a model." and "Open this in the app" | To build | The same. The app already opens the `#play=` link it makes |
| "This is a design mock" and "Today: eventline and archline" | Left out | It will be real |
| | To build | "Each side also works alone.": the three tools with their descriptions, which is the job of today's page |

### Docs

| In the mock | State | In the proposal |
|---|---|---|
| "How the parts fit", with the three parts as buttons that turn the room | To build | The same text beside the three drawings; the buttons belong to the room |
| "Add or hide a part", with two switches | To build as text; switches left out | They only blanked the room |
| "When the model changes", with "As written", "Half typed" and "Renamed" | To build | The same, with all three results written into the page by the engines |
| "Rename without losing a choice" | To build | The same; tried with `archline-axi check`: the id keeps the cache, and a retyped name gives the warning |
| "Architecture and Screens are siblings" | To build | Three lines under the drawings |
| "Checks that need both" | Later | productline has no such check yet. The first, M44, waits for a fact that a screen can state about old data; its section comes with it |
| "Your files" | To build | The same, with the project file and links, which came with spec 084 |
| The room beside the text on every section | Waits for spec 093 | The page works without it |
| "Your first project", "Bring in saved work", "Share a project", "Project files" (named, not drawn) | To build | Sections of the one page |
| "Write the model", "Choose an architecture", "Check your screens", "Command line" (named, not drawn) | Left out | eventline's, archline's and frontline's docs already say this. A second copy would grow apart from the first |
| "eventline", "archline" and "frontline" under Languages | To build | Links to their docs |
| "Docs" in the app (M10) | To build | One entry in the app's projects menu. Spec 078 left it out only because there was no page |

## With and without the Room

The page has one place for the picture, under the rename field.

- **Without the Room**, the three drawings stand there with the line through them.
- **With the Room**, the room of the billing example stands there, and turns by its own buttons. The three sections below it already show each side whole, so nothing else on the page changes.

The rename field works with either.
The mock's walk by scrolling, 6.8 screens long, is not proposed in either case: the page would be unusable without the room, and long to get through with it.
So the page can be built and published now, and spec 093's answer changes one place in it.
In the docs, the room could stand in "Three sides, one model" in the same way.

## How it is made

Both pages are plain HTML, written during the site's build.

- A script in productline's app runs the three engines on `billing.dsl` and writes their own drawings into the page: eventline's board, archline's drawing and frontline's screen.
- So the visitor's browser loads no engine and no React, and a drawing can never differ from what the tools draw.
- One small script does the rename, the line, the sentence, the switch for light and dark, and the three states in the docs.

A React page like frontline's was the other way.
frontline's landing page has 188 kB of its 200 with its own engine and eventline's parser, and this page would need archline's too.

The prototype was made this way.
The landing page is 17.8 kB compressed with its styles and drawings, and the docs page 13.5 kB.
Its script is 1.2 kB so far, with the rename and the line; the sentence, the switch and the three states are not in it yet.
Fonts come on top: about 90 kB for Archivo and 15 kB for each weight of IBM Plex Mono, which the app uses too.

## User Scenarios & Testing

### User Story 1 - Understand it in one look (Priority: P1)

**Independent Test**: open `/productline/` at 1280 x 800 and, without scrolling, see the headline and one name marked on three sides; type `sendBill`, and see it on each.

1. **Given** the page, **When** they type a name, **Then** the model, the architecture and the screen show it, and the screen's title and button say "Send bill".
2. **Given** an empty field, **Then** the drawings keep the last name.
3. **Given** no JavaScript, **Then** everything can be read, and the fields that need it are not there.

### User Story 2 - Start with a sentence (Priority: P1)

**Independent Test**: fill in the three blanks, press "Open this in the app", and find that model there.

1. **Given** three filled blanks, **When** they press the button, **Then** the app opens a model that eventline reads without errors.
2. **Given** an empty blank, **When** they press it, **Then** the page says so and the blank has the focus.

### User Story 3 - Find out what happens to my work (Priority: P1)

**Independent Test**: from the app, open Docs and find in under a minute what a hidden side loses, and how to take a project to another computer.

### User Story 4 - Find one of the tools (Priority: P2)

**Independent Test**: from `/productline/`, reach eventline, archline, frontline and each one's docs, with the keyboard only.

### Edge Cases

- **A long name**: the field takes 18 characters, which fit in every drawing.
- **A word that eventline keeps for itself**, or letters outside a to z, in the sentence: the page says what to change, and never opens a model with an error.
- **Storage is blocked**: the pages open light, and the switch works until the page is closed.
- **An old link to `/productline/`**: the address stays.

## Requirements

- **FR-001**: `/productline/` MUST be the landing page and `/productline/docs/` the docs page. No existing address may change.
- **FR-002**: Every drawing on both pages MUST be written by the engines during the build, from the billing example.
  The build MUST fail when an engine refuses the example or does not draw a name that the page marks.
- **FR-003**: Each side MUST look as it does in the app, so Architecture is on paper in dark mode too.
- **FR-004**: The pages MUST load no engine and no framework. Each MUST stay under 200 kB, the ceiling for a public page, and have a line in the weight check of at most 10 kB of script.
- **FR-005**: They MUST open light, and share the app's switch and its saved choice.
- **FR-006**: They MUST work at 1280 and 390 px. Only a drawing scrolls sideways, inside its own frame, which the keyboard can reach.
- **FR-007**: Nothing on them MUST move by itself. The line has no animation, so reduced motion needs no second version.
- **FR-008**: On a phone the drawings MUST stand under each other without the line, because it would cross their text.
- **FR-009**: The line MUST be hidden from screen readers, and each drawing MUST have a name that says what it shows.
- **FR-010**: The sentence MUST be tried with eventline's parser in the tests, over a list of words that includes eventline's own.
- **FR-011**: The docs MUST name the app's buttons as the app does, and a browser test MUST check each name against the app.
- **FR-012**: Every model and name on the pages MUST come from the public examples.
- **FR-013**: The app's projects menu MUST have "Docs", and the landing pages and docs of the three tools MUST keep the links to productline that they have today.
- **FR-014**: The site's accessibility and disclosure checks MUST cover both pages.
- **FR-015**: If the Room comes to these pages, its code MUST load by itself, after the page, and the three drawings MUST stay for everybody whose browser does not load it.

## Success Criteria

- **SC-001**: The independent tests pass at both sizes, light and dark.
- **SC-002**: The accessibility check finds nothing serious on either page.
- **SC-003**: Both pages stay under 200 kB in all, fonts included.
- **SC-004**: archline's and frontline's builds are unchanged.

## Order of work

1. The landing page, with the script that writes the drawings and the link from the app.
2. The docs page. "Hide from project" and what it says about following the architecture's text are true only after spec 091's work is merged, so it comes after that.

## Questions

1. **May the landing page be published before the Room is decided?** Recommended: yes. It is complete without it, and the Room would change one place.
2. **Is the mock's walk by scrolling dropped, also if the Room is built?** Recommended: yes, for the reasons under "With and without the Room". It is in the owner's mock, so the owner decides.
3. **One docs page, or the nine the mock names?** Recommended: one. Five of them belong to productline and are short; the other four are in the tools' own docs.
4. **Billing or the tool library?** Recommended: billing. It fits on three small drawings, it is the mock's example, and it has a real gap to show in red. frontline's page already has the tool library.
5. **Does the page open light for everybody?** Recommended: yes, as the app does, and not by the computer's own setting.
