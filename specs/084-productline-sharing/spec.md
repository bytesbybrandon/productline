# Feature Specification: productline's sharing: links, files and Export all

**Feature Directory**: `specs/084-productline-sharing`

**Created**: 2026-12-27

**Status**: Approved on 2026-12-27, with the recommendations under [Decisions that were open](#decisions-that-were-open), apart from number 6

**Input**: Slice 3 of the Model aspect, as listed in the Slices table of [spec 074](../074-productline-model-aspect/spec.md): share links, files and "Export all".

**Process**: the lean run of spec 078: clarify, checklist, analyze and converge are skipped.

## Summary

Work in productline lives in one browser, and nothing on the page can take it out.
This spec adds three ways: a link that holds the project, files to download and open again, and "Export all" as a backup of every project.

[Spec 069](../069-productline/spec.md) already decided what links and files hold (its FR-027 to FR-037), and the project store has the code for them, with tests and without a page that calls it.
This spec puts that code on the page, and settles what spec 069 left open: where the controls are, what a person sees when a link opens, and what "Export all" contains.
Where neither says anything, the page behaves as eventline's current app does.

## What is there today

Read from the code at `a9497e9` and tried on 2026-12-27.

| Need | Exists in | State |
|---|---|---|
| Write and read `#play=`, `#share=`, and archline's `#m=` links | `products/productline/src/project/links.js`: `shareLink`, `readLink` | Tested, called by no page |
| Find the saved project that a link holds | `store.js`: `findSame` | Tested, called by no page |
| The project file, `.dsl` with `.arch`, and reading both | `files.js`: `projectFile`, `cliFiles`, `readFiles` | Tested, called by no page |
| Refuse a file that is empty, not text or over 1 MB | `products/eventline/site/app/session.js`: `acceptImport` | Used by eventline and frontline |
| A zip, and safe names that do not collide | `products/eventline/site/app/zip.js`: `zip`, `exportFiles` | Used by eventline |
| Drop files anywhere on the page | `products/productline/app/src/components/frontline/DropFile.tsx` | Used by frontline; its sentence is frontline's |
| Download a text | `download` in frontline's `use-models.ts`, and two more copies in the app | Three copies |
| Copy a link, or show it when the clipboard is blocked | `Workspace.tsx` and `ShareDialog.tsx` | Used by archline |

Four things in the store do not fit yet:

- `readFiles` refuses two project files opened together, so an "Export all" could not be opened again in one go.
- `projectFile` and `cliFiles` keep only `A` to `Z`, digits, `_`, `.` and `-` in a file's name: "Über Straße" becomes `ber-Stra-e`, and a Japanese name becomes `project`. `exportFiles` in `zip.js` keeps such names.
- `shareLink` writes a link of any length, while `readLink` refuses one over 1,048,576 characters.
- `readFiles` keeps the invisible mark that some Windows editors put at the start of a file; `acceptImport` removes it.

How long links get, for the address `https://bytesbybrandon.github.io/productline/app/`:

| Model | Text | Model only | With Architecture and 12 moved boxes |
|---|---|---|---|
| `billing.dsl` | 1.6 kB | 2,166 characters | 3,003 |
| `twitter-pure.dsl` | 2.4 kB | 3,191 | 4,051 |
| `model-30k.dsl` | 30 kB | 40,553 | 42,536 |
| `model-large.dsl` | 72 kB | 96,659 | 100,208 |

## Decisions

Settled by spec 069 and not opened again here: S1 to S7.

| # | Decision | From |
|---|---|---|
| S1 | A project with only the Model, whose name is the one its text gives, is shared as `#play=<text>`, which eventline's app opens too | FR-027, SC-007, and question 6 |
| S2 | Any other project, a renamed one included, is shared as `#share=<payload>`: its name, the model, and Architecture's text and box positions while it is on | FR-028 |
| S3 | A link never holds the timeline or a hidden aspect | D8, FR-028 |
| S4 | Opening a link saves nothing until the person changes something, and replaces nothing | FR-030, User Story 5 |
| S5 | A link over 6,000 characters can be copied, with a warning that points to the file | FR-031 |
| S6 | A project file holds everything, hidden aspects and the timeline included, and opening one always makes a new project | FR-033 |
| S7 | A link, a `.dsl` or a `.arch` file over 1 MB is refused, and a `.json` file over 16 MB, so that every project the app can save opens again from its project file | FR-037, as changed on 2026-12-27 |

Proposed here:

| # | Decision | Why |
|---|---|---|
| D1 | The controls are in the projects menu, on both sides | It is the one menu both sides have, and Architecture's bar has no room at 1280 px. See question 1 |
| D2 | There is no way to overwrite a saved project from a link or a file, so there is nothing to ask | A copy beside the old one can be compared and deleted; an overwritten project cannot come back |
| D3 | A link that was opened stays in the address until its project is saved | Today an unsaved project clears the address, so a reload would lose what the link held |
| D4 | productline's page uses the store's link and file code, eventline's `zip.js` and `acceptImport`, and frontline's `DropFile`; it gets no code of its own for any of them | One way to write and read each format |

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Send a project as a link (Priority: P1, PR A)

Someone sends a project to a colleague, who opens it without an account or a file.

**Independent Test**: copy the link of a project with Architecture, open it in a second browser profile, and compare both sides.

1. **Given** a project with only the Model, **When** "Copy link" is pressed, **Then** the clipboard holds a link that opens the same model under the same name, and a message says that anyone with the link can read the project.
   While the project has the name its text gives, the link is a `#play=` one, which eventline's app opens too; a renamed project gets a `#share=` one, which only productline opens.
2. **Given** a project with Architecture, **When** its link is opened elsewhere, **Then** the name, the model, the `.arch` text and the moved boxes are the same.
3. **Given** a project whose Architecture is hidden, **When** its link is copied, **Then** the link holds only the Model, and the message says that Architecture is left out.
4. **Given** a link over 6,000 characters, **When** it is copied, **Then** the message gives its length, says that some apps cut long links, and offers the project file.
5. **Given** a project too big for productline to open as a link, **When** "Copy link" is pressed, **Then** nothing is copied, and a dialog says so and offers the project file.
6. **Given** an empty model, **Then** "Copy link" is off and says why.
7. **Given** a browser that blocks the clipboard, **When** "Copy link" is pressed, **Then** a dialog shows the link to copy by hand.
8. **Given** text typed a moment ago, **When** the link is copied, **Then** the link holds that text.

### User Story 2 - Open a link without risk to my own work (Priority: P1, PR A)

**Independent Test**: save a project, open a link that holds an edited version of it, and check every stored record before and after.

1. **Given** saved projects, **When** a link is opened, **Then** its project is on screen as a draft, a line says that it came from a link and is not saved, and no stored project has changed.
2. **Given** that draft, **When** the person changes something, or presses "Save", **Then** it is saved as a new project, and the address becomes its `#project=` address.
3. **Given** that draft unchanged, **When** the page is reloaded, **Then** the draft is there again.
4. **Given** a saved project whose name and shared parts equal the link's, **When** the link is opened, **Then** that saved project opens, and nothing is added.
5. **Given** a saved project of the same name with other content, **When** the link is opened, **Then** both stay: the line says that a project of that name is already here, and that saving keeps both.
6. **Given** another project open with text not yet saved, **When** a link is opened in that tab, **Then** that text is saved first; if it can't be, the tab stays on it and says why.
7. **Given** a damaged link, or one over 1 MB, **When** it is opened, **Then** a message says so, nothing is lost, and the last project opens as on any visit.
8. **Given** a link from archline's app, or an old one from eventline, **When** it is opened, **Then** it opens as a project, with the timeline an archline link carries.
9. **Given** a link whose model or `.arch` text has an error, **When** it is opened, **Then** the text is there with its error, as for a saved project.

### User Story 3 - Take a project out as a file, and bring it back (Priority: P1, PR B)

**Independent Test**: download each kind of file, open it again, and run `eventline-axi` and `archline-axi` on the text files.

1. **Given** any project, **When** "Download project file" is pressed, **Then** `billing.productline.json` is downloaded, and opening it gives a new project that is the same in every part, hidden aspects and timeline included.
2. **Given** a project with only the Model, **When** "Download text files" is pressed, **Then** `billing.dsl` is downloaded.
3. **Given** a project with Architecture on, **When** "Download text files" is pressed, **Then** one zip is downloaded with `billing.dsl` and `billing.arch` side by side: `eventline-axi` reads the first, and `archline-axi check` reads both.
4. **Given** a `.dsl` and a `.arch` of the same name, **When** they are opened together, by "Open files" or a drop, **Then** they become one project.
5. **Given** several files, **When** they are opened, **Then** each project is added, and the last one is on screen.
6. **Given** a file that cannot be opened, **When** it is among others, **Then** the message names it with the reason, and the others open.
7. **Given** archline's exported JSON, **When** it is opened, **Then** it becomes a project with Architecture on.
8. **Given** a browser whose storage is full or blocked, **When** a file is downloaded, **Then** it holds what is on screen, not what was last saved.

### User Story 4 - Back up everything (Priority: P2, PR B)

**Independent Test**: export all, clear the browser's storage, open the exported project files, and compare each project.

1. **Given** saved projects, **When** "Export all" is pressed, **Then** one zip is downloaded that holds each of them, and the menu shows the date of the last export.
2. **Given** that zip unpacked, **When** its project files are picked together in "Open files", **Then** every project is back.
3. **Given** two projects with the same name, or names that differ only in case, **Then** each has its own file in the zip.
4. **Given** the project on screen with text not yet saved, **Then** the zip holds that text.
5. **Given** a project saved by a newer productline, or a damaged one, **Then** its model is in the zip, its project file holds the stored data as it is, and the message names it.
6. **Given** no saved project, **Then** "Export all" is off and says why.

## Requirements *(mandatory)*

### Links

- **FR-001**: "Copy link" MUST copy the page's address with the hash that `shareLink` gives, after ending the burst of typing.
- **FR-002**: The message after a copy MUST say that anyone with the link can read the project, and MUST name an aspect that is hidden and so left out.
- **FR-003**: Over `LONG_LINK`, counted as in the store, the message MUST give the length and offer the project file; the link is still copied.
- **FR-004**: A link that `readLink` would refuse for its size MUST NOT be copied; `shareLink` gives the reason, so the limit is in one place.
- **FR-005**: A link MUST carry the view after the project, in eventline's own form (`&d=`, `&n=`, `&links=1`, `&p=`), and `&side=` when Architecture is on screen; a value this version does not know MUST be ignored, and nothing in a link MAY change the reader's own mode or display choices.
  A box or the links it asks for MUST be drawn, also where the model would open on its overview.
- **FR-006**: The page MUST read a link when it loads and when one is followed in an open tab, before it looks for the last project.
- **FR-007**: A project from a link MUST be a draft: no stored record, index or `last` changes until its first change or "Save".
- **FR-008**: The link MUST stay in the address while the draft is unsaved; the first save MUST replace it with `#project=<id>`.
- **FR-009**: When `findSame` finds a saved project, that project MUST open instead of a draft.
- **FR-010**: A link MUST NOT have any way to replace or change a saved project.
- **FR-011**: A refused link MUST be explained in words, taken out of the address, and followed by what a visit without a link opens.
- **FR-012**: A link's name, model and `.arch` text are untrusted: they MUST only be shown as text or through the engines that draw a project typed here.

### Files

- **FR-020**: "Download project file" MUST download what `projectFile` gives, and "Download text files" what `cliFiles` gives: one file as it is, two in one zip.
- **FR-021**: A download MUST hold what is on screen, also when it could not be saved.
- **FR-022**: "Open files" and a drop anywhere on the page MUST take `.dsl`, `.arch` and `.json` files, through `acceptImport`'s checks and then `readFiles`.
- **FR-023**: `readFiles` MUST take any mix of project files, archline's exported files, and `.dsl` files with their `.arch` files, and give a result for each project, so one bad file does not stop the others.
- **FR-024**: An opened file MUST always become a new, saved project; none is ever replaced.
- **FR-025**: When storage is full, the page MUST say which files were not kept.
- **FR-026**: Every downloaded name MUST follow the rule of `zip.js`: letters of any language stay, and only what a file system refuses is changed.

### Export all

- **FR-030**: "Export all" MUST download `productline-projects.zip`, made by `zip.js`.
- **FR-031**: For each saved project the zip MUST hold its project file in `projects/`, and its text files in `text/`: the `.dsl`, and the `.arch` when Architecture is on.
- **FR-032**: Names in the zip MUST NOT collide, compared without case, and one project MUST have the same base name in both folders.
- **FR-033**: A practice attempt MUST be in the zip as its model, with a text file beside its `.dsl` that holds the prompt's title, the date, the time used, the ticked requirements in words and the notes; its project file holds the model only.
  Changed on 2026-12-28 by [spec 095](../095-eventline-app-retirement/spec.md), for eventline's export too, and not built yet: until then the zip has the model only.
- **FR-034**: The menu MUST show the date of the last export, kept in `productline.v1.meta`, or that there was none.
- **FR-035**: A failed export MUST say so, and MUST NOT change that date.

### Everywhere

- **FR-040**: The controls MUST be the same on both sides, work by keyboard, fit from 320 to 1440 px, and pass axe in the dark and the light mode.
- **FR-041**: Nothing under `products/eventline/`, `products/archline/` or `products/frontline/` MAY change; archline's build MUST stay the same, and frontline's app MUST behave as before where it shares a part, such as `DropFile` with its sentence passed in.
- **FR-042**: productline MUST NOT write any key that archline's app reads.
- **FR-043**: `/` MUST stay under its 285 kB.
  It is 272.49 kB today, and 273.86 kB with the store's link and file code in it; `zip.js` adds about 1.6 kB, and the controls and messages come on top.
  The code for files and zips MUST load only when a file is asked for or dropped.

## What the mock shows, and what is left out

The mock is `specs/069-productline/mocks` at `243b26f`.
Its app has no sharing, by its own README: "Nothing is saved, and there is no project list, sharing or undo."
What it says about links and files is in three places: its home page, its docs page, and the way its app opens a link.

| Mock | Where | Here |
|---|---|---|
| "Download the files and they still work without us": `billing.dsl` and `billing.arch` side by side | home, docs | Kept: "Download text files" |
| A hidden part is left out of share links | docs | Kept: S3 |
| The app opens a `#play=` link | `app/app.js` | Kept |
| "Not saved" beside a project from a link | `app/index.html` | Kept as the header's "Draft", which is there today, and the line of User Story 2 |
| "Back to billing" on a project from a link | `app/app.js` | Left out: the projects menu goes back to any project |
| `billing.front`, the Screens file | home, docs | Left out: productline has no Screens side yet, and the mock calls the name not final |
| "Start again" | `app/index.html` | Left out: it resets the mock's example |
| "Large model" | `app/index.html` | Left out: it opens an example, and is not about sharing |
| `billing.dsl` and `billing.arch` as two buttons over the text | `app/index.html` | Left out: spec 078 has it in "The sides together" |
| A sentence on the home page that becomes a model and opens through a `#play=` link | home | Left out: it belongs to the home page; the link it makes will open |
| Docs pages "Share a project", "Project files", "Bring in saved work" and "Command line" | docs, named in its menu only | Left out: they belong to productline's docs |

"Export all" is not in the mock; it comes from eventline's app.

## Success Criteria *(mandatory)*

- **SC-001**: A project sent as a link opens in another browser with the same name, model, `.arch` text and positions, a renamed project with only the Model included.
- **SC-002**: Opening any link, good or bad, leaves every stored record byte for byte as it was, until the person saves.
- **SC-003**: A project file opened again is the same project in every part.
- **SC-004**: "Export all", an empty browser, and "Open files" bring every project back, except a practice attempt's notes, ticks and time, which come out as text to read (FR-033).
- **SC-005**: `eventline-axi validate` reads the downloaded `.dsl`, and `archline-axi check` reads it with the `.arch` beside it, also when the name has letters such as "Ü".
- **SC-006**: Every scenario above has a test, and `npm test`, lint, typecheck, build and the productline browser suite pass.

## Pull requests

| PR | Holds |
|---|---|
| A: links | User Stories 1 and 2, FR-001 to FR-012 |
| B: files | User Stories 3 and 4, FR-020 to FR-035 |

A's warnings offer the project file, so its download comes with A.

## Out of scope

- Everything marked "left out" above.
- Practice mode, and any change to eventline's, archline's or frontline's own sharing, except the text file of FR-033 in eventline's export.
- A server, accounts, short links, or editing one project together.
- Sharing a picture: the drawing's "Download SVG" is there already.

## Decisions that were open

The team lead settled them on 2026-12-27: as recommended, apart from number 6.

1. **Where are the controls?**
   In the projects menu, or as a "Share" button in the bar?
   Recommended: the projects menu, with "Copy link", "Download" (project file, text files), "Open files" and "Export all"; no new button in the bar.
   Architecture's bar is full at 1280 px, and a second place for the same thing helps nobody.
2. **What happens when a project is too big for a link?**
   archline refuses at 6,000 characters; eventline and spec 069 warn and still copy.
   Recommended: warn above 6,000 characters and still copy; refuse only above the 1 MB that productline can open, and offer the project file in both cases.
   Compressing would make the Architecture link of `billing.dsl` less than half as long, about 1,270 characters, and that of our 30 kB test model about 3,900, though its text repeats itself more than a real one.
   It needs a new link form that eventline does not open, so it can wait until someone asks.
3. **How is a project from a link kept when nothing was changed?**
   Spec 069 saves it on the first change only.
   Recommended: add one "Save" button to the line that says it came from a link.
4. **Does a link carry the view, and does the address follow it?**
   Spec 074 asks for the view after the link; spec 078 also left "the address holds the diagram, box, links and profile" to this slice.
   Recommended: the link carries it, so a colleague sees the same box.
   The address of a saved project does not follow it, and so Back does not walk between diagrams; that is about navigation and can be its own small change.
5. **What does "Export all" contain?**
   eventline's holds only `.dsl` files, which would lose Architecture's positions, timeline and hidden aspects.
   Recommended: for each project the project file, which brings everything back, and beside it the plain text files, which work without us.
   To bring a backup back, one unpacks it and picks the files in `projects/`; productline does not open the zip itself.
6. **Is it right that a Model-only link loses a name the person gave the project?**
   `#play=` holds only the text, so the project opens under the model's `system` name.
   Recommended was yes, because the link then opens in eventline too.
   Decided: no.
   `#play=` is used only when the project's name is the one such a link gives anyway.
   People open these links in productline, a name that goes without a word is a surprise, and FR-009 would miss the sender's own saved project and add a second one.
   The price is that eventline's app cannot open a renamed project's link; that app will be retired.
7. **Do "Bring in archline's design" and "Reset" belong here?**
   Spec 074 put both in this slice.
   Recommended: no.
   Bringing in archline's design (spec 069 FR-038 to FR-040) is ready in the store and gets its own small pull request after these two; "Reset" does not come back, as "Hide Architecture" and undo do its job.
