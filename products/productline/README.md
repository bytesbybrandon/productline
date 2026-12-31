# productline

[productline](https://bytesbybrandon.github.io/productline/) is one app for the model, its architecture and its screens.
The model is written in eventline, archline draws the architecture and frontline draws the screens.
This folder holds the project store, and `app/` holds the app, published at `/productline/app/`, its landing page, published at `/productline/`, and its docs, published at `/productline/docs/`.

## The project store

The store saves a project the way eventline's app saves a model, at `eventline.app.v1.model.<id>`, with one added field, `project`, for everything else.
A project with only the Model has no `project` field, so every model saved in eventline is already a project and eventline's app keeps working on the same records.
[Spec 069](../../specs/069-productline/spec.md) gives the record field by field, in its "Lane C1: the store contract" section.

It covers:

- Turning Architecture and Screens on and off, keeping what each one saves while it is hidden.
- Keeping `drawn`, the last model text that could be drawn, while the current text is half typed.
- Merging two tabs part by part: a conflict only when both changed the same text, and each box's last move winning.
- Undo for the whole project, with a burst of typing as one step and one timeline entry.
- Share links (`#play=`, `#share=`, `#project=`, and archline's `#m=`), the project file, and the `.dsl`, `.arch` and `.tokens.json` files the command-line tools read.
- Bringing in the document archline's app saved, which is left as it was.

Architecture opens through archline's exported functions only.
The `.arch` text first goes through `parseArch(text, archReferences(draft))`, because `decodeDocument` alone accepts some text that check rejects.
A project opens whatever state its parts are in: a problem in Architecture never keeps the Model from opening.

## The app

`app/` is archline's React app, built four times from one source.
`npm run build` there writes archline's app to `dist/`, productline's to `dist-productline/`, frontline's to `dist-frontline/` and eventline's own app, which is productline's Model side alone, to `dist-eventline/`.
It also writes productline's landing page and its docs, from `app/landing/`, to `dist-landing/`: plain HTML with the billing example drawn by the three engines during the build, and one small script on each page.
That script loads the Room, the example as blocks on a canvas, when its place is about to be seen; `app/landing/room.ts` places the blocks by hand, and a test compares their names with the example.
That build fails when an engine refuses the example, no longer draws a name that a page marks, or reads the docs' examples in another way than the page says.
productline's build opens a project from this store and shows its Model: the text beside its drawing.
A model with several contexts and more than 60 names opens on a card for each context, and is then drawn one context at a time.
A model above 8,000 lines or 400 kB can stop the page for many seconds, so the app first shows its size, with buttons to download it, to open it anyway and, when it is saved here, to delete it; the next visit asks again.
Under the text, eventline's checks say what they find and how to fix it, and each finding leads to its lines and its box.
Once Architecture or Screens is added, a switch shows one side at a time, and the address keeps it as `&side=model`, `&side=architecture` or `&side=screens`.
A chosen set of checks other than Event Modeling, which every model starts with, stands there too, as `&p=`.
So does the chosen context, in a copied link too: `&c=Stock` is the context Stock, and `&c=*overview` and `&c=*everything` are the overview and everything.
So do the diagram, as `&d=`, and Links, as `&links=1`; the chosen box stands only in a copied link.
Screens draws every screen the model states as a wireframe or a full design, lists what is missing, writes corrections into the model's text and plays a flow.
A design tokens file gives the full design its look, and is saved with the project: open or drop one while Screens is open, or write and edit it there, where the text stands.
A tokens file with a problem is refused, or waits in the editor until it is fixed, and the look stays as it was.
Its parts are frontline's own, loaded when the side opens.
The diagram follows the text 140 ms after the last key, and a half-typed line keeps the last good diagram with a note that it is behind.
A build check fails a build when it holds another's modules, and productline never writes the keys archline's app saves.
[Spec 071](../../specs/071-productline-app-shell/spec.md), [spec 078](../../specs/078-productline-model-diagrams/spec.md) and [spec 086](../../specs/086-productline-screens/spec.md) give the details.
"Use your AI" copies the model with a task, what the checks found and a short guide to the language, for a person to paste into the AI they use; nothing is sent anywhere.
"Paste the answer" in the same dialog finds the model in the reply, and shows what would change and what would be lost before anything does.
The guide and its parts are Markdown files in `app/src/copy/`, and a test runs their examples through the three engines.
[Spec 100](../../specs/100-copy-for-your-ai/spec.md) gives the details.

## Using the store

The store is a plain ES module with no file system or network access, so the app can bundle it for the browser.
It takes everything it touches as arguments: the storage, a clock, a scheduler for the 2-second burst timer, an id source and eventline's parser.

```js
import { createProjectStore, createHistory, writeBurst, turnOn } from 'productline-project';
import { parse } from 'eventline-axi/parser';

const deps = { parse, now: Date.now, uuid: () => crypto.randomUUID(), schedule: (fn, ms) => { const t = setTimeout(fn, ms); return () => clearTimeout(t); } };
const store = createProjectStore(localStorage, deps);
const history = createHistory({ schedule: deps.schedule, onEnd: writeBurst(store, deps) });

const model = store.create({ text: 'system Shop {}' }).record;
const project = store.write(model, turnOn(model)).record;
```

Every write returns `{ ok: true, record }` or `{ ok: false, reason }`, where the reason is `storage`, `deleted`, `conflict`, `practice`, `newer` or `damaged`.

## Tests

From the repository root, after `npm install`:

```bash
npm test --workspace products/productline
node --test --test-reporter=spec products/productline/test/paper.test.js
```

The second command runs the spec's paper test, one step per row.
`test/contract.test.js` runs eventline's own store, unchanged, on the same storage as this one.
In this folder, `npm run measure` holds every function to CC 12 and the P1 CRAP limit, with no allow list.
In `app/`, `npm run e2e:productline` runs productline's browser tests and `npm run e2e` runs archline's.

## License

FSL-1.1-MIT, like the app; see [LICENSE](./LICENSE) and [the app's LICENSE](./app/LICENSE).
FSL-1.1-MIT lets anyone read, use and change the code for any purpose except a competing commercial product or service, and each version also becomes MIT two years after it is made available.
