# Feature Specification: "Someone renamed it", and the catalogue as cards

**Branch**: `feat/tool-library-values` | **Created**: 2026-12-27 | **Status**: Decided: the sheet is not built, for good; the cards are in the example

**Input**: One sheet on the wall of the landing mock shows a button that has the old name of a renamed command.
frontline's landing page shows a leftover refusal message there instead.
The question is whether frontline can do what the mock shows.

## The answer

It can't, because the situation can't be in a model today.
A button on a screen has no name of its own: it is drawn from the command, so it changes with the command.
So the sheet stays out for good, and nothing is built for it.

## What the mock shows

> **renewLoan is not in the model.** Someone renamed it, and MyLoansPage still has the old button.
> Only the old button goes: renewLoan is now extendLoan.

The mock's docs page gives the source of the old button: "a saved layout still has the old button".
The mock has no such file either.
The old name, the screen and the new name are typed by hand in `models.js`, as `stale: [{ screen: 'MyLoansPage', part: 'MyLoans', name: 'renewLoan', now: 'extendLoan' }]`.
The mock's own model, `tool-library.dsl`, never says `renewLoan`.

## What can still have an old name

A screen exists because a command or read model names it: `@trigger(type=ui, name="LoanPage", part="Extend form")` stands under `extendLoan` itself.
The messages, the empty text and the layout facts stand there too, so all of them move with the element when its name changes.

The names below stand somewhere else.
Each row was tried on a copy of the app's `tool-library.dsl`, with only the definition renamed and, where the example lacks it, the annotation added first.

| Renamed | Where the old name stays | What is reported today | On the screen |
|---|---|---|---|
| A command or read model | a step of a `flow` | eventline's error `flow-step`; Play says the stop has no screen | Nothing old: the part has the new name |
| A command | `when` in its scenarios | eventline's warning `scenario-steps` | Nothing old |
| A read model | `from [...]` of a command | eventline's warning `from-facts` | Nothing old |
| A screen | `@front.opens("ToolPage")` | frontline's check 5, `stale-front-fact` | The rows have no link |
| A screen, on one of its parts only | the `@trigger` lines of its other parts | Nothing says "renamed"; the model now states two screens | Two screens, both as the model states them |
| A parameter | `@front.session(...)` | frontline's check 5 | The person is asked to type it in |
| A refusal code | `@front.message(CODE="text")` | frontline's check 5; this is the sheet on the page today | The new code has red film where its message goes, as check 3 also says |

One case does leave an old button: someone writes `extendLoan` as a new command and leaves the whole `renewLoan` command, with its `@trigger`, in the model.
Then the model does have `renewLoan`, and the button is right.
frontline can't call it old without a guess.

A part's label, such as `part="Renew button"`, can also keep an old word.
It is free text for people, so no tool can say that it is wrong.

## Rename or deletion

The model text is one state, with no history.
Take a flow step that says `reserveTool` where the model has `bookTool`: the same text results from a rename, and from deleting one command and writing another.
So "Someone renamed it" and "renewLoan is now extendLoan" are not facts that frontline can have.

eventline adds "did you mean ...?" to an unknown flow step when a name is close enough.
It suggests `extendLoans` for `extendLoan`, and nothing for the mock's own pair, `renewLoan` and `extendLoan`.
That is a guess from spelling, and it is worded as a question.

## Finding, correction and count

None is added.
eventline already reports every old name of a command or read model in the table, and frontline prints those findings under its own.
A sixth check would report the same line twice, and 18 of 23 would become a lower score for a problem that is no gap in a screen.

## If the `.front` file is built

The owner decided on 2026-12-25 (decisions 2 and 5 in [the contract](../068-frontline/contract.md)) that frontline's facts may live in a `.front` file beside the model, keyed by element name.
That file is not built.
With it, a rename in the model would leave the old name in the file, and check 5 is already meant to report that.
A sheet for it could then say, truthfully:

- **Finding**: "renewLoan is not in the model. tool-library.front still has a layout for it."
- **Correction**: take the leftover lines out, or have the person pick the element they belong to now; frontline does not pick.
- **Count**: as check 5 counts today; a leftover adds one failed check, and a name that is found adds none.

Even then there would be no old button on the screen, because parts are drawn only from the model.
That belongs in the spec of the `.front` file, and is no reason to build the file.

## The catalogue as cards

The mock's cards are made by hand, and the fact that decides it exists in the language today.
The mock gets them from `layout: 'cards'` and `opens: 'ToolPage'` in `models.js`; its `tool-library.dsl` says neither.
`returns=list` does not decide it: it says that there are rows, and frontline draws rows as a table unless the model says otherwise.
What decides it is `@front.cards` on the read model, and `@front.opens("ToolPage")` makes each card a link to that screen; both are in frontline since [spec 080](../080-frontline-flow-design/spec.md).
The app's example had neither line, so its catalogue was a table.
It now has `@front.cards @front.opens("ToolPage")` on `ToolCatalogue`, which draws the three tools as cards whose names open the tool's page.
The checks (18 of 23), the gaps and the wireframes stay the same.
ToolPage leaves the design's navigation bar, because people now reach it from a card.

## Out of scope

- A history of the model, or a comparison of two versions of it.
- A rename command in the editor that changes every place at once.

## Decisions

1. **The sheet**: "Someone renamed it" is left out for good, and the leftover message keeps its place on the wall.
2. **The cards**: the example's catalogue has `@front.cards @front.opens("ToolPage")`.
