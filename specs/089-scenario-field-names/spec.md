# Feature Specification: a scenario's field and argument names are checked

**Branch**: `feat/scenario-unknown-field` | **Created**: 2026-12-27 | **Status**: Approved on 2026-12-27 and built

**Input**: [Issue 394](https://github.com/bytesbybrandon/productline/issues/394).
A scenario written as steps can give a value to a field that its event does not have, and `validate` says nothing.
frontline fills a screen from these values by field name, so a misspelled name leaves a grey bar and no reason.

## The rule

| | |
|---|---|
| Name | `scenario-unknown-field` |
| Severity | `warn`, as the other `scenario-*` rules of the core that compare steps with the model |
| Profile | `core`, so `validate`, the editor and frontline's `check` report it with no option |
| Category | `scenarios` |
| Reported on | the line of the step (`given`, `when` or `then`) |

- **FR-001**: For each event in `given` and `then`, a field that the model does not state for that event MUST be reported.
- **FR-002**: For `when`, an argument that the command does not have MUST be reported.
- **FR-003**: There MUST be one finding for each unknown name in a step.
- **FR-004**: Only names are compared, never values or their types.
  A step need not give every field.
- **FR-005**: Prose scenarios MUST NOT be read, and neither are steps under a read model, which `scenario-steps` already reports.

## Which facts state the names

**An event** has every field that any of these names, over the whole model:

1. its declaration, `event tool-added { toolId, price: money }`;
2. each place that records it, plain or computed, in a command, an `always` branch or a policy;
3. a policy that starts on it and lists fields, `tool-added { toolId } -> ...`.

They are added together on purpose.
Where a recording and a declaration disagree, the scenario is not what is wrong, and `event-contract-mismatch` already reports the disagreement in the `eventmodeling` profile.
For the same reason an event that two contexts record is one event here, with the fields of both: the language has one event of a name in the whole model.

**A command** has its parameters, the arguments of its `in Boundary(...)`, and its `@dedupe` and `@correlate` keys.
Those are the names that `unsourced-tag-query` already takes as the command's own.
When one actor's command is written in several blocks, the names of all of them count.

## When the check is silent

- **FR-006**: It MUST be silent for an event whose fields the model does not fully state.
  That is an event with no declared field list that is only read, or that at least one place records with no list, as in `[tool-added]`.
  An empty list, `tool-added {}`, does state that there are no fields.
  A list with three dots, such as `{ userId, interests, ... }` or `{...}`, says "and more", so one such list is enough for silence.
  The same holds for a command with dots in its parameters or its boundary arguments.
- **FR-007**: It MUST be silent for an event the model does not have, and for a `when` that names another command.
  `scenario-unknown-event` and `scenario-steps` report those, and one mistake gets one finding.
- **FR-008**: It MUST be silent for an argument with no name, as in `when go(1)`.

A step stays on one line, as before: one that breaks over two lines is a parse error, so the check never sees half a step.

What it misses, then: a misspelled name in a policy's trigger counts as stated, so the same mistake in a scenario passes.

## The message

> Scenario "A tool is added" names "prise", which event "tool-added" does not have; did you mean "price"?

- **FR-009**: "Did you mean" MUST use the kernel's `nearest`, as the unknown annotation and flow step do: at most two letters changed, added or removed.
- **FR-010**: It MUST NOT suggest anything for a name of three letters or fewer, since two changes turn `to` into `id`.
- **FR-011**: With no near name, the message MUST list the names there are.
  It lists five at most and then says how many more there are: it has "a", "b", "c", "d", "e" and 2 more.

None of the three names in the issue (`title`, `titel` and `label`, each for `name`) is near enough for a suggestion.
With FR-011 the message for the first is: names "title", which event "tool-added" does not have; it has "toolId", "name".

## What was found

- **The issue's model**: three warnings, one for each wrong name, each with the list of names.
- **The repository's own models**: no finding in 82, which are every `.dsl` file and every `eventline` block in the Markdown files.
  Only 4 of them have scenarios written as steps, 9 in all, so this says little about false alarms.

## Cost

The check does nothing when the model has no scenario written as steps.
Otherwise it goes once over the recordings and once over the steps, so its work grows with the size of the model.

Measured on copies of the app's `tool-library.dsl`, median of 60 runs, in milliseconds:

| Model | Step scenarios | Parse | Whole check | This rule |
|---|---|---|---|---|
| 6 kB | 3 | 0.37 | 0.14 | 0.02 |
| 30 kB | 15 | 1.43 | 0.40 | 0.09 |
| 59 kB | 30 | 2.46 | 0.55 | 0.15 |
| 294 kB | 150 | 12.38 | 3.09 | 0.71 |

The P0 budget is 50 ms at 30 kB for parse, check and board together.
`site/eventline.js` grows by about 0.5 kB, from 55,934 to 56,417 bytes compressed; its limit is 62,500.

## What changes

- `products/eventline/lib/rules/`: the rule beside `scenarioStepIssues`, its catalogue entry with an example, and its tests; nothing in `lib/diagram/`.
- One sentence in `LANGUAGE.md` under "Scenarios as steps", the generated `docs/RULES.md`, and the built site.
- It is part of eventline 1.31.0.

frontline and the apps pin or bundle eventline.
frontline pins 1.29.0 from npm, so its published CLI reports this only after a pull request that moves the pin.

## Out of scope

- Checking values against types, or that a step gives every field.
- `@accept` for this rule.
  Tried on `scenario-unknown-event`, an `@accept` on the command does not reach a finding inside its scenario, and is reported as unused.
  This rule would have the same limit, which deserves an issue of its own.

## Decided

1. With no near name, the message lists the names there are, cut to a handful with "and N more".
2. The rule is `scenario-unknown-field`, a `warn` in the core.
3. It is silent when one recording has no field list, even if others have one, because a false alarm is worse here than a missed name.
