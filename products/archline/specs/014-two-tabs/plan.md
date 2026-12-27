# Implementation Plan: two open tabs never lose archline's document

**Branch**: `fix/archline-two-tabs` | **Date**: 2026-12-27 | **Spec**: [spec.md](./spec.md)

## Summary

The page's document hook keeps its undo list and saves in one new module without React, `src/lib/document-tab.ts` of the app.
It looks at what is stored before each save, follows the other tabs' saves, and opens a question when two documents clash.
The engine, its codec and `Workspace.tsx` do not change.

## What is reused of pull request 359, and what is not

Its decisions are reused, and its file is not: `products/eventline/site/app/session.js` does not fit here for three reasons.

- archline's build refuses it: `FORBIDDEN` in the app's `vite.config.ts` keeps `eventline/site/app` out, and the build fails when it is there.
- It works on a store of models with ids and names, and keeps the other version as one more model; archline has one document and no list.
- Its Load the other drops this tab's text, it waits half a second before it saves, and it has no undo list, which FR-004, FR-005 and today's saving at once need.

So `document-tab.ts` makes the same decisions for one document: the same revision with another text is a clash, storage is read again when the person answers, the other version is kept before it is replaced, and leaving asks while something is not saved.

## Design

- **Revision:** the app writes `"rev"` in front of the document's own fields and takes it off before the codec, which refuses a field it does not know.
  It does so in the storage it hands to `webDocumentStore`, so the store port and its typed errors stay (ADR-0013).
  Exports, share links and format 7 do not change.
- **Undo:** the tab remembers which documents it took from another tab.
  Undo past one of them asks.
  Taking one empties the redo list, so a redo never goes past another tab's work.
- **Other copy:** `archline.document.other` holds an exported file's text, without a revision, so it opens again with Import JSON.
  It is written first; when that fails, nothing is replaced, and the question says so and offers this tab's document as a download.
- **Question:** a dialog that only an answer closes, so it also shows in focus mode and lies over the links that leave the page.
  `Index.tsx` draws it next to the workspace, because `Workspace.tsx` is in productline's build too (FR-009).
- **The site's own pages:** the landing page is in the same page load, so a change that is not saved waits in memory and still asks before a reload there.

## Constitution check

Every document passes `decodeDocument`, another tab's included (IV).
`src/domain/`, the golden scenarios and the dependency rules are untouched (I, II, III, V, VI).

## Tests

- `test/document-tab.test.ts`: each decision with two tabs over one storage, a full and a blocked one included.
- `e2e/two-tabs.spec.ts`: the steps of issue 361, both answers, the reload, the copy, the old format, a full browser and 40 forced clashes, on the built app.
- `e2e/error-screen.spec.ts` changes with FR-006: opening writes nothing, so a full browser is noticed at the first change and no longer at opening.
