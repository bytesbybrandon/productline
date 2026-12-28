# Feature Specification: retiring eventline's app

**Branch**: `docs/eventline-app-retirement` | **Created**: 2026-12-28 | **Status**: Plan, waits for the [questions](#open-questions); no code is written

**Input**: [Issue 413](https://github.com/bytesbybrandon/productline/issues/413), step 5 of the [brief of spec 069](../069-productline/brief.md): the old app's addresses lead to productline, and the old app goes away.
Nothing a person saved may be lost.

"The old app" is the page at `/productline/eventline/app/`, built from `products/eventline/site/app/`.
eventline's landing page with its "Write one" editor, its docs and its command line stay.

## In short

- Both apps are on one origin and use the same saved records, so there is nothing to copy or convert.
- One small page at the old address can forward every link to productline, with its query and hash as they are.
- **Practice is what blocks the switch.**
  productline does not open an attempt that is running or paused, and nothing outside the old app shows a finished attempt's notes, ticks and time.
  They would stay in the browser's storage, but nobody could reach them.

## Where each address leads

The old page becomes a forward page: `location.replace` to `/productline/app/` with the same query and hash, and a plain link for when scripts are off.
A server redirect is not possible: GitHub Pages has none to set, and the part after `#` never reaches a server.
Because it replaces the address, the back button goes to the page before and not into a loop.

Tried on 2026-12-28 in Chromium, with such a page in front of productline's build of that day, on saved models, one finished and one paused attempt.
Read from the code and not tried: `&n=`, `index.html`, a running attempt, the first visit, and the points under the table.

| Old address, after `/productline/eventline/app/` | In the old app today | In productline after forwarding |
|---|---|---|
| nothing | An empty model; on the first visit a small example; an attempt that is running or paused comes back by itself | The last project opened in productline, else an empty one; on the first visit a small example too. An attempt does not come back |
| `?...` | Ignored | Kept in the address and ignored |
| `#play=<text>` | An unsaved model with that text | The same, with "This project came from a link and is not saved" and Save |
| `#play=<text>` of a model that is saved here | Opens the saved model | Opens the saved project |
| `#play=` that is damaged | An empty model and a message | The same |
| `&d=`, `&n=`, `&links=1`, `&p=` after `#play=` or `#m=` | Diagram, box, links between diagrams, rules to check | Read by the same names ([spec 084](../084-productline-sharing/spec.md) FR-005) |
| `#m=<id>` of a saved model | Opens it | Opens it, and the address becomes `#project=<id>` |
| `#m=<id>` of a finished attempt | Opens its model read-only | The same |
| `#m=<id>` of a running or paused attempt | Goes on with it | **Not opened**: a message and a new project |
| `#m=<id>` that is not saved here | An empty model and a message | The same |
| `#play` with no text, or any other hash | As with nothing | As with nothing |
| `index.html` | The same page | The same forward page |

- **The oldest address**, `/eventline/app/...`, is forwarded to `/productline/eventline/app/...` by the owner's site, with query and hash (spec 063).
  It then goes through two forwards; both keep the hash in their code.
- **`/productline/eventline/#play=...`** is the landing page's own editor and does not change.
- **A link of more than 1 MiB** opens in the old app and is refused by productline (`MAX_INPUT`).
  The old app warns from 6,000 characters on.

## What is saved, and what happens to it

| Saved by the old app | In productline today | After the switch |
|---|---|---|
| Models: name, text, dates (`eventline.app.v1.model.<id>`, `eventline.app.v1.index`) | Listed, opened, edited, renamed, duplicated, deleted and exported from the same records | Nothing changes |
| A running or paused attempt | Listed with a link to the old app. Duplicate gives its model as a project | **Locked in**: that link would forward back to productline, which refuses it. It cannot be finished, given up or deleted |
| A finished attempt's model | Read-only, Duplicate, and in "Export all" | Can be read, but not renamed or deleted: only the old app's menu can |
| A finished attempt's notes, ticked requirements, time used and date | Not shown, and left out of "Export all" (spec 084 FR-033) | **Out of reach** |
| The last opened model and the last export's date (`eventline.app.v1.meta`) | Not read; productline keeps its own | Not used. No work is in it |
| Light board, width of the text, layout (`eventline.app.theme`, `eventline.app.split`, `eventline.app.layout`) | Not read; productline keeps its own | Set once more by the person |
| "Show loose ends" (`eventline.showUnused`) | Not read | Still used by the landing page |

The switch deletes none of these keys, and neither does a later clean-up.

### How a person gets it out

- **Models**: "Export all" in either app, and "Download text files" in productline. This works today.
- **Practice notes, ticks and time**: only by copying them by hand from the old app's review screen. No export has them, in either app, so this has to be built first.

### What the old app does that productline does not

Practice is the only work that would go.
On purpose different are the Alt+1 to Alt+3 layouts and the drawing that empties on an error; the reasons are in the parity lists of specs [074](../074-productline-model-aspect/parity.md) and [078](../078-productline-model-diagrams/parity.md).
Three rows there still say "later" (P16 and P44 of 074, P31 of 078).
The code for them is in productline by now, so they need the walk in both apps and a new status, not new work.

## What points at the old app

| Where | What | Then |
|---|---|---|
| npm `eventline-axi` 1.31.0, README | The link in "You can also write a model in the browser", and the license line at the end | The next release has the new text. A version that is published cannot be changed, so its link needs the forward page for good |
| npm `archline-axi` 0.1.1 and `frontline-axi` 0.4.2 | Nothing | |
| What the command lines print | Nothing: rules link to the docs | |
| `products/eventline/README.md` lines 64 and 85, root `README.md` line 22 | The app, "has a practice mode", the license | New text |
| `products/eventline/docs/ARCHITECTURE.md` lines 132 to 161 | How the app is built and what opens it | New text |
| eventline's landing page | Three links to `app/`, and "Open in the app", whose address `site/playground.js` line 935 writes | To productline, with the same `#play=` |
| `products/eventline/site/sitemap.xml` | The app's address | Removed |
| The docs site | "App" in `Header.astro`, "Open the app" in `Hub.astro`, and "Open in the app" on each example (`src/code/eventline-source.mjs`) | To productline |
| productline's projects menu | The link of a running attempt (`src/lib/eventline-app.ts`), and "which eventline's app owns" on a finished one | Goes when practice has moved |
| Tests | `playground.test.js`, `site.test.js`, `app-*.test.js`, `dev-server.test.js` in eventline, and productline's `projects-menu.spec.ts` | Follow each step |

Links in other people's pages cannot be listed. They are the other reason to keep the forward page.

## What must be true before the switch

1. productline is released, as the issue says.
2. Every practice attempt can be reached in productline: a running or paused one can be finished or given up, a finished one shows its notes, ticks and time, and each can be deleted.
3. "Export all" has the notes, ticks and time.
4. The fields of `practice` in a record keep their names and meaning, so that the old app can still read them if the switch is taken back.
5. The rows marked "later" in the parity lists are settled.
6. A browser test opens each row of the address table through the built site, one test for each kind of attempt included, and compares the saved records byte for byte before and after.

## Order of work

Each step is a pull request of its own.

1. **Practice in productline**, with its own spec (conditions 2 to 4). The rules (`practice.js`), the four prompts and their reference models exist; the screens are to be made.
2. **Links**: everything in the table above that is ours points at productline. The old app still works for who has its address.
3. **The switch**: `site/app/index.html` becomes the forward page. Taking it back is one revert, because the records did not change.
4. **Clean-up**, some weeks later: remove `app.js`, `app.css`, `editor.js`, `practice-ui.js`, their tests, and what only they use in `playground.js`.
   `store.js`, `session.js`, `editing.js`, `complete.js` and `zip.js` stay, with their license: productline's and frontline's builds use them, and eventline's benchmark measures `complete.js`.

**While the switch goes out:** a tab that has the old app open keeps working and saving until it is reloaded, and productline sees what it saves.
The browser asks before such a tab closes with work it could not save, as today.

## Open questions

1. **Does practice move to productline, or does it end?**
   Spec 069 says it moves after the first release.
   Recommended: move it, and switch only then.
   The smaller way is to show old attempts and let people finish, export and delete them, with no new ones; that takes a feature away, so it is the owner's decision.
2. **In which form do notes, ticks and time leave the browser?**
   Recommended: a text file beside the `.dsl` in "Export all", which anyone can read.
   This changes FR-033 of spec 084.
   Putting them into the project file as well would let another browser open them again, and is more work.
3. **How long does the forward page stay?**
   Recommended: for good. It is one small file, and published npm READMEs keep the old address.
4. **Do the five shared files stay in `site/app/`?**
   Recommended: yes. Moving them changes three builds and the license lines, and gains only a tidier folder.
5. **How long between the switch and the clean-up?**
   Recommended: four weeks, so that the switch can be taken back with one revert.
