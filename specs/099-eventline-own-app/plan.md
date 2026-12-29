# Plan: eventline's own app, built from productline's code

The [spec](spec.md) says what the app does.
This plan follows its recommendations, and changes with the owner's answers.

## The build

`vite build --mode eventline` in `products/productline/app/`, as the fourth build of that app beside archline's, productline's and frontline's.

| Part | For eventline |
|---|---|
| Address | A new key `eventlineApp` in `pages.json`: `/productline/eventline/app/` |
| Output | `dist-eventline/` |
| Routes | `EVENTLINE_ROUTES` in `routes.ts` with `/`, and `route-tables/eventline.tsx`, which also answers `/index.html` with the app |
| Entry | `main.tsx`, as productline: the store needs archline's engine ([Weight](#weight)) |
| Page | `pages/Eventline.tsx` |
| Title, icon, description, link picture, first mode | Its entry in `SWAPS` |
| Words | `lib/wordmark.ts` becomes one file per app, chosen by an alias as the route table is: name, home, title, the word for a project, the docs' address |
| Colours | `styles/eventline.css`, loaded after productline's values |
| Saved choices | `prefKey` gives `eventline.app.<name>`, so `split` is today's key |

### What changes in the shared code

The Model page draws the switch and the panel of the sides itself today.
They become things it is given: productline's page passes both, and eventline's passes neither.
The same goes for the menu's items, the kinds of files that can be opened, and what Copy link and Download hold.
This is done with props and with the one file of words, not with a question about the build's name in each component.

`use-project.ts`, the store, the editor, the drawing, the findings and `side.ts` stay one copy.
eventline's page never shows another side, whatever a link says.

### What the build may not hold

`FORBIDDEN.eventline` in `vite.config.ts`, checked in every build: productline's and archline's pages and route tables, `ArchitecturePage`, `ArchitectureSide`, `ScreensPage`, `ScreensSide`, `SidesPanel`, `SidesSay`, `SideSwitch`, `OnScreens`, archline's `Workspace` and logo, frontline's parts and its engine, except the list of annotations that completion reads.
productline's build may not hold eventline's page, and not practice while only eventline shows it.

### Which engine

The new app uses the published `eventline-axi` that productline's app is pinned to.
Today's app uses `site/eventline.js`, built from this repository.

- One set of shared components then works with one version of the engine.
  With two, a change such as spec 098's new sets of checks would have to work with the old and the new names at once.
- The cost: a new rule is in the landing page's editor when it is merged, and in the app after a release and a new pin.
- The switch must therefore not come while the two disagree about the names of the sets ([Spec 098](#spec-098)).

## Weight

Measured on 2026-12-29 on `bc7856d0`, compressed.
The new app's numbers are from a trial build of productline's page with the other sides taken out, not from the new app itself.

| | Loaded first | Drawing | Completion |
|---|---|---|---|
| Today's app | about 124 kB for everything but one file of 5 kB | in it | in it |
| productline | 232 kB | 78 kB | 11 kB |
| The new app, trial | 224 kB | 73 kB | 11 kB |
| The same without archline's engine | 179 kB | 73 kB | 11 kB |

So the new app loads about 308 kB in all, two and a half times what today's does.
Most of it is the framework that the four builds share.

archline's engine is 45 kB of it, and it stays at first.
The store uses it to check a record's Architecture, to keep its timeline and to know which text still draws.
Taking it out means a second way to write the same records, which is how a part gets damaged.
If the owner or a measurement on a phone asks for less, loading it only for a record that has an Architecture is work of its own, for both apps.

Ceilings in `check-route-weights.mjs`, about 10% over the trial, to be set again from the real build:

| Part | Ceiling |
|---|---|
| `/` | 245 kB |
| The drawing | 80 kB, as productline |
| Completion | 14 kB, as productline |
| Files | 5 kB, as productline |
| Practice | 10% over what it weighs when it is built; at most 1 kB of it on `/` |

## Tests

- **The components** are tested once, in productline's suite.
  They are not run again on eventline's build.
- **A suite of its own**, `e2e-eventline`, for what is only true there:
  - each row of the address table, from records written by today's `store.js` (SC-001);
  - the first start with only today's keys in the browser;
  - a record with all three sides: edited, copied as a link, downloaded, exported and deleted;
  - that no word of the page is about Architecture or Screens;
  - the menu's words, the title, the icon, the modes, axe in both modes, and 320, 390 and 1280 pixels;
  - one pass each through the text, the drawing, the contexts and the findings, to show that they are connected;
  - practice, with attempts written by today's app: running, paused and finished.
- **Firefox and WebKit**: the start, saving and practice's timer, as a third project in that configuration.
- **`scripts/app-suites.js`**: a change to the shared parts now starts eventline's suite too, and a change to its own files starts only that one.
  `test/app-suites.test.js` checks the lists against `FORBIDDEN`.
- **`test/build-pages.test.js`**: the new source, and that no file of `site/app/` is published.
- **The WCAG check of the published pages** already opens this address.
- **By hand**: the walk of FR-014, and the switch and its way back on a local copy of the published site.

## The published copy

`scripts/build-pages.js` copies all of `products/eventline/site/` to `eventline/`, `app/` with it, and stops when two sources write the same file.
At the switch:

- `dist-eventline` becomes the source of `eventline/app/`;
- the copy of `products/eventline/site/` leaves out its `app/`.

The files that other code still needs stay in `site/app/` in the repository and are not published.
`pages.yml` and `ci.yml` run `npm run build`, which makes the new build too.

Before the switch, `npm run dev` serves the new build at the address, and eventline's own dev server still serves today's app.
The public site keeps today's app until the switch.

## What gets deleted

| | |
|---|---|
| `products/eventline/site/app/` | `index.html`, `app.js`, `app.css`, `editor.js`, `practice-ui.js`: about 1,460 lines |
| `products/eventline/site/playground.js` | The options that only the app uses: `base`, `theme`, `text`, `load: 'now'`, `address: 'none'`, `onChange`, `onView`, `dslName`, `canStart`. Each is checked against the landing page first |
| `products/eventline/test/` | `app-editor.test.js`, and the parts of `playground.test.js`, `site.test.js` and `dev-server.test.js` about the page |

These stay in `site/app/`, because the shared code, the command line's benchmark or practice uses them: `store.js`, `session.js`, `editing.js`, `complete.js`, `zip.js`, `practice.js`, `prompts.json` and `LICENSE`, with their tests.
Moving them to another folder would change many imports for no gain.

A test in productline's suite covers each deleted test that is about something the new app does.
The pull request lists the pairs.

Words that change with it: the two READMEs and their notes about the licence of the app, `products/eventline/docs/ARCHITECTURE.md`, `AGENTS.md`, `CONTRIBUTING.md` and `PERFORMANCE-STANDARDS.md` where they name the page or count the builds.
The licence itself stays the same, FSL-1.1-MIT.

## Spec 098

[Spec 098](https://github.com/bytesbybrandon/productline/pull/492) changes eventline's sets of checks, and touches today's app and `playground.js` in three parts.

| Part of spec 098 | With this spec |
|---|---|
| 4, new names of the sets, already on its branch | Goes on as planned. Today's app stays public for a while and must agree with the landing page |
| 8, productline takes release A | **The switch waits for it.** Then the landing page and the new app know the same sets, and `&p=` in "Open in the app" means the same in both |
| 9, a chosen set survives a reload | Done in both apps. The new app has productline's way |
| 10, the start set | See below |

Part 10 is one constant each in the landing page's `playground.js`, in today's app and in productline.
productline's constant is in the shared code, so the new app has it without a change.

- **If part 10 comes after the switch**, its line about `site/app/` falls away.
  It changes `playground.js` and productline, and nothing is built twice.
- **If the owner answers its question before the switch**, part 10 also changes the constant in today's app.
  That is one line and its test, which the deletion later takes away.
  Neither lane waits for the other.
- The deletion touches `playground.js`, and so does part 10, so the deletion goes in when no pull request of spec 098 has that file open.
- Nobody adds anything new to `site/app/` from now on.
  Part 11 of spec 098 and issue 372 need nothing there.

## Order of pull requests

| # | Pull request | Needs | What people see |
|---|---|---|---|
| 1 | This spec and plan | | Nothing |
| 2 | The pictures, the owner's choices in the spec, and spec 096 rewritten for eventline's app if practice goes there | Answers 1 and 5 | Nothing |
| 3 | The shared code is given its sides, its menu's items and its words | 2 | Nothing: productline's suite passes unchanged |
| 4 | The eventline build with its look, its links, the last model, its suite and its ceilings | 3 | Nothing on the public site; `npm run dev` shows it |
| 5 | Practice in the shared code, shown in eventline's build | 4, and spec 096's first three questions | The same |
| 6 | **The switch**: the published copy, and the words that name the app | 5, the walk of FR-014, the measurement on a phone profile, spec 098's part 8, and the owner's look at the running build | The new app |
| 7 | The deletion | 6, some days on the public site without a report of a lost model | Nothing |

6 changes few files and is taken back by reverting one pull request.
That is why the deletion is a pull request of its own.
After a revert, an address with `#project=<id>` or `#share=` that was made in between opens today's app as with no address.
A saved model is in its menu; an unsaved `#share=` link waits until the switch is made again.

If the owner chooses practice's way B, 5 moves behind 6, and 6 also publishes today's page at `app/practice/`.
The deletion then waits for 5.

Spec 095's pull request, #423, can be closed when this spec is merged.
Its tables of addresses and saved keys are taken over here, with the new outcomes.
Issue 372 is closed by 6.

## Risks

- **An attempt or a model that does not come back.**
  The tests write their records with today's own `store.js` and `practice.js`, and not by hand.
- **Shared code that slowly fills with questions about which app it is in.**
  Differences go into the page, the props and the file of words; a review looks for the build's name anywhere else.
- **A slower first load on a phone.**
  It is measured on a phone profile with the build of pull request 4 and today's app beside it, and shown to the owner before the switch.
- **Two tabs, one with today's app and one with the new one, on the day of the switch.**
  Both check the record's revision before they save, as today's app and productline do now.
