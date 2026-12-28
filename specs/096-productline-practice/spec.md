# Feature Specification: Practice in productline

**Branch**: `docs/productline-practice-spec` | **Created**: 2026-12-28 | **Status**: Draft; the owner sees the pictures and answers the [Questions](#questions) first

**Input**: [Issue 412](https://github.com/bytesbybrandon/productline/issues/412): start, pause and finish a practice attempt in productline, and open the attempts saved in eventline's app without conversion.
It comes after productline's first release, as [spec 069](../069-productline/spec.md) decided.
The plan for retiring eventline's app (pull request #423) waits for it.

## The idea

A person picks one of four prompts, models it against the clock, and then compares the result with a reference model.
eventline's app has this today, on screens of its own.
In productline an attempt is a project on the Model side, with one bar above it.
So the editor, the drawing, the checks and saving are the ones that are there already, and only the list of prompts is a new page.

The rules of the timer (`practice.js`), the four prompts (`prompts.json`) and their reference models are eventline's and do not change.

## What a person sees

1. **Practice**, in the projects menu under "Open files", shows the four prompts.
   A prompt opens in place, with its scenario, its requirements, "Start" and the finished attempts at it.
2. **During an attempt** the bar has the prompt's name, the time left, "Pause", "Finish" and "Give up".
   "What to model" stands above the text and can be folded.
3. **After Finish** the model is read-only.
   The bar has the date, the time used, "Continue in a copy" and "All prompts".
   Above the text are the requirements to tick and the notes; above the drawing is a switch between "Your model" and "Reference", which changes the text, the drawing and the checks together.

## Compared with eventline's app

| In eventline's app | In productline |
|---|---|
| Pick a prompt, then read its brief on a second screen | One page: the prompt opens in the list |
| The timer in words, "5 minutes left", "Time is up" and overtime | The same |
| Time away: a hidden tab adds no time after 15 seconds | The same rule |
| An attempt that was running comes back paused after a reload | The same, when that attempt is the project that opens |
| During an attempt no other model, file or link can be opened | They can; the attempt is paused first (question 2) |
| One attempt at a time | The same (question 3) |
| "Abandon attempt" | "Give up"; the model stays as an ordinary project |
| Requirements to tick, and notes saved while typing | The same |
| "Continue in a copy" | The same |
| Finished attempts can be renamed and deleted in the menu | The same; productline allows neither today |

### Left out, and why

- **Both drawings at once.** The review shows one at a time (question 1).
- **A review screen of its own.** The review is the Model side, so "Open read-only" is not needed.
- **Findings always by the Event Modeling checks.** The Checks under the text have that choice, and open on the one the person last chose.
- **An attempt that takes over when the app opens.** productline opens the last project, as always. An unfinished attempt is marked in the menu and named on the Practice page.
- **An address for the Practice page.** eventline's app has none either.
- **New prompts, a score, or a check of what the model covers.** eventline's app has none of these; the ticks are the person's own judgement.

On a phone the bar scrolls away with the page, so the time left is not always in sight.
eventline's app keeps it in its header, which has no room for it here.

## User Scenarios & Testing

### User Story 1 - Practise in productline (Priority: P1)

**Independent Test**: start "Billing", type a model, pause, reload, go on, finish, tick two requirements and write a note; reload, and all of it is there.

1. **Given** the Practice page, **When** they press "Start", **Then** an empty project "Billing practice" opens with the clock running and the cursor in the text.
2. **Given** a running attempt, **When** they pause it, **Then** the time stands still and the text can still be edited, as in eventline's app.
3. **Given** no time left, **Then** the bar counts the time over, and nothing stops them.
4. **Given** "Finish", **When** they confirm, **Then** the model is read-only and the reference can be shown for the first time.
5. **Given** "Give up", **When** they confirm, **Then** the project is an ordinary one, without the bar.
6. **Given** a running attempt, **When** they open another project, a file, a link or the Practice page, **Then** the attempt is saved and paused first.
7. **Given** an unfinished attempt, **When** they open the Practice page, **Then** it names that attempt with "Go on" and "Give up", and "Start" says why it is off.

### User Story 2 - Attempts from eventline's app (Priority: P1)

**Independent Test**: save a running, a paused and a finished attempt with eventline's app, open each in productline, and open them in eventline's app again.

1. **Given** a running or paused attempt, **Then** it opens paused, with the time used so far.
2. **Given** a finished one, **Then** it shows its ticks, notes, date and time.
3. **Given** an attempt whose prompt is no longer there, **Then** its model, notes and time still show, with a sentence that says so in place of the requirements.
4. **Given** the same attempt open in two tabs, or in both apps, **When** one pauses, finishes, gives up or deletes it, **Then** the other follows and says so.

### User Story 3 - Take practice out of the browser (Priority: P2)

**Independent Test**: "Export all" with one finished attempt gives a zip with its `.dsl` and, beside it, a text file with everything of the review.

1. **Given** a practice attempt, **When** they press "Export all" in either app, **Then** its text file has the prompt's title, the date, the time used, the ticked requirements in words and the notes.

### Edge Cases

- **Storage is full or blocked**: the attempt does not start; during one, the message is said once and the clock goes on.
- **The reference does not load**: "Reference" says so and can be pressed again; the review works without it.
- **An empty model at Finish**: allowed, as today.

## Requirements

- **FR-001**: The projects menu MUST have "Practice", which opens a page with the four prompts of eventline's `prompts.json`, in its order and with its words.
- **FR-002**: An attempt MUST be saved as eventline's app saves it: the record's `practice` with the same fields, names and meaning, changed only by the rules of `practice.js`.
- **FR-003**: The store MUST accept a change of `practice` and, while an attempt is running or paused, of its text; it MUST refuse any other change of a finished attempt than its name, ticks and notes.
  This replaces FR-007 of spec 069 and what FR-012 and FR-015 of spec 074 say about attempts, except that a copy has the model only.
- **FR-004**: Each change of `practice` MUST start from the stored record, so that no other tab's or app's change is lost.
- **FR-005**: There MUST be at most one unfinished attempt, counting those of eventline's app.
- **FR-006**: Leaving an unfinished attempt for anything else MUST save and pause it.
- **FR-007**: An attempt MUST have no "Add Architecture" and no "Add Screens"; its copy has both.
- **FR-008**: The reference MUST NOT be shown, linked or named before Finish.
- **FR-009**: The bar MUST announce pause, go on, five minutes left and no time left to screen readers, and not every second.
- **FR-010**: Finish, Give up and Delete MUST ask first, in productline's own dialog.
- **FR-011**: "Export all" MUST add the text file of User Story 3 beside the attempt's `.dsl`, with the same words in both apps, and the project file MUST keep the model only.
- **FR-012**: The code of practice MUST load by itself, when the Practice page or an attempt opens, and may add at most 1 kB compressed to the app's `/`.
- **FR-013**: `practice.js`, `prompts.json` and the reference models MUST be used where they are, through the build's `eventline-app/` names, and not copied.
- **FR-014**: The menu's link to eventline's app and the sentence "which eventline's app owns" MUST go.

## Success Criteria

- **SC-001**: The independent tests pass at 1280 and 390 px, light and dark.
- **SC-002**: A record written by either app opens in the other with nothing lost, for a running, a paused and a finished attempt.
- **SC-003**: The accessibility check finds nothing serious on the Practice page, during an attempt and in the review.
- **SC-004**: Conditions 1 to 4 of the plan for retiring eventline's app are met.

## Order of work

1. The store and "Export all" in both apps, with tests against eventline's own store.
2. The Practice page, the bar and the review.

## Questions

Each has a recommendation, which the text above follows.

1. **How are the two models compared?** Recommended: a switch, one model at a time.
   Each drawing has the full room, everything on the Model side works on the reference too, and a phone gets the same.
   The other way is both drawings above each other, as eventline has them side by side: the comparison is seen at once, but each drawing is half as high, without zoom or "Find a name", and it is a second layout to build.
2. **What happens to a running attempt when another project is opened?** Recommended: it is paused.
   eventline's app locks the menu instead. Pausing loses nothing, and someone who only wants to look something up is not stuck.
3. **May there be several unfinished attempts?** Recommended: no, as today. eventline's app expects one, and both apps use the same records until it goes.
4. **Architecture and Screens in an attempt?** Recommended: no. The prompts and references are about the model, and "Continue in a copy" gives both afterwards.
5. **Where does Practice stand?** Recommended: in the projects menu only. The header is full on a phone. The landing page and the docs can name it when it is there.
