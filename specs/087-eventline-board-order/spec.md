# Feature Specification: the board's order in time, and repeats only after their original

**Branch**: `docs/eventline-order-369` | **Created**: 2026-12-27 | **Status**: Draft, waits for answers to the open questions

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
- **Side.** A backward arrow always repeats its target, right of its source.
  `sideOf` loses its `in` answer.
- **Arrows.** A read model gets its arrow from every event box that feeds it, after the policies are placed.

Three things follow without further code:

- A repeat is never left of its original, because an arrow runs backward only when its source is right of its target.
- A model without a loop has no repeat.
- A board on which every arrow already runs forward keeps its order.

## What it does to the models

Measured with a prototype outside the repository, on the 57 `.dsl` files in the repository, copies included, under the `core` rule set.

| | Today | With the rule |
|---|---|---|
| Repeats | 54 | 13 |
| Repeats left of their original | 12 | 0 |

The issue's model is not in those files.
It goes from 3 repeats, 2 of them on the left, to 2 on the right, in exactly the order the issue expects.

| Model | Repeats | What moves |
|---|---|---|
| `billing`, `payment-webhook`, `swipe-right`, `swipe-right-pair-stream`, `twitter-pure`, `username` (eventline's examples) | 0 → 0 | nothing |
| `rate-limiter` (eventline's example) | 1 → 0 | the automation that also records `request-logged` comes before `makeRequest` |
| `payment-webhook` (archline's version) | 2 → 2 | both repeats go from the left to the right |
| `tinder` | 1 → 1 | the repeat goes from the left to the right |
| `tool-library` (frontline's fixture) | 2 → 2 | both repeats go from the left to the right |
| `tool-library` (frontline's example) | 1 → 1 | the repeat goes from the left to the right |
| `shop`, `forms`, `flows/billing` (fixtures) | 1 → 0 each | |
| `every-place` (fixture) | 7 → 3 | |
| `flows` (frontline's fixture) | 0 → 0 | one missing arrow is drawn, and its boxes are ordered by it |
| `model-30k`, `model-large` (test models) | 24 → 0, 6 → 0 | |

- An exact search over every loop finds that 12 repeats is the fewest possible, against the rule's 13.
  The one extra is in `every-place`.
- On these files' 76 boards of a single context, and on whole boards under the `eventmodeling` rule set too, no arrow runs backward and no repeat is left of its original.
- The Mermaid and DOT exports change for two models only, the issue's and `flows`, each by its missing arrow.

### What it costs

- **Longer arrows.** A box that used to be repeated beside its use is now drawn once, further away.
  In `model-30k` the arrows cross 3,631 columns in total instead of 1,258.
- **Drawing time.** Medians of 60 alternating runs:

| Model | Layout | Parse and draw |
|---|---|---|
| `twitter-pure`, 2 kB | 0.12 → 0.15 ms | 0.59 → 0.64 ms |
| `model-30k`, 30 kB | 1.47 → 1.49 ms | 18.75 → 20.55 ms |
| the large fixture, 72 kB | 4.67 → 5.38 ms | 60.79 → 76.52 ms |

  The added time is mostly in routing the longer arrows.
  All stay inside the budgets of [PERFORMANCE-STANDARDS.md](../../products/eventline/PERFORMANCE-STANDARDS.md): 50 ms at 30 kB and 250 ms at 130 kB.
  In two runs of `scripts/bench.js`, the rows from 1x to 50x stay within its noise, because copies of `twitter-pure` have no repeats, and the board of the `large` row goes from 60 to 68 ms to 74 ms.

## Requirements

- **FR-001**: What records an event MUST be drawn before what uses it, and what a box reads before that box, unless they are in a loop. This includes policies that start on a timer or on `from [...]`.
- **FR-002**: A repeat MUST be right of its original, on every board and under every rule set.
- **FR-003**: A model without a loop MUST have no repeats.
- **FR-004**: A board without a repeat MUST stay as it is, unless one of its arrows was missing (FR-005).
- **FR-005**: A read model MUST have an arrow from each event box that feeds it, whoever records the event.
- **FR-006**: The issue's model MUST be drawn in the issue's expected order, with one repeat of `Payees` and one of `Payments`.
- **FR-007**: The new step MUST be linear in boxes and arrows, apart from sorting what each box uses, and carry its budget block. The benchmark before and after goes in the pull request; its `large` row is the one with repeats.
- **FR-008**: The recorded diagrams MUST be recorded again only where the table above says so, and the pull request lists each difference.
- **FR-009**: `docs/ARCHITECTURE.md` and `EVENTLINE-AXI.md` MUST state the new rule, and the tests of spec 017 that expect a repeat on the left MUST expect it on the right.

## Open questions

- **Q1. Which box is repeated when a command reads something that comes later?**
  Spec 017 repeats what is read, left of the command.
  To keep repeats on the right, either the command is repeated after what it reads, or the left box is called the original and the later one the repeat.
  With the second, an event's original would stand apart from the command that records it.
  **Recommendation**: repeat the command. It is one rule for every arrow.
- **Q2. Is it right that a second recorder of an event also comes first?**
  In `rate-limiter`, `makeRequest` records `request-logged`, and so does a fallback automation.
  The rule puts the automation first and saves the repeat, but a reader may expect the main path first.
  **Recommendation**: yes, because the issue asks for the fewest repeats and the model does not say which path is the main one. This is the change people will notice most, so the owner should see its picture.
- **Q3. Are longer arrows acceptable in large models?**
  **Recommendation**: yes. The issue asks for it, and a large model is mostly read one context at a time.
- **Q4. Does a `flow` break ties?**
  Tried on every model: it changes the board of 6 files and of the issue's model, saves one repeat in all, and in `flows` nearly doubles the length of the arrows (37 to 69 columns).
  **Recommendation**: no. A flow is one story through the model, and the board keeps the written order.
- **Q5. Must the number of repeats be the fewest possible?**
  An exact search grows exponentially with the size of a loop.
  **Recommendation**: no. The rule is one repeat above the fewest over all 57 files.
- **Q6. Does the missing arrow belong in this change?**
  The issue says that recorded diagrams change only in order, and this adds an arrow in two models.
  **Recommendation**: yes. The expected order depends on that arrow, and the board must draw what the model states.

## Out of scope

- The look of a repeat, and the diagrams other than the board.
- The versions of `eventline-axi` that archline, frontline and productline's app pin: their boards change when they take the release that holds this.
