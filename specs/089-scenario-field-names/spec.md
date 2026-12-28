# Feature Specification: a scenario's field and argument names are checked

**Branch**: `feat/scenario-unknown-field` | **Created**: 2026-12-27 | **Status**: Waiting for an answer to the questions at the end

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

**A command** has its parameters, the arguments of its `in Boundary(...)`, and its `@dedupe` and `@correlate` keys.
Those are the names that `unsourced-tag-query` already takes as the command's own.
When one actor's command is written in several blocks, the names of all of them count.

## When the check is silent

- **FR-006**: It MUST be silent for an event whose fields the model does not fully state.
  That is an event with no declared field list that is only read, or that at least one place records with no list, as in `[tool-added]`.
  An empty list, `tool-added {}`, does state that there are no fields.
- **FR-007**: It MUST be silent for an event the model does not have, and for a `when` that names another command.
  `scenario-unknown-event` and `scenario-steps` report those, and one mistake gets one finding.
- **FR-008**: It MUST be silent for an argument with no name, as in `when go(1)`.

What it misses, then: a misspelled name in a policy's trigger counts as stated, so the same mistake in a scenario passes.

## The message

> Scenario "A tool is added" names "prise", which event "tool-added" does not have; did you mean "price"?

- **FR-009**: "Did you mean" MUST use the kernel's `nearest`, as the unknown annotation and flow step do: at most two letters changed, added or removed.
- **FR-010**: It MUST NOT suggest anything for a name of three letters or fewer, since two changes turn `to` into `id`.
- **FR-011**: With no near name, the message MUST list the names there are (question 1).

None of the three names in the issue (`title`, `titel` and `label`, each for `name`) is near enough for a suggestion.
With FR-011 the message for the first is: names "title", which event "tool-added" does not have; it has "toolId", "name".

## What a trial found

A trial version ran in a scratch copy; nothing in the repository is changed yet.

- **The issue's model**: three warnings, one for each wrong name.
- **The repository's own models**: no finding in 82, which are every `.dsl` file and every `eventline` block in the Markdown files.
  Only 4 of them have scenarios written as steps, 9 in all, so this says little about false alarms.
- **Edge cases**: 19 small models, covering the declarations, silent cases and names above, behaved as this spec says.
  The trial has no list of names yet (FR-011).
- **Existing tests**: four fail with the trial, each because of something the finished change would update or the scratch copy lacks: the pinned list of rules, `docs/RULES.md`, the browser bundle, and a test that needs git.

## Cost

The check does nothing when the model has no scenario written as steps.
Otherwise it goes once over the recordings and once over the steps, so its work grows with the size of the model.

Measured on copies of the app's `tool-library.dsl`, median of 60 runs, in milliseconds:

| Model | Step scenarios | Parse | Whole check | This rule |
|---|---|---|---|---|
| 6 kB | 3 | 0.62 | 0.14 | 0.01 |
| 30 kB | 15 | 1.82 | 0.40 | 0.04 |
| 59 kB | 30 | 2.78 | 0.58 | 0.09 |
| 294 kB | 150 | 15.01 | 4.70 | 0.57 |

The P0 budget is 50 ms at 30 kB for parse, check and board together.
`site/eventline.js` grows by about 0.4 kB, from 55,934 to 56,321 bytes compressed; its limit is 62,500.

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

## Questions

1. **With no near name, list the names there are?** Recommended: yes. The issue's own three names get no suggestion, so without the list the message does not help with them.
2. **The rule as the table states it**: `scenario-unknown-field`, `warn`, in the core? Recommended: yes.
3. **Silent when one recording has no field list, even if others have one?** Recommended: yes, because a false alarm is worse here than a missed name.
