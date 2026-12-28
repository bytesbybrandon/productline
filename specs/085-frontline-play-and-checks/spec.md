# Feature Specification: play a flow and see the checks that pass, in frontline's app

**Branch**: `feat/frontline-play-checks` | **Created**: 2026-12-27 | **Status**: Approved, with [plan.md](./plan.md)

**Input**: The owner wants everything the mocks show.
These are the last two parts of the app mock that frontline's app lacks: rows 10 and 11 of the table in [spec 081](../081-frontline-app-fixes/spec.md).
The engine has had both since [spec 080](../080-frontline-flow-design/spec.md), and the CLI prints them with `play` and `check --all`.
One small engine fix comes along, for example values (FR-017).

## The idea

A flow in the model is an order of steps.
Play walks it as the people in it would: one screen at a time, with the button to press marked, until the flow is complete.
The coverage panel shows the whole score and not only what is missing: a bar with one cell for each check, blue when it passes and red when it does not.
Both show only what the model states, so a stop that the model leaves unclear says so.

## What the mock shows, and what the app will do

| In the mock | In the app |
|---|---|
| A dark button "Play BorrowTool" in the top bar | The same |
| "No flow to play", switched off, with the reason as a tooltip | The same words, with the reason as text that a keyboard and a screen reader can reach |
| Play changes to the full design | The same (question 1) |
| Model text, tabs, coverage and the state buttons go away | The same; the screen size buttons stay, because the mock's app has only one width button |
| The flow's steps in a row: done, now, still to come | The same |
| "You are the Member on ToolPage. Press **Reserve tool**." | The same; the model's own name `reserveTool` in the wireframe, as in the mock |
| Pressing the marked button goes to the next stop | The same, in both levels |
| Every stop has a button to press | A stop where people only look gets a "Next stop" button, or "Finish" at the end |
| Every stop has a screen | A stop with no screen says why, in the engine's words (question 3) |
| "BorrowTool is complete: 6 steps, 2 screens, 2 people." | The same, counted from the model |
| Restart and Exit | The same; Exit stays on the screen where the person is, as in the mock |
| One flow in a model | Any number (question 2) |
| A row moves from one list to the next as the flow goes on | Left out: the mock wrote those rows by hand, and the model does not say which rows a list holds after a step |
| A bar with a blue or red cell for each check, and "21 of 26 checks pass." | The same, with the engine's numbers |

The tool library example will say "18 of 23 checks pass", and its flow has 2 stops where the mock's has 3.
Both are right: the mock's own model is older than the app's example, and its flow has six steps where the example's has three.

## User Scenarios & Testing

### User Story 1 - Play a flow (Priority: P1)

**Independent Test**: open the tool library example, press "Play BorrowTool", and reach "BorrowTool is complete" with the keyboard alone.

1. **Given** a model with a flow, **When** the visitor presses Play, **Then** the first stop's screen opens in the full design, its steps stand above it, a line says who they are and what to press, and that button is marked.
2. **Given** a stop with a button to press, **When** they press it, **Then** the next stop opens.
3. **Given** a stop where people only look, **When** they press "Next stop", **Then** the next stop opens.
4. **Given** the last stop, **When** they finish it, **Then** the page says that the flow is complete, with its steps, screens and people counted.
5. **Given** any stop, **When** they press Exit, **Then** the model, the tabs and the coverage are back, and the screen they were on is open.
6. **Given** a model with no flow, **When** it opens, **Then** the button says "No flow to play", and the page says that a `flow` line gives the order.

### User Story 2 - See the score (Priority: P1)

**Independent Test**: open the tool library example and read "18 of 23 checks pass" under a bar with 18 blue cells and 5 red ones.

1. **Given** any model, **When** it is read, **Then** the panel shows one cell for each check, and "N of M checks pass" with the numbers that `frontline-axi check` prints for the same text.
2. **Given** a refusal with no message, **When** the visitor writes one in the panel, **Then** one cell turns from red to blue and N goes up by one.
3. **Given** a model where every check passes, **When** it opens, **Then** the bar is all blue.

### Edge Cases

- **A stop that the model leaves unclear**, such as which tweet to open: the line at the stop adds the engine's sentence, as `play` prints it.
- **Several people at a stop, or none stated**: "You are the Member or the Librarian", or "The model does not say who is on AuditPage".
- **Another button or a link on the screen** while playing: a button says what it would record, as it does today, and a link says that Exit opens the other screens. Neither leaves the flow.
- **The text does not parse, or is still being read**: Play is off, as the panel's buttons are.
- **The model changes while playing**, by another tab, a dropped file or the models menu: playing ends.
- **A model with nothing to check**: no bar and no "0 of 0".
- **Very many checks**: at 10 times the tool library there are about 230 cells in a panel some 220 to 290 pixels wide, so the cells wrap onto more rows and none gets too thin to see.

## Requirements

### Playing

- **FR-001**: The top bar MUST have a Play button that names the flow, and MUST say when there is none and why.
- **FR-002**: The stops, their screens, people, steps and gaps MUST come from the engine. The app MUST NOT work out any of them itself.
- **FR-003**: Play MUST open the first stop. The marked button, or "Next stop" where there is none to press, MUST open the next one.
- **FR-004**: The page MUST show the flow's steps with the ones done and the one now, who the person is, the screen, what to press, and every gap of the stop.
- **FR-005**: A stop with no screen MUST show the reason in place of a drawing.
- **FR-006**: While playing, the model, the tabs, the states and the coverage MUST be out of sight and out of reach of the keyboard. The model's text and its undo history MUST be unchanged afterwards.
- **FR-007**: The wireframe MUST mark the button to press as the full design does. The level, the look and the screen size MUST be changeable while playing, and the stop MUST stay.
- **FR-008**: At the end the page MUST say that the flow is complete. Restart MUST go to the first stop, and Exit MUST leave.
- **FR-009**: Each new stop MUST be read out, and the focus MUST never be lost when the pressed button goes away.

- **FR-019**: At a new stop, at any width from 390 pixels, the line that says what to press and the marked button MUST be in sight together. When the level, the look or the size changes, a marked button that was in sight MUST still be, and else the page MUST stay where it is.

### The score

- **FR-010**: The bar MUST have one cell for each counted check, blue for a pass and red for a miss, in the order of the model's lines.
- **FR-011**: The text MUST say "N of M checks pass" with the engine's own numbers.
- **FR-012**: Everything the panel shows today MUST stay: the gaps with their buttons, the other gaps, eventline's findings and the elements with no screen.

- **FR-018**: A failed cell MUST differ from a passing one by more than its color, and the cells MUST be hidden from a screen reader, which reads the text.

### Both

- **FR-013**: Each control MUST work by keyboard, and axe MUST report no serious or critical finding while playing, at the end, and with the bar shown.
- **FR-014**: `/app` MUST stay under 285 kB, and `/` and `/docs` under 200 kB.
- **FR-015**: archline's and productline's builds MUST be byte for byte the same as `main`'s.
- **FR-016**: An action on the 10x model MUST still take less than 300 ms.

### Example values

- **FR-017**: A type that a model names on a field of a declared event MUST count as one of the model's own types, as a type of a parameter does.
  Today `price: money` in a read model stays a grey bar when only `event tool-added { price: money }` names that type.

## Measured first

1. **The mock's numbers are its own**: its code gives 21 of 26 for its tool library and 1 of 5 for `billing.dsl`. The engine also gives 1 of 5 for `billing.dsl`.
2. **The app's five examples**, by the engine:

   | Example | Checks that pass | Other gaps | Flow |
   |---|---|---|---|
   | tool-library | 18 of 23 | 0 | 2 stops |
   | twitter-ui | 8 of 9 | 2 | 2 stops, the second with a gap |
   | starter | 2 of 4 | 0 | 2 stops |
   | billing | 1 of 5 | 3 | None |
   | twitter-pure | 0 of 8 | 4 | None |

3. **In all three flows of these examples the last stop has no button to press**, so "Finish" is needed from the start.
4. **Stops with no screen are real**: 9 of the 22 in frontline's own flow test file, and 3 of the 5 in eventline's `orders.dsl`.
5. **`/app` is 227.73 kB today**, 57 kB under its ceiling. The landing page has 12.6 kB left, so the code for playing stays out of it.

## Not in this pull request

- Rows that change as the flow goes on: see the table above.
- Playing in full screen. The steps and the line to follow stand above the screen, and full screen hides them.
- A list of the checks that pass (question 5).
- The landing page's slider, still wanted from spec 083.

## Questions, answered 2026-12-27

All six recommendations were accepted.
Added: a failed cell gets a second sign besides its color (FR-018), and the line that says what to press stays in sight together with the marked button (FR-019).

1. **Should Play change to the full design?** Recommended: yes, as in the mock. The person can go back to the wireframe while playing. A model with no tokens file plays in the plain theme.
2. **How does a person choose between several flows?** The mock has one flow. Recommended: with one flow, only the button. With more, a small select of the flows stands beside a button that says "Play". No example in the app has more than one.
3. **What happens at a stop with no screen, such as a policy or a service?** Recommended: stop there and give the engine's reason, with "Next stop". Skipping it would hide a step that the model states. The CLI and the engine's own design page also stop there.
4. **What does the bar count?** Recommended: only the checks, as in the mock and the CLI. Today's red cells also count the other gaps, such as "accountId typed by the person", for which there is no passing side. Those stay in the list below, and the text names them: "1 of 5 checks pass, and 3 other gaps."
5. **Should the panel also list the checks that pass by name?** Recommended: no. The mock shows them only as blue cells, and `check --all` prints them.
6. **Should the address name the flow and the stop?** Recommended: no, as in the mock: it names the screen, so a reload opens that screen and not the flow. A link to one stop can be added when someone asks for it.
