# Feature Specification: eventline's own app, built from productline's code

**Branch**: `docs/eventline-own-app` | **Created**: 2026-12-29 | **Status**: Approved on 2026-12-30, with the answers to the [questions](#questions)

**Input**: [Issue 413](https://github.com/bytesbybrandon/productline/issues/413), with the owner's decision of 2026-12-29: eventline keeps an app of its own, rebuilt from productline's code, with the model side only.
This takes the place of [spec 095](https://github.com/bytesbybrandon/productline/pull/423), which planned to retire the app.
[Issue 372](https://github.com/bytesbybrandon/productline/issues/372), a list of contexts in eventline's app, is answered by it too.

[Practice](practice.md) has a page of its own.
The [plan](plan.md) has the build, the tests, what is deleted and the order of pull requests.

"Today's app" is the page at `/productline/eventline/app/`, written by hand in `products/eventline/site/app/`.
"The new app" is a build of `products/productline/app/` that takes that same address.

## In short

- The address stays, so no link and no bookmark has to be forwarded.
- Both apps are on one origin and already read the same saved records, so nothing is copied or converted.
- The new app shows productline's Model side and nothing of Architecture or Screens.
- **Practice exists only in today's app, so it is built in the new app before the switch.**
- **Two saved things would seem lost without extra work**: the model a person had open last, and a practice attempt under way.
  FR-011 and FR-020 are about them.

## What the app shows

- **FR-001**: The app MUST show productline's Model side: the text with completion, Format and undo, the drawing with its four diagrams and tools, the list of contexts with the overview and "Everything", search, the findings with the choice of checks, and what a box records or refuses.
- **FR-002**: These MUST be productline's own components, not copies, so that a change to one of them reaches both apps.
- **FR-003**: Nothing in the app may show or add Architecture or Screens.
  The switch between the sides, the panel "What each side says", "Bring in from archline", and opening `.arch` and design tokens files are left out.
  The title above the drawing, "Model" with "What does it do?", is not shown either, because the app has one side.
  It stays as a heading for screen readers.
- **FR-004**: The address MUST hold what it holds in productline: the model, the diagram, links between diagrams, the context and the checks.
  A link that names a box opens with it, and the address of a saved model then leaves it out, because the box follows the caret.
  It never holds a side.
- **FR-005**: The browser tab says "*name* - eventline", the logo leads to eventline's landing page, and Docs leads to eventline's docs.

### A model that also has Architecture or Screens

Both apps list the same records, so a project made in productline is in eventline's list too, as it is today.

- **FR-006**: Editing its text here MUST keep its other parts as they are, and add to Architecture's timeline as productline does.
  The app uses productline's own store and hook for this.
- **FR-007**: Copy link and Download model MUST hold the model only.
  A person must not send a part that they cannot see here.
- **FR-008**: The question before Delete MUST name the parts that go with it, such as "Its Architecture is deleted too".
- **FR-009**: Export all MUST hold every part of every record, because it is the backup.
  Opening a project file keeps all its parts too.

## Saved models and shared links

### Addresses

All of them are after `/productline/eventline/app/`.
"Same" means as in today's app.

| Address | Today's app | The new app |
|---|---|---|
| nothing | An empty model with "Continue with *name*"; an attempt under way comes back by itself | The model opened last (FR-011); an attempt that was running comes back by itself (FR-020) |
| nothing, on the first visit | A small example | Same |
| `index.html`, with or without a hash | The same page | The same page (FR-015) |
| Any link while an attempt is running or paused | The attempt opens, with "Links cannot be opened during a practice attempt." | The link opens, with a line that leads to the attempt, which is paused |
| `#m=<id>` of a saved model | Opens it | Same; the address then becomes `#project=<id>` |
| `#m=<id>` of a finished attempt | Its model, read-only | Its review |
| `#m=<id>` of an attempt that is running or paused | Goes on with it | Same |
| `#m=<id>` that is not in this browser | An empty model and a message | Same. An id that was cut off is said to be a damaged link, over the last model |
| `#play=<text>` | An unsaved model with that text | Same, with "came from a link and is not saved" and Save |
| `#play=<text>` that is saved here | Opens the saved model | Same, if its name is the one in the text. A model that was given another name stays saved, and the link opens beside it as unsaved |
| `#play=` that is damaged | An empty model and a message | The last model and a message |
| `&d=`, `&n=`, `&links=1`, `&p=` | Diagram, box, links between diagrams, checks | Same, after `#m=` too; `&c=` for a context is new. A set of checks that no longer exists opens as the start set. The address of a saved model then keeps all of them but the box |
| `#play=` with more than 1 MiB | Opens | **Refused, with a message** (FR-012) |
| `#draft` with `&c=`, `&p=`, `&d=` or `&links=1` | Not known: as with nothing | In a browser where no model was open before, the first example, looked at in that way. Else the last model, as with nothing. It holds no text, so a copied `#draft` address carries no work |
| `#project=<id>`, made by either app | Not known: as with nothing | Opens the model; its other parts are kept |
| `#share=`, which productline makes for a project with more sides or a name of its own, and the new app for the latter | Not known: as with nothing | The same, unsaved until the person saves it |

Most of the right column is what productline's app does today, read from its code; spec 095 tried many of these rows in Chromium.
To be built are: the last model, attempts, the message for a large link, and `index.html`.

- **FR-010**: Every row MUST have a browser test, with records written by today's `store.js`.
- **FR-011**: While productline's own note of the last project is missing, the app MUST open the one that today's app noted (`lastOpenedId` in `eventline.app.v1.meta`).
  Without this, a person who only ever used today's app would see an example after the switch, and take their models for lost.
- **FR-012**: The message for a link of more than 1 MiB MUST lead to eventline's landing page with the same `#play=`, whose editor opens it without a limit.
  Raising the limit instead would change productline too, and its limit guards every way in.
- **FR-015**: `app/index.html` MUST open the app.
  In productline's build of today that address shows "This page isn't on the map", tried on 2026-12-29, because its router knows only `/`.
- **The oldest address**, `/eventline/app/...`, is forwarded to the present one by the owner's site, with its hash ([spec 063](../063-productline-paths/spec.md)).
  Nothing changes there.
- **The landing page's "Open in the app"** and the examples in the docs make `#play=` links.
  They work as they are.

### What is in the browser

| Saved by today's app | In the new app |
|---|---|
| Models (`eventline.app.v1.model.<id>`, `eventline.app.v1.index`) | The same records under the same keys |
| Practice attempts, in those records | The same fields, not converted |
| The last opened model (`eventline.app.v1.meta`) | Read once (FR-011) |
| The date of the last export, in the same place | Not read; the menu says "Not exported yet" until the next one |
| The width of the text (`eventline.app.split`) | Kept: the new app writes the same key, in the same unit and range |
| Light board (`eventline.app.theme`) | Read as "Light drawing" until the person chooses that or switches the mode |
| "Show loose ends" (`eventline.showUnused`) | Read until the person chooses it here; the landing page still uses it |
| The layout (`eventline.app.layout`) | Not read: there are no layouts |

Everything in the last five rows is a choice or a date, and no work.
The new app and productline share the list of records and the note of the last one opened.

- **FR-013**: Nothing under today's keys may be deleted by the switch.
  If the switch is taken back, today's app finds every model, those written by the new app included.

## What today's app can do that productline's Model side cannot

Read from the code of both and from the comparisons in specs [074](../074-productline-model-aspect/parity.md) and [078](../078-productline-model-diagrams/parity.md).

| Today's app | Decided |
|---|---|
| **Practice**: four prompts, a timer with pause, a review beside a reference model, ticks, notes, a history | Build it first: [Practice](#practice) |
| Goes on with an attempt under way at the start, or from its `#m=` link | Comes with practice (FR-020) |
| Shows a finished attempt's notes, ticks and time; renames and deletes attempts | Comes with practice (FR-021) |
| Opens the model that *it* had open last | FR-011 |
| Opens a link of any size | FR-012 |
| Uses the engine of this repository at once | The new app uses the published engine that productline uses, so a new rule reaches it with a release. The [plan](plan.md#which-engine) has the reason |
| "Editor" layout: the text alone, without the drawing | Leave out: the edge gives the text up to 70% of the window. "Board" is Hide text |
| Alt+1, Alt+2, Alt+3 for the layouts | Leave out, as productline decided (spec 078 D6) |
| Light board: a light drawing in a dark app | "Light drawing" under Options, beside a light and a dark mode for the whole page |
| On a phone, the text first | productline's way: the drawing first, then the text |
| A text with an error clears the drawing | productline's way: the last good drawing stays, and says that it is behind |
| An empty model at the start, with "Continue with *name*" | productline's way: the last model opens |

Three rows of those comparisons still say "later" and were never walked: P16 and P44 of spec 074, and P31 of spec 078.
Their subjects are built by now, but nobody compared them.

- **FR-014**: Before the switch, both apps MUST be walked side by side through every row of the two comparisons, and what differs beyond this table is reported.

## Practice

The owner chose on 2026-12-30: practice is built in eventline's new app, before the switch.
The prompts are about writing a model and about nothing else, so eventline's app is their place, and attempts go on where they are.
[Practice](practice.md) has its design, which was drafted for productline as spec 096 ([#439](https://github.com/bytesbybrandon/productline/pull/439)).

The other ways were the switch first with today's page kept for practice only, practice in productline only, and no practice.
The first keeps two apps, the second sends people who want only event models through productline, and the third takes away what nobody asked to remove.

- **FR-020**: An attempt that was running or paused in today's app MUST go on in the new one, with its text, its time used and its notes.
  With no address, one that was running opens before the last model does.
- **FR-021**: A finished attempt MUST open with its reference, ticks, notes and time, and can be renamed, copied and deleted.
- **FR-022**: Export all MUST also hold a finished attempt's notes, ticks and time as text, here and in productline.
  Today neither app's export has them.
- **FR-023**: The rules of the timer (`practice.js`) and the prompts (`prompts.json`) are used as they are, and the code for practice loads only when it is opened.

## Look

eventline's own colours are those of its landing page and of today's app: navy `#0a0e1a`, near-white `#f3f5fa` and yellow `#ffd400`.
productline's dark mode is a neighbour of this, with navy `#0d1430`, so the two need something that tells them apart at a glance.
That is a thin yellow line under the header, which the owner chose from the pictures.
Yellow for what is chosen would have given it a second meaning, because it marks events.

- **FR-030**: The app MUST carry eventline's name in the header, `event` and `line` in two tones as the other apps do, with eventline's own icon, the line with the yellow dot from `favicon.svg`, in the header and in the browser tab.
- **FR-035**: A yellow line of 3 pixels MUST stand under the header, in both modes.
  Apart from it and the icon's dot, yellow marks events only, and the ticks of a practice review.
- **FR-031**: Its colours are one file of values over productline's parts.
  No part gets a second style of its own.
- **FR-032**: A light and a dark mode, both meeting WCAG 2.2 AA.
  Yellow is never used for text on white.
- **FR-034**: What productline's own update ([#520](https://github.com/bytesbybrandon/productline/pull/520)) changes MUST hold here too: on a phone the zoom buttons stand in a row under the drawing, the line there says "Press a box to find its lines.", and in the dark mode menus and lists are dark.
  Here they have eventline's dark colour.
  The pictures of 2026-12-29 were made before it and show the old way.
- **FR-033**: A shared link to the app MUST show eventline's name, description and picture.

### Pictures

The owner saw pictures of the page beside productline's, three ways to use the yellow, the menu, the contexts and practice, at 1280 and at 390 pixels, in light and in dark.
They came from a build that is thrown away.
The running build is shown again before the switch.

## Not in this spec

- A list of contexts in the landing page's small editor, which issue 372 asks for "if it fits".
  It does not: that page has none of productline's code, and "Open in the app" leads to the list.
- Alt+1 to Alt+3, layouts, a line that offers to open productline, and any new checks.
- Changes to eventline's landing page, docs or command line, other than words about the app.

## Questions

All are decided as recommended: 2, 4, 6 and 7 on 2026-12-29, and 1, 3 and 5 by the owner on 2026-12-30.

1. **Where does practice go?** Decided: in eventline's new app, before the switch.
2. **"Models" or "Projects"?** Decided: "Models", as today's app says, because a model is all that people have here.
   productline keeps "Projects".
   The cost is one list of words for each app.
3. **How does the app look, and how much yellow?** Decided: eventline's navy, near-white and yellow, with the yellow as a thin line under the header.
4. **Light or dark at the first visit?** Decided: dark.
   Today's app and eventline's landing page are dark, and it tells the app from productline, which opens light.
   The mode that a person chooses is kept.
5. **Are the smaller losses all right?** Decided: yes.
   No layout with the text alone, no Alt+1 to Alt+3, the drawing above the text on a phone, and the last model at the start instead of an empty one.
   productline made the same choices.
6. **Is a heavier first load all right?** Decided: yes, with a measurement on a phone profile before the switch.
   The app loads about 224 kB of compressed script before the first drawing, and today's about 124 kB for everything.
   The [plan](plan.md#weight) has what would make it 45 kB less.
7. **May new checks and drawings reach the app only with a release of eventline?** Decided: yes, as in productline.
   Today's app has them as soon as they are merged.

## Success criteria

- **SC-001**: Every row of the address table does in a browser what it says, with records made by today's app.
- **SC-002**: A record with Architecture and Screens has the same two parts after its text was edited in the new app.
- **SC-003**: An attempt paused in today's app can be finished in the new one.
- **SC-004**: The build holds none of the code of Architecture's page, of the Screens side or of frontline's engine, and is under its [ceilings](plan.md#weight).
- **SC-005**: Taking back the one pull request of the switch brings today's app back with every model in it.
