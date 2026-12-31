# Feature Specification: Copy for your AI

**Branch**: `feat/copy-for-your-ai` | **Created**: 2026-12-30 | **Status**: Built; the owner approved the feature from its pictures on 2026-12-30; the owner approved #654, "Paste the answer", from its pictures on 2026-12-31

**Input**: [#517](https://github.com/bytesbybrandon/productline/issues/517).
A person copies their model with a task and a short guide to the language, pastes it into the AI they use, and pastes the answer back.
[#654](https://github.com/bytesbybrandon/productline/issues/654) takes that answer into the model.
It is in productline, eventline's app, archline and frontline.

## Where it stands

- **FR-001**: From 768 pixels up a button MUST stand above the model's text: "Use your AI" in productline and eventline, which can take the answer back, and "Copy for your AI" in archline and frontline.
  Below that it MUST be an entry of the menu: under "Copy link" in productline and eventline, under "Copy share link" in archline, and beside "Open a .dsl file" in frontline, which has no copy entry.
- **FR-002**: While a practice attempt is running or paused, neither MUST be there, because the answer would solve the task.
  A finished attempt has them again, without "Paste the answer", because its text cannot be edited.

## The dialog

- **FR-003**: It MUST offer four tasks: Change my model, What did I miss?, Explain this, Start from notes.
  With an empty model only Start from notes can be chosen.
- **FR-004**: It MUST say that nothing is sent anywhere, what is in the copy, and how many characters it has.
  Beside "Nothing is sent anywhere" it MUST say: "The AI you paste it into can then read your model."
- **FR-005**: After copying Change my model or Start from notes, the dialog MUST go on to "Paste the answer" where there is one.
  Otherwise a message MUST say what to do with the copy.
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
- **FR-013**: The task MUST ask for that context's block only, and the dialog MUST say that the answer goes under "Paste the answer".
- **FR-014**: The architecture text and the tokens file then go in whole, to be read and not to be returned.

## The answer

- **FR-017**: In productline and eventline's app the dialog MUST have a switch "Ask" and "Paste the answer".
  The second takes the AI's whole reply and MUST find the model between the other words, in fences or without them.
- **FR-018**: Nothing MUST change before the person presses "Take it".
  Until then the dialog MUST show what would be lost, what the checks say that is new, gone or as before, and the difference line by line.
  Taking it MUST be one step of Undo.
  An answer that makes the project very large MUST be saved and asked about before it opens.
- **FR-019**: The answer is the whole model only when it has the system block, if the person's model has one, and declares more than one context, if theirs does.
  When the person's model has one context or none, a system block alone makes the answer whole, and an answer without one is a piece.
  When the person's model is empty, every answer is whole.
- **FR-020**: A piece MUST never replace the whole model.
  A context goes over the context of the same name, a statement that the model has goes in its place, and a new one goes into the context of its boundary.
  A policy without a name is known by what starts it; when two could be meant, it MUST be treated as new.
  When the app cannot tell where a new one belongs, it MUST put it at the end and say so.
- **FR-021**: Everything that would be lost MUST be listed above "Take it", contexts first, each with the context it is from.
  When the person's own model has an error, the dialog MUST say that it cannot name all of it.
- **FR-022**: An answer that does not parse MUST NOT be taken.
  The dialog MUST show the line and the problem, keep the pasted text, and offer to correct it there or to copy the problem for the AI.
  A reply without a model MUST be said to have none.
  When the answer has one thing twice, the dialog MUST name it and take neither.
- **FR-023**: When the model changed after the answer was compared, "Take it" MUST compare again first.
- **FR-024**: What takes the answer MUST load when "Paste the answer" is opened, with a ceiling of its own.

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
- An answer with a renamed command, a piece, an answer without a system block, a shortened model, and a reply without a model.

## Left out

- Taking back the architecture text and the tokens file.
- "Paste the answer" in archline's and frontline's own apps.
- One context in archline's and frontline's own apps, which have no choice of context.
