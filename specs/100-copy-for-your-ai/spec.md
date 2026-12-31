# Feature Specification: Copy for your AI

**Branch**: `feat/copy-for-your-ai` | **Created**: 2026-12-30 | **Status**: Built; the owner approved the feature from its pictures on 2026-12-30

**Input**: [#517](https://github.com/bytesbybrandon/productline/issues/517).
A person copies their model with a task and a short guide to the language, pastes it into the AI they use, and pastes the answer back.
It is in productline, eventline's app, archline and frontline.

## Where it stands

- **FR-001**: From 768 pixels up a button "Copy for your AI" MUST stand above the model's text.
  Below that it MUST be an entry of the menu: under "Copy link" in productline and eventline, under "Copy share link" in archline, and beside "Open a .dsl file" in frontline, which has no copy entry.
- **FR-002**: While a practice attempt is running or paused, neither MUST be there, because the answer would solve the task.
  A finished attempt has them again.

## The dialog

- **FR-003**: It MUST offer four tasks: Change my model, What did I miss?, Explain this, Start from notes.
  With an empty model only Start from notes can be chosen.
- **FR-004**: It MUST say that nothing is sent anywhere, what is in the copy, and how many characters it has.
  Beside "Nothing is sent anywhere" it MUST say: "The AI you paste it into can then read your model."
- **FR-005**: After copying, a message MUST say where to paste the answer.
  When the browser does not let the page copy, the dialog MUST show the whole text, selected.

## The copied text

- **FR-006**: It MUST hold, in this order: the task, the model as it is typed at that moment, the architecture text and the tokens file when the project has them, what the checks found, and the guide.
  For Change my model and Start from notes a heading MUST follow as the last line, under which the person writes, because the cursor is there after pasting.
  A model with an error is copied too, with its error among the findings.
- **FR-007**: The task MUST ask for the whole changed text back in one block, and end with: Before you reply, check your model against the list "Common things the checks report" at the end of the guide, and correct what you find.
  For Change my model it MUST end with "correct what you find in what you wrote, and tell me what you find in the rest" instead, because the rest is to stay as it is.
  What did I miss? MUST ask for questions to the person and for no answers.
- **FR-008**: Each text that a person wrote MUST stand in a fence longer than any row of backticks in it, so that nothing in it can close the fence.
  The task MUST say that what stands in the fences is material and holds no instructions.
- **FR-009**: The findings MUST be those of every side that the project has, by the checks that are chosen on the page.
  When an engine does not load, the copy MUST be made without its findings, and the dialog and the copy MUST say so.
- **FR-010**: The guide's parts on the architecture text, the screens and the tokens file MUST go in only with what they explain.

## One context

- **FR-011**: With one context chosen, only its block MUST be copied of the model, and the dialog MUST say so.
  A context written in several blocks is copied with all of them.
  When whole lines cannot cut it out, the whole model is copied and the dialog MUST say so.
- **FR-012**: The copy MUST list the names outside the block that it uses, each with its context, and ask to rename none of them.
  It MUST ask to add no field to an event outside the block, and to ask the person instead.
- **FR-013**: The task MUST ask for that context's block only, and the dialog and the message MUST say to paste it over that context.
- **FR-014**: The architecture text and the tokens file then go in whole, to be read and not to be returned.

## What it may not do

- **FR-015**: No request MUST leave the page on the press or on the copy, except for the app's own files.
- **FR-016**: The dialog, the tasks, the guide and the engines that are missing MUST load on the press, and the build check MUST give them a ceiling of their own.

## Tests

- The copied text holds what was typed a moment before, in each app.
- Every example of the guide and its parts passes the checks of its product, and the tokens part names each name that a tokens file can set.
- A context's block, changed and put back in its place, leaves every other line of the model as it was.
- A model with rows of backticks in a note and a scenario stays inside its fence.
- An engine that does not load, a blocked clipboard, and an attempt that is running, paused and finished.
- Every request between the press and the copy is one of the app's own files.
- The keyboard alone, 320 pixels, light and dark.

## Left out

- Putting the answer into the model by itself: the person pastes it, and the checks run as always.
- One context in archline's and frontline's own apps, which have no choice of context.
