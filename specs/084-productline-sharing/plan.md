# Implementation Plan: productline's sharing

**Spec**: [spec.md](spec.md) | **Created**: 2026-12-27

## PR A: links

- **The store decides what a link is.** `shareLink` picks `#play=` or `#share=`, adds the view it is given, and refuses what `readLink` would refuse, so the limit is in one place.
  `readLink` and `findSame` are used as they are.
- **The view** is written and read by `src/lib/model/link-view.ts`, which knows eventline's `&d=`, `&n=`, `&links=1` and `&p=`, and `&side=`.
  `use-model-view.ts` starts a project from it; none of it goes to the browser's storage.
- **Opening** is in `use-project.ts`, which already reads `#project=`: on load and on a hash change.
  A draft keeps its link in the tab's state, and `addressOf` writes either the link or `#project=<id>`, so there is one place that puts an address.
- **What cannot be kept is not left.** A link followed while the text on screen is not in storage is refused, with the reason.
- **The controls**: "Copy link" in `ProjectsMenu.tsx`, its steps in `use-copy-link.ts`, `LinkDialog.tsx` for a link to copy by hand or a project too big, and `LinkNotice` for a draft from a link.
- **The file code stays out of `/`**: `src/lib/project-files.ts` is loaded on a press, and the store package says it has no side effects, so the bundler can split it.

## PR B: files

- `readFiles` takes any mix of files and gives a result for each project.
- `exportFiles` in the store gives the names and texts of an export, and eventline's `zip.js` makes the zip.
- `use-project-files.ts` holds the four actions, and `project-files.ts` the code they load on a press or a drop: the store's files, eventline's `acceptImport` and its zip.
- `use-project.ts` gives what is on screen at the moment of the press, adds projects, and lists every project for the export, with unsaved text in it.
- `FileParts.tsx`, the picker, the drop and the report, stands beside the two sides, because opening files can change the side.
- `DropFile` moves out of frontline's folder and gets its sentence from its page.
- With it goes a small fix from the walk: a long parse error over the drawing scrolls, so that on a phone it no longer takes the drawing's room.

## Risks

- archline's and frontline's builds must stay byte-identical, so no new Tailwind class: a class that no other file uses changes their styles.
- `/` has 285 kB, and the file code is loaded later to stay under it.
