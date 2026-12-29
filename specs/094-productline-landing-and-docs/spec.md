# Feature Specification: productline's landing page and docs

**Branch**: `docs/productline-landing-and-docs` | **Created**: 2026-12-27 | **Status**: Approved, with every question answered on 2026-12-28; being built in the order below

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
No part of either page is built.
What they need from elsewhere is: productline's mark, the light and dark switch with its saved choice, the app's `#play=` links, the billing example, and the drawings of all three sides.

### Home page

| In the mock | State | In the proposal |
|---|---|---|
| Mark, "Docs", "eventline", "archline", "Open the app" | To build | The same, with frontline and a light and dark switch. On a phone the three tools are only at the end of the page |
| "Describe your system once." and the button "Write your first sentence" | To build | The same |
| The room, turned by scrolling through six stops | The room to build, as the second pull request; the walk by scrolling left out (owner, 2026-12-28) | The Room is the first view, and keeps turning by itself; see [With and without the Room](#with-and-without-the-room) |
| The stops "event model", "architecture" and "screens", each with its text | To build | Three sections, one for each side, with that side's whole drawing |
| "Rename it once." with a field | To build | The same field, in the first view with the Room |
| "Leave a wall blank." with two switches | To build as text; switches left out | The page also has to say it where the Room does not load. The files section says that Architecture is added later and that hiding it loses nothing |
| Buttons Corner, Model, Architecture, Screens, and dragging | To build with the Room | The buttons, and the arrow keys. Dragging is left out: the buttons do all it did, and on a phone it would fight with scrolling |
| "You leave with plain text." with three files | To build | The same, with `billing.tokens.json` in place of `billing.front`, which does not exist: Screens keeps no text of its own (spec 086) |
| "Fill in the blanks. That's a model." and "Open this in the app" | To build | The same. The app already opens the `#play=` link it makes |
| The line of text under the room, about the chosen name | To build | One sentence over each drawing: what the name is on that side |
| "This is a design mock" and "Today: eventline and archline" | Left out | It will be real |
| | To build | "Each side also works alone.": the three tools with their descriptions, which is the job of today's page |

### Docs

| In the mock | State | In the proposal |
|---|---|---|
| "How the parts fit", with the three parts as buttons that turn the room | To build | The same text, with the Room and its buttons beside it. The three drawings stand in the text where the Room does not load |
| "Add or hide a part", with two switches | To build as text; switches left out | They only blanked the room; Architecture's wall is blank while this section is read |
| "When the model changes", with "As written", "Half typed" and "Renamed" | To build | The same, with all three results written into the page by the engines |
| "Rename without losing a choice" | To build | The same; tried with `archline-axi check`: the id keeps the cache, and a retyped name gives the warning |
| "Architecture and Screens are siblings" | To build | Three lines under the drawings |
| "Checks that need both" | Later | productline has no such check yet. The first, M44, waits for a fact that a screen can state about old data; its section comes with it ([issue 415](https://github.com/bytesbybrandon/productline/issues/415)) |
| "Your files" | To build | The same, with the project file and links, which came with spec 084 |
| The room beside the text on every section | To build | The same: it turns to the side that the section in view is about (owner, 2026-12-28) |
| "Your first project", "Bring in saved work", "Share a project", "Project files" (named, not drawn) | To build | Sections of the one page |
| "Write the model", "Choose an architecture", "Check your screens", "Command line" (named, not drawn) | Left out | eventline's, archline's and frontline's docs already say this. A second copy would grow apart from the first |
| "eventline", "archline" and "frontline" under Languages | To build | Links to their docs |
| "All docs" | Left out | There is one page. On a phone its list of sections stands after the text, as in the mock |
| "Rename something and watch it follow." with "Open the billing example" at the end | To build in another place | The link is the first step of "Your first project". A second one at the end says the same |
| Footer: mock notice, productline, App | To build | Without the notice, with the source on GitHub |
| "Docs" in the app (M10) | To build | One entry in the app's projects menu. Spec 078 left it out only because there was no page |

## With and without the Room

The first view keeps a place for the Room beside the headline from the first frame.

- **With the Room**, the room of the billing example appears in that place when its code has loaded. It keeps turning by itself, side by side and back to the corner, and it turns by its own buttons. The three sections below it show each side whole.
- **Without the Room**, the first view is only as high as its words, and the three drawings stand under it with the line through them.

The rename field works with either.
The mock's walk by scrolling, 6.8 screens long, is dropped (owner, 2026-12-28): the page would be unusable without the room, and long to get through with it.
The owner decided on 2026-12-28 that the Room is on both pages before the first release, as an introduction with the billing example ([spec 093](../093-productline-room/spec.md)).
In the app it stays out ([issue 411](https://github.com/bytesbybrandon/productline/issues/411)).
In the docs it stands beside the text all the way down, and turns to the side that the section in view is about.
On a phone it is a strip over the text, without buttons.
Where it cannot load, the three drawings stand in "Three sides, one model".

## How it is made

Both pages are plain HTML, written during the site's build.

- A script in productline's app draws `billing.dsl` during its build: eventline's engine gives the board, frontline's gives the screen, and archline's app gives the architecture, by drawing its own `DiagramCanvas` component without a browser.
- So the visitor's browser loads no engine and no React, and a drawing can never differ from what the tools draw.
- One small script does the rename, the line, the sentence, the switch for light and dark, and the three states in the docs.

A React page like frontline's was the other way.
frontline's landing page has 188 kB of its 200 with its own engine and eventline's parser, and this page would need archline's too.

The prototype was made this way.
Compressed, with their styles and drawings, the landing page is 18 kB and the docs page 14 kB.
Its script is 1.2 kB so far, with the rename and the line; the sentence, the switch and the three states are not in it yet.
The fonts are 166 kB, the same files the app uses: Archivo 90, IBM Plex Sans 46 for the drawn screen, and two weights of IBM Plex Mono at 15 each.

What the build has to change:

- `products/productline/app` writes both pages into a folder of their own when it builds.
- `scripts/build-pages.js` copies that folder in place of `pages/index.html`, which goes away, and its test follows.
- `test/pages-root.test.js` allows no written site address, so the links come from `pages.json`.
- The weight check reads Vite's list of files, which these pages do not have, so it gets a way to weigh the script inside a page.
- `pages.yml` and `ci.yml` already build the app before they put the site together, so their steps stay.

## User Scenarios & Testing

### User Story 1 - Understand it in one look (Priority: P1)

**Independent Test**: open `/productline/` at 1280 x 800 and, without scrolling, see the headline and the Room with one name marked on three sides; type `sendBill`, and see it on each.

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

- **A long name**: the drawings and the Room show 12 characters, the last one "…" when the name is longer, and a screen reader hears all of it. That is the most that fits on archline's label for the call; 18 were tried and ran over it and over eventline's box.
- **A word that eventline keeps for itself**, or letters outside a to z, in the sentence: the page says what to change, and never opens a model with an error.
- **Storage is blocked**: the pages open light, and the switch works until the page is closed.
- **An old link to `/productline/`**: the address stays.

## Requirements

- **FR-001**: `/productline/` MUST be the landing page and `/productline/docs/` the docs page. No existing address may change.
- **FR-002**: Every drawing on both pages MUST be written by the engines during the build, from the billing example.
  The build MUST fail when an engine refuses the example or does not draw a name that the page marks.
- **FR-003**: Each side MUST look as it does in the app, in both modes.
  Architecture becomes fully dark in dark mode (decision 6). These pages MUST take the values the app has for it (pull request 418).
- **FR-004**: The pages MUST load no engine and no framework. The ceiling for a public page is 200 kB of compressed JavaScript; each of these MUST stay under 10 kB of it without the Room and 25 kB with it, and have a line in the weight check.
- **FR-005**: They MUST open light, and share the app's switch and its saved choice.
- **FR-006**: They MUST work at 1280 and 390 px. Only a drawing or a line of code scrolls sideways, inside its own frame, which the keyboard can reach.
  In the three sections a drawing keeps its full size, so its names are as large as in the tools.
- **FR-007**: On the landing page the Room MUST keep turning by itself, to Model, Architecture and Screens, back to the corner and round again (owner, 2026-12-28, in place of one round).
  It stands for 2 seconds before the first turn and for 4 at each side and at the corner between two rounds, and a turn takes 1.
  A press, a key, the focus or typing in the Room or its name field MUST stop it, and after that only its button starts it again, with Model. The button MUST pause it too.
  It MUST wait while it is out of view or the tab is hidden, and it MUST NOT start by itself with reduced motion.
  In the docs the Room turns only when somebody reads on, follows a link or presses a button. Nothing else on either page may move by itself.
  There each section MUST have the Room for at least 250 px of scrolling, the last one included, and a link to a section MUST show that section's side (owner, 2026-12-29).
- **FR-008**: On a phone the drawings MUST stand under each other without the line, because it would cross their text.
- **FR-009**: The line MUST cross no label and no other element's box, at any width that shows it. It may cross a drawing's own arrows and the frame of the command's boundary. It MUST be hidden from screen readers, and each drawing MUST have a name that says what it shows.
  A part inside a drawing MUST NOT have a label of its own, because it is no button here as it is in the app.
- **FR-010**: The sentence MUST be tried with eventline's parser in the tests, over a list of words that includes eventline's own.
- **FR-011**: The docs MUST name the app's buttons as the app does, and a browser test MUST check each name against the app.
- **FR-012**: Every model and name on the pages MUST come from the public examples.
- **FR-013**: The app's projects menu MUST have "Docs", which may add at most 0.2 kB to the app's `/`, and the landing pages and docs of the three tools MUST keep the links to productline that they have today.
- **FR-014**: The site's accessibility and disclosure checks MUST cover both pages.
- **FR-015**: The Room's code MUST load by itself, after the page and only when its place is about to be seen, in a chunk of at most 15 kB compressed, and the three drawings MUST stay for everybody whose browser does not load it.
- **FR-016**: The Room MUST be a 2D canvas that turns by buttons and by keyboard, and changes at once with reduced motion.
- **FR-017**: In the Room, the names of the billing example MUST be readable at 1280 px, a rename MUST show there too, and in dark mode the wall of Architecture MUST have the app's navy.
  On a phone the landing page MUST open with the whole Room, though its names are small there (owner, 2026-12-28, in place of a view close to the renamed command). A turn to a side makes them larger, and the name field under it says the name.
- **FR-018**: Nothing on the page may move while it loads or while the Room turns: not when its fonts arrive, and not when the Room appears.
  The layout shift of the whole load MUST stay under 0.02 at 390, 768, 1280 and 1920 px.
  The drawings show only where the Room cannot load, so there the page changes once.
- **FR-019**: The canvas MUST have a name for screen readers that says what it shows, with the name typed last, and the pressed button MUST say which view is on.
  Dragging, and pressing a block, do nothing (owner, 2026-12-28).
- **FR-020**: The landing page, the docs page and the app MUST have a canonical address, and a title, description and picture for a shared link, and `/productline/sitemap.xml` MUST list them.
  The picture shows the name and the Room, with the name readable at 500 px width.

## Success Criteria

- **SC-001**: The independent tests pass at both sizes, light and dark.
- **SC-002**: The accessibility check finds nothing serious on either page.
- **SC-003**: Without the fonts, everything a page loads is at most 40 kB compressed, the Room included.
- **SC-004**: archline's and frontline's builds are unchanged.

## Order of work

1. The landing page with the three drawings and the script that writes them.
2. The Room on the landing page. The owner approved the prototype on 2026-12-28.
3. The docs page, with the Room, and the link to it from the app.
   What it says about "Hide from project" and the architecture's text is written after spec 091's work is in `main`, as it then works, and the page is published only after that.

## Decided

1. **The Room comes to both pages before the first release** (owner, 2026-12-28), so nothing has to decide whether the landing page may go first.
2. **The mock's walk by scrolling is dropped** (owner, 2026-12-28). The Room turns with its own buttons and the keyboard, and on the landing page by itself, round after round (FR-007).
3. **The docs are one page**, not the nine the mock names (owner, 2026-12-28). Five of them belong to productline and are short; the other four are in the tools' own docs.
4. **The example is billing.** It fits on three small drawings, it is the mock's example, and it has a real gap to show in red. frontline's page already has the tool library.
5. **The pages open light for everybody**, as the app does, and not by the computer's own setting.
6. **Architecture becomes fully dark in dark mode**, in the app and on these pages (owner, 2026-12-27), which changes spec 078 D14.
   The app has it since pull request 418, and these pages take its values.
