# Feature Specification: a boundary's box holds only what belongs to the boundary

**Branch**: `docs/eventline-boundary-parts` | **Created**: 2026-12-27 | **Status**: Waiting for approval; nothing is built

**Input**: [Issue 395](https://github.com/bytesbybrandon/productline/issues/395): on the event model board, a boundary's dashed box runs from its first card to its last, and holds whatever is drawn between them.
It follows [spec 087](../087-eventline-board-order/spec.md), which set the order of the columns.

## The problem

`gridOf` in `products/eventline/lib/diagram/geometry.js` makes one box per boundary, from its first column to its last.
In the 38 different models of the repository, 34 of 144 boundary boxes, in 17 models, hold something that is not theirs.
The board then says something that the model does not.

## Part 1: split the box

> A boundary gets one box for each run of columns with its cards.
> A run ends where a box that is not the boundary's would be inside.

- A read model is not part of a boundary, so it ends the run.
- A processor above the box ends nothing, because it is not inside.
- A repeat of the boundary's own command or event does not end a run either.
- All parts have the same height and look, and each carries the boundary's name.
- When there is more than one part, the name says which: `Tool(toolId) · 2 of 7`.
- The Mermaid and DOT exports have no boundary boxes, and do not change.

After this, no box in any of the 38 models holds something foreign.

## Part 2: keep a boundary's cards together

Fewer parts need another order of the columns.
Every version below keeps the rules of spec 087: no arrow runs backward, and there are as many repeats as today.

- **A. Split only.** The order stays as it is.
- **B. Gentle order.** The boundary's next card moves up to the ones before it when nothing between them comes from those cards.
  What a command causes is not moved away from it.
- **C. Full order.** The next card moves up whenever it does not need what lies between.
  The read models and processors of the first card then come after the boundary's last card.

| All 38 models | Today | A | B | C |
|---|---|---|---|---|
| Boxes that hold something foreign | 34 | 0 | 0 | 0 |
| Boxes drawn for the 144 boundaries | 144 | 208 | 206 | 157 |
| Columns that arrows cross, in total | 8,119 | 8,119 | 8,117 | 10,556 |
| The same without the two large test models | 635 | 635 | 633 | 713 |
| Repeats | 15 | 15 | 15 | 15 |
| Existing order tests that fail | | 0 | 0 | 3 |

| Parts of the split boundary | A | B | C |
|---|---|---|---|
| The issue's example, `Request` | 2 | 1 | 1 |
| `billing`, `Invoice` | 2 | 2 | 1 |
| `twitter-pure`, `TweetFeed` | 3 | 3 | 1 |
| `tool-library`, `Tool` | 7 | 6 | 5 |

**What C gives up.**
Three tests in `test/diagram.test.js` state that a read model comes between the command that feeds it and the next command, and that a processor comes in the column after its event.
C breaks both statements, for example in `twitter-pure`, where `notification-worker` goes from one column after `tweet-liked` to three.
In frontline's `flows` fixture, C makes one box of three, and its arrows cross 77 columns instead of 37.

### Pictures

Each picture shows today's board, then A, B and C.

**The issue's example**: [light](pictures/issue-light.png), [dark](pictures/issue-dark.png)

![The issue's example: today, A, B and C](pictures/issue-light.png)

**`billing`**: [light](pictures/billing-light.png), [dark](pictures/billing-dark.png)

![billing: today, A, B and C](pictures/billing-light.png)

**`twitter-pure`**: [light](pictures/twitter-pure-light.png), [dark](pictures/twitter-pure-dark.png)

![twitter-pure: today, A, B and C](pictures/twitter-pure-light.png)

**`tool-library`, frontline's fixture: the hardest case**: [light](pictures/tool-library-light.png), [dark](pictures/tool-library-dark.png)

![tool-library, frontline's fixture: the hardest case: today, A, B and C](pictures/tool-library-light.png)

### Drawing time

Each part has a name to place, and `placeLabels` in `geometry.js` looks for a free place for it.
For each name it collects and sorts everything in that row of the whole board, twice, and in `model-30k` the board is 35,000 pixels wide.
The split alone therefore made A and B slower: `model-30k` went from 18 to 33 ms, and the 130 kB model from 120 to 210 ms.

A name only needs what is near it.
With the obstacles also indexed by their horizontal place, `blockers` looks only at the stretch that the name can reach, and further only when there is no room.
No drawing changes: 472 drawings of A, B and C each (58 files and the large fixture, every rule set, loose ends shown and hidden) are the same to the byte with and without it.

Medians for parse and draw, in two rounds of alternating runs, with that lookup in A, B and C:

| Model | Today | A | B | C |
|---|---|---|---|---|
| `twitter-pure`, 2 kB | 1.02 and 1.12 ms | 1.00 and 1.16 ms | 1.08 and 1.22 ms | 1.08 and 1.14 ms |
| `model-30k`, 30 kB | 16.96 and 17.70 ms | 12.19 and 12.87 ms | 12.35 and 13.01 ms | 9.67 and 10.20 ms |
| the large fixture, 72 kB | 64.51 and 71.29 ms | 26.34 and 27.44 ms | 27.27 and 27.69 ms | 26.69 and 27.11 ms |
| the benchmark's 50x model, 121 kB | 128.08 and 121.54 ms | 72.98 and 70.70 ms | 70.50 and 71.11 ms | 58.89 and 57.12 ms |

The budget is 50 ms at 30 kB and 250 ms at 130 kB.

## Requirements

- **FR-001**: No boundary box MUST hold a box that is neither its own nor a repeat of its own. A test MUST check this over every model in the repository, on the drawn rectangles.
- **FR-002**: Each part MUST carry the boundary's name, and its number when there is more than one.
- **FR-003**: The parts MUST share the boundary's `data-id`. The element's `id` and its link badges MUST be on the first part only, so that an `id` stays unique and a link is shown once.
- **FR-004**: A link or a name that leads to a boundary MUST scroll to its first part and flash every part, on eventline's site and in productline's app. Both flash only the first today. Approved on 2026-12-27.
- **FR-005**: A boundary whose box holds nothing foreign today MUST keep one box.
- **FR-006**: The order MUST keep every requirement of spec 087.
- **FR-007**: Changed functions MUST stay within the P0 limits, with the benchmark before and after in the pull request.
- **FR-008**: The test of issue 133 expects one arrow that cannot avoid crossing a box. With the split that arrow finds a free way, so the test MUST expect none. Approved on 2026-12-27.
- **FR-009**: A label MUST look only at the obstacles near it, as described under Drawing time, and no drawing may change by it.

## Questions

- **Q1. Which order: A, B or C?**
  **Recommendation**: B.
  It solves the issue's example, and what a command causes is not moved away from it, which is how an event model is read.
  It saves little elsewhere: 2 of the 64 extra parts.
  C is the calmer picture and saves 51 of them; choosing it means giving up the rule that the three tests state.
- **Q2. How do the parts show that they are one?**
  **Recommendation**: the same name and `2 of 7` on each.
  It also works in a printed or exported picture.
- **Q3. Should pointing at one part light the others?**
  **Recommendation**: no. Approved on 2026-12-27.
  Pointing at a boundary does nothing today, and the number already tells it.
- **Q4. Is a boundary with many parts acceptable?**
  **Recommendation**: yes.
  `tool-library` really does go back and forth between the boundary and its read models.

## Out of scope

- The look of a boundary's box, and the diagrams other than the board.
- The versions of `eventline-axi` that archline, frontline and productline's app pin.

## How this was checked

A throwaway prototype, outside the repository, drew every number and picture here.
The table's rules were checked on each model as a whole, under the `core` rule set.
The order and the contents of the boxes were not checked under other rule sets, on boards of a single context, or on models made of a folder, and the browser suites did not run.
