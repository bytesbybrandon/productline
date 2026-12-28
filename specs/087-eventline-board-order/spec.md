# Feature Specification: the board's order in time, and repeats only after their original

**Branch**: `feat/eventline-board-order` | **Created**: 2026-12-27 | **Status**: Approved on 2026-12-27, with every recommendation under Decisions

**Input**: [Issue 369](https://github.com/bytesbybrandon/productline/issues/369): the event model board draws more repeats than it needs, and draws some of them left of the box they repeat.
It follows [spec 017](../017-board-repeats/spec.md), which introduced repeats.

## The cause

All of it is in `products/eventline/lib/diagram/board.js`.

1. **The order looks at commands only.**
   `orderCommands` sorts commands by the events and read models they use, and counts only events that commands record.
   Policies are placed last, each beside what it reads, and a timer at the end of the board.
   An event that a policy records therefore comes after the commands that use it.
2. **A read model waits for its last event.**
   `placeViews` puts it right of the latest event that feeds it, also when that event comes from a command that reads the same read model.
3. **Two kinds of repeat are put on the left.**
   When an arrow runs backward into a command or a read model, `sideOf` answers `in`, and the source is repeated just left of the target.
   The original is further right, so the repeat always comes first.
4. **A stated arrow is missing.**
   `placeViews` runs before the policies, so an event that only a policy records has no box yet and gets no arrow into its read model.
   In the issue's model, `payment-queued` feeds `Payments`, and the board draws no arrow between them.

## The rule

> Before a box is drawn, draw what it uses.
> A loop is cut at the arrow that comes back to a box already being drawn, and the box that arrow points to is repeated after its source.

It is one step between `placeDecides` and `placeRepeats`, and it changes three things:

- **Order.** Go through the boxes in today's order, and place what each one uses first, as `orderCommands` already does for commands.
  A command, its actors and the events under it move as one.
  An event waits for its first recorder only: the command it hangs under, else the first policy that records it.
  A later recorder orders nothing, and gets a repeat of the event beside it, as today.
- **Side.** A backward arrow always repeats its target, right of its source.
  `sideOf` loses its `in` answer.
- **Arrows.** A read model gets its arrow from every event box that feeds it, after the policies are placed.

Three things follow without further code:

- A repeat is never left of its original, because an arrow runs backward only when its source is right of its target.
- A model without a loop, where each event is recorded in one place, has no repeat.
- A board on which every arrow already runs forward keeps its order.

The first prototype let every recorder order its event.
Two commands that record the same event showed why that is wrong: when the second one also reads what the first records, the second was drawn first, and a command came before the event it reads.

## What it does to the models

Measured on the 57 `.dsl` files in the repository, copies included, under the `core` rule set.

| | Today | With the rule |
|---|---|---|
| Repeats | 54 | 17 |
| Repeats left of their original | 12 | 0 |

The issue's model is not in those files.
It goes from 3 repeats, 2 of them on the left, to 2 on the right, in exactly the order the issue expects.

| Model | Repeats | What moves |
|---|---|---|
| `billing`, `payment-webhook`, `swipe-right`, `swipe-right-pair-stream`, `twitter-pure`, `username` (eventline's examples) | 0 → 0 | nothing |
| `rate-limiter` (eventline's example) | 1 → 1 | nothing: its repeat is already on the right |
| `payment-webhook` (archline's version) | 2 → 2 | both repeats go from the left to the right |
| `tinder` | 1 → 1 | the repeat goes from the left to the right |
| `tool-library` (frontline's fixture) | 2 → 2 | `reserveTool` comes before `handOverTool`, which hands over what was reserved; both repeats go from the left to the right, and one of them is now the command `reserveTool` |
| `tool-library` (frontline's example) | 1 → 1 | the repeat goes from the left to the right |
| `shop`, `forms`, `flows/billing` (fixtures) | 1 → 0 each | |
| `every-place` (fixture) | 7 → 3 | |
| `flows` (frontline's fixture) | 0 → 0 | one missing arrow is drawn, and its boxes are ordered by it |
| `model-30k`, `model-large` (test models) | 24 → 0, 6 → 0 | |

- Every other file keeps its board exactly.
- An exact search over every loop finds that 12 repeats is the fewest possible, against the rule's 17.
  Four of the five extra are the one in `rate-limiter`, which is in the repository four times (see Q2), and one is in `every-place`.
- On these files' 76 boards of a single context, and on whole boards under the `eventmodeling` rule set too, no arrow runs backward and no repeat is left of its original.
- The Mermaid and DOT exports change for two models only, the issue's and `flows`, each by its missing arrow.

### What it costs

- **Longer arrows.** A box that used to be repeated beside its use is now drawn once, further away.
  In `model-30k` the arrows cross 3,631 columns in total instead of 1,258.
- **Wider brackets.** A command that a policy needs early is drawn away from the other commands of its boundary, so the bracket spans what lies between.
  In `model-large` no two of the 60 brackets shared a column before, and 111 pairs do now.
  In `model-30k` 234 pairs did before, and 234 do now.
  The number of such pairs changes in no other file.
- **Drawing time.** Medians of 60 alternating runs, in two rounds:

| Model | Layout | Parse and draw |
|---|---|---|
| `twitter-pure`, 2 kB | 0.20 → 0.24 and 0.16 → 0.19 ms | 1.13 → 1.18 and 0.97 → 0.96 ms |
| `model-30k`, 30 kB | 1.86 → 1.77 and 1.52 → 1.67 ms | 22.50 → 21.12 and 18.32 → 18.21 ms |
| the large fixture, 72 kB | 5.00 → 5.26 and 4.11 → 4.99 ms | 66.92 → 72.72 and 58.86 → 63.06 ms |

  With the new order alone, the large fixture took 84.01 and 73.53 ms.
  Most of that was in placing the arrows' labels, where `blockers` collected and sorted every obstacle in a band, also those left of where the label may start.
  It now skips those, which changes no drawing.
  All stay inside the budgets of [PERFORMANCE-STANDARDS.md](../../products/eventline/PERFORMANCE-STANDARDS.md): 50 ms at 30 kB and 250 ms at 130 kB.
- **Bundle.** `site/eventline.js` grows from 55,679 to 55,934 bytes gzip, under its limit of 62,500.

## Requirements

- **FR-001**: The first recorder of an event MUST be drawn before what uses the event, and what a box reads before that box, unless they are in a loop. This includes policies that start on a timer or on `from [...]`. A test MUST check this order itself, not only that no arrow runs backward, which repeats make true for any order.
- **FR-002**: A repeat MUST be right of its original, on every board and under every rule set.
- **FR-003**: A model without a loop, where each event is recorded in one place, MUST have no repeats. A second recorder of an event MUST NOT be moved before the first.
- **FR-004**: A board without a repeat MUST stay as it is, unless one of its arrows was missing (FR-005).
- **FR-005**: A read model MUST have an arrow from each event box that feeds it, whoever records the event.
- **FR-006**: The issue's model MUST be drawn in the issue's expected order, with one repeat of `Payees` and one of `Payments`.
- **FR-007**: The new step MUST be linear in boxes and arrows, apart from sorting what each box uses, keep each function within the P0 limits (CC 8, CRAP 10), and carry budget blocks. The benchmark before and after goes in the pull request; its `large` row is the one with repeats.
- **FR-008**: The recorded diagrams MUST be recorded again only where the table above says so, and the pull request lists each difference.
- **FR-009**: `docs/ARCHITECTURE.md` and `EVENTLINE-AXI.md` MUST state the new rule, and the tests of spec 017 that expect a repeat on the left MUST expect it on the right.

## Decisions

Every recommendation below was approved on 2026-12-27.

- **Q1. Which box is repeated when a command reads something that comes later?**
  The issue says that the first place a box is needed gets the original, and any later place gets the repeat.
  Read literally, an event that a command reads before it is recorded would have its original beside the reader, and a repeat under the command that records it.
  The rule keeps the event with its recorder and repeats the reading command after the event, as `reserveTool` in `tool-library`.
  **Recommendation**: repeat the command. It is one rule for every arrow, and an event stays with the command that records it.
- **Q2. May a second recorder of an event keep its repeat, although another order would save it?**
  In `rate-limiter`, `makeRequest` records `request-logged`, and so does a fallback automation.
  Putting the automation first saves the repeat, and then the fallback path comes before the main one.
  The issue asks for the fewest repeats, so this departs from it.
  **Recommendation**: keep the repeat. The board stays as it is, and the repeat is on the right.
- **Q3. Are longer arrows acceptable in large models?**
  **Recommendation**: yes. The issue asks for it, and a large model is mostly read one context at a time.
- **Q4. Does a `flow` break ties?**
  Tried on every model, by placing each flow's steps first: it changes the board of 6 files and of the issue's model, saves one repeat in all, and in `flows` nearly doubles the length of the arrows (37 to 69 columns). A weaker tie-break was not tried.
  **Recommendation**: no. A flow is one story through the model, and the board keeps the written order.
- **Q5. Must the number of repeats be the fewest possible?**
  An exact search grows exponentially with the size of a loop.
  **Recommendation**: no. Apart from Q2, the rule is one repeat above the fewest over all 57 files.
- **Q6. Does the missing arrow belong in this change?**
  The issue says that recorded diagrams change only in order, and this adds an arrow in two models.
  **Recommendation**: yes. The expected order depends on that arrow, and the board must draw what the model states.

## Out of scope

- The look of a repeat, and the diagrams other than the board.
- The versions of `eventline-axi` that archline, frontline and productline's app pin: their boards change when they take the release that holds this.
