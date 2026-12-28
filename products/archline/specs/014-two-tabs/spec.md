# Feature Specification: two open tabs never lose archline's document

**Feature Directory**: `specs/014-two-tabs`

**Created**: 2026-12-27

**Status**: Approved by the team lead on 2026-12-27

**Input**: Issue 361: with archline's app open in two tabs, the last tab to change something replaces everything the other one saved, and neither says so.
The wanted behavior is the one eventline, frontline and productline have since pull request 359.

## What happens today

The app keeps one document in the browser and saves it on every change without looking at what is stored.
The saved document has no revision, and no tab listens for another tab's save.
The app also saves once when it opens, before anyone has changed anything.

## The idea

Each save checks what is stored first, and each tab follows the other tab's saves.
A change is saved at once, so a tab is almost always up to date and the question is rare: it comes when both tabs save in the same moment, when a save failed, or when Undo would go back past the other tab's work.

## User Scenarios & Testing

1. **Given** tabs A and B, **When** A chooses Microservices, **Then** B shows Microservices without a question, and a later choice of Serverless in B is made on A's document.
2. **Given** a change in B that is not saved, **When** A saves another document, **Then** B asks, and both documents stay until the person answers.
3. **Given** the question, **When** they press Keep mine, **Then** B's document is saved and A's is kept as the other copy; **When** they press Load the other, **Then** A's document opens and B's is kept as the other copy.
4. **Given** B took A's document, **When** they press Undo in B, **Then** B asks before its older document replaces A's.
5. **Given** a document saved by today's version, **When** the app opens, **Then** it opens unchanged.

### Edge Cases

- **The same moment:** both tabs write the same revision with different documents. That is a clash, as in pull request 359.
- **A tab of today's version is still open:** it saves without a revision, and a different document without one is a clash too.
- **A share link, Reset or Open JSON in one tab:** the other tab takes the new document as in scenario 1, and its Undo leads back to the one before, with the question.
- **Storage full or blocked:** the app says so as it does today, and nothing stored is replaced.
- **The stored document can't be read:** it is set aside as today, and a tab never takes it over a good one.

## Requirements

- **FR-001**: Each save MUST carry a revision one higher than the stored one, and MUST first check that what is stored is what this tab last saved or took.
- **FR-002**: A tab MUST hear of another tab's save, and with no unsaved change of its own MUST show that document without a question.
- **FR-003**: On a clash, saving MUST stop and the app MUST ask: "Another tab changed this document too. The one you don't choose is kept as a copy.", with **Keep mine** and **Load the other**.
  The focus starts on Keep mine, because the question can open while someone types ([issue 425](https://github.com/bytesbybrandon/productline/issues/425)).
- **FR-004**: The document that was not chosen MUST be kept in this browser as the other copy, through a reload, and the app MUST offer it as a download. The next clash replaces it.
  While an earlier copy is kept, the question MUST say that the answer replaces it, and MUST offer that copy, and its text with an error, as downloads (issue 425).
  A text with an error, `.arch` or model, that this tab holds is in no document, so Load the other MUST keep it beside the copy, with a download of its own, and MUST leave it in its box when the storage takes neither; the question offers that download too when the storage is full (issue 425).
  The app MUST also offer to delete it: after a question, the copy is removed from this browser and its offer closes in every open tab, and a newer copy that another clash has stored meanwhile stays.
- **FR-005**: Taking another tab's document MUST be a step in Undo, and an Undo or Redo that would replace the other tab's work MUST ask first.
- **FR-006**: Opening the app without a change MUST NOT write anything.
- **FR-007**: The app MUST ask before a reload or a close while a clash is open or a change is not saved.
- **FR-008**: A document without a revision MUST open unchanged. The revision MUST stay out of exported files and share links, whose format does not change.
  The document store port MUST keep the revision beside the document: `save` takes it as an optional third argument, `peek` reads the stored text and its revision without decoding, `remove` deletes a document, and a `save` without one writes exactly what it wrote before.
- **FR-009**: productline's Architecture has its own store and MUST NOT change: its build stays byte for byte the same as `main`'s.

## Success Criteria

- **SC-001**: The steps in issue 361 end with both changes in the document, in a browser test of the built app.
- **SC-002**: A clash forced 40 times is asked about 40 times, and both documents are still stored each time.
- **SC-003**: archline's `/app` stays under its 285 kB; it is 260.33 kB today.

## Known limit

Browser storage has no lock, so if one tab saves twice before the other has heard of the first save, the clash can go unnoticed, as in the other three apps (issue 362).

## Decisions

1. **Where the document that was not chosen goes:** one other copy with a download, as in FR-004, and no list of documents.
2. **Load the other keeps this tab's document as the other copy too.** eventline and frontline drop it there.
