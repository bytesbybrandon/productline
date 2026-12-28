# Tasks: two open tabs never lose archline's document

- [x] T001 Write `test/document-tab.test.ts` and `src/lib/document-tab.ts` (FR-001 to FR-006).
- [x] T002 Keep the revision in the store port, `products/archline/src/adapters/document-store.js` and its contract, and use it with the other copy in `src/lib/persistence.ts` (FR-001, FR-004, FR-008).
- [x] T003 Move `src/hooks/use-archline-document.ts` onto the tab, with the storage and leave listeners (FR-002, FR-007).
- [x] T004 Draw the question and the copy's download in `src/components/archline/TwoTabs.tsx` from `src/pages/Index.tsx` (FR-003, FR-004).
- [x] T005 Keep the new files out of productline's build in `vite.config.ts`, and compare its build with `main`'s (FR-009).
- [x] T006 Write `e2e/two-tabs.spec.ts`, and see its first test fail on `main`'s build (SC-001, SC-002).
- [x] T009 Delete the copy after a question, in every open tab (FR-004).
- [x] T007 Record `/app`'s weight, the README's sentence and the amendment of ADR-0013 through docs-steward (SC-003).
- [x] T008 Run every suite on the final head and open the pull request, which closes issue 361.
