# Practice in eventline's own app

Part of [spec 099](spec.md), and what [issue 412](https://github.com/bytesbybrandon/productline/issues/412) becomes.
It takes the place of the draft of spec 096 ([#439](https://github.com/bytesbybrandon/productline/pull/439)), which put practice in productline.
The owner chose eventline's app for it on 2026-12-30, before the switch.

## The idea

A person picks one of four prompts, models it against the clock, and then compares the result with a reference model.
Today's app has this on screens of its own.
In the new app an attempt is a model with one bar above it.
So the editor, the drawing, the checks and saving are the ones that are there already, and only the list of prompts is a new page.

The rules of the timer (`practice.js`), the four prompts (`prompts.json`) and their reference models do not change.

## What a person sees

1. **Practice**, in the menu under "Open files", shows the four prompts.
   A prompt opens in place, with its scenario, its requirements, "Start" and the finished attempts at it.
2. **During an attempt** the bar has the prompt's name, the time left, "Pause", "Give up" and "Finish".
   "What to model" stands above the text and can be folded; on a phone it starts folded.
3. **After Finish** the model is read-only.
   The bar has the date, the time used, "All prompts" and "Continue in a copy".
   Above the text are the requirements to tick and the notes.
   Above the drawing is a switch between "Your model" and "Reference", which changes the text, the drawing and the checks together.

## Decided

On 2026-12-30, with spec 096's recommendations:

1. **Comparing**: a switch, one model at a time.
   Each drawing has the full room, everything works on the reference too, and a phone gets the same.
2. **Opening something else during an attempt**: the attempt is saved and paused first.
   Today's app locks the menu, files and links instead.
3. **Several unfinished attempts**: no, one at a time, as today.

The two other questions of spec 096 fall away: this app has no other sides, and Practice stands in its menu.

## Compared with today's app

| Today's app | The new app |
|---|---|
| Pick a prompt, then read its brief on a second screen | One page: the prompt opens in the list |
| The timer in words, "5 minutes left", "Time is up" and overtime | The same |
| A hidden tab adds no time after 15 seconds | The same rule |
| An attempt that was running comes back paused after a reload | The same |
| During an attempt no other model, file or link can be opened | They can; the attempt is paused first |
| "Abandon attempt" | "Give up"; the model stays as an ordinary one |
| Both boards at once in the review, with one choice of diagram | One at a time, with every tool of the page |
| Requirements to tick, and notes saved while typing | The same |
| "Continue in a copy" | The same |
| "Open read-only", from the review to the page | Not needed: the review is the page |
| Language checks during an attempt, unless the address names another set | The same, and Event Modeling after Finish or Give up; a set that the person chose during the attempt holds |
| The review's findings always by the Opinionated checks | The set that is chosen |
| Finished attempts can be renamed and deleted in the menu | The same |

The list of prompts has no address of its own, as today.
There are no new prompts, no score and no check of what a model covers.
On a phone the bar scrolls away with the page, so the time left is not always in sight.

## Scenarios

**Practise.** Start "Billing", type a model, pause, reload, go on, finish, tick two requirements and write a note; reload, and all of it is there.

1. **Given** the list, **When** they press "Start", **Then** an empty model "Billing practice" opens with the clock running and the cursor in the text.
2. **Given** a running attempt, **When** they pause it, **Then** the time stands still and the text can still be edited, as today.
3. **Given** no time left, **Then** the bar counts the time over, and nothing stops them.
4. **Given** "Finish", **When** they confirm, **Then** the model is read-only and the reference can be shown for the first time.
5. **Given** "Give up", **When** they confirm, **Then** the model is an ordinary one, without the bar.
6. **Given** a running attempt, **When** they open another model, a file, a link or the list, **Then** the attempt is saved and paused first.
7. **Given** an unfinished attempt, **When** they open the list, **Then** it names that attempt with "Go on" and "Give up", and "Start" says why it is off.

**Attempts from today's app.** Save a running, a paused and a finished attempt with today's app, open each in the new one, and open them in today's again.

1. **Given** a running or paused attempt, **Then** it opens paused, with its text and the time used so far.
2. **Given** a finished one, **Then** it shows its ticks, notes, date and time.
3. **Given** an attempt whose prompt is no longer there, **Then** its model, notes and time still show, with a sentence that says so in place of the requirements.
4. **Given** the same attempt open in two tabs, **When** one pauses, finishes, gives up or deletes it, **Then** the other follows and says so.

**Edge cases.**

- **Storage is full or blocked**: the attempt does not start; during one, the message is said once and the clock goes on.
- **The reference does not load**: "Reference" says so and can be pressed again; the review works without it.
- **An empty model at Finish**: allowed, as today.

## Requirements

- **PR-001**: The menu MUST have "Practice", which opens a page with the prompts of `prompts.json`, in its order and with its words.
- **PR-002**: An attempt MUST be saved as today's app saves it: the record's `practice` with the same fields, names and meaning, changed only by the rules of `practice.js`.
- **PR-003**: The store MUST accept a change of `practice` and, while an attempt is running or paused, of its text.
  Of a finished attempt it accepts only its name, ticks and notes, and its deletion.
  This replaces FR-007 of spec 069 and what FR-012 and FR-015 of spec 074 say about the store; what productline's own page shows of attempts stays as it is.
- **PR-004**: Each change of `practice` MUST start from the stored record, so that no other tab's change is lost.
- **PR-005**: There MUST be at most one unfinished attempt.
- **PR-006**: Leaving an unfinished attempt for anything else MUST save and pause it.
- **PR-007**: An attempt that was running when its page closed MUST open by itself at the next start without an address, before the last model.
  A paused one opens by itself only when it was the last model open, because a person may have left it on purpose; the menu and the list name it.
- **PR-008**: The reference MUST NOT be shown, linked or named before Finish.
- **PR-009**: The bar MUST announce pause, go on, five minutes left and no time left to screen readers, and not every second.
- **PR-010**: Finish, Give up and Delete MUST ask first, in the app's own dialog.
- **PR-011**: Export all MUST add a text file beside a finished attempt's `.dsl`, with the prompt's title, the date, the time used, the ticked requirements in words and the notes.
  Its project file, and a copy of it, hold the model only.
  productline's Export all does the same, because it is one code.
  Today's app is not changed for this.
- **PR-012**: The code of practice MUST load by itself, when the list or an attempt opens, and may add at most 1 kB compressed to `/`.
- **PR-013**: `practice.js`, `prompts.json` and the reference models MUST be used where they are, through the build's `eventline-app/` names, and not copied.
- **PR-014**: productline's menu MUST go on leading to this app for an attempt that is running or paused, by its `#m=` address.

## Success criteria

- The two groups of scenarios pass at 1280 and 390 pixels, light and dark.
- A record written by today's app opens in the new one, and the other way round, with nothing lost, for a running, a paused and a finished attempt.
- The accessibility check finds nothing serious in the list, during an attempt and in the review.
