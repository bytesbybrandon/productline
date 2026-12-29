# Feature Specification: what a phone sees first

**Branch**: `feat/phone-first-view` | **Created**: 2026-12-28 | **Status**: Approved on 2026-12-28 from its pictures, and built

**Input**: the first view of frontline and archline on a phone, at 390 and 320 pixels.
frontline's page began with four rows of controls and, at 320 pixels, a list of tabs that filled the rest of the screen.
archline's drawing showed one box and a half of three, with its controls and its legend over it.

The [pictures](pictures/) show each view before and after.

## archline's drawing

productline's Architecture side uses the same drawing, so all of this is true there too.

- **FR-001**: On a canvas narrower than 480 pixels, a drawing in which no box has been moved MUST go from the top down, in the order it has from left to right on a wider one, with at most two boxes beside each other.
- **FR-002**: Such a drawing MUST fit the width at 390 and at 320 pixels, so that it scrolls in one direction only.
- **FR-003**: A line between two boxes with others between them MUST go around those on one side.
  Straight on, it would run behind them and look like a line of theirs.
- **FR-004**: The legend MUST be one row above the drawing, and in a drawing that fits the screen neither the legend nor the controls lie over a box.
  A taller one scrolls under the controls, with room below its last box.
- **FR-005**: In such a drawing no box can be moved.
  Snap and Auto-layout, which are for moved boxes, are not shown, and the drawing's name for screen readers does not offer to move one.
  Selecting a box works as before, with a finger, a mouse, a pen and the keyboard.
- **FR-006**: A drawing in which a box has been moved MUST keep the direction from left to right on a phone, with every control it has today.
  The places were chosen for that direction.
  Its boxes can still be moved there.
  Auto-layout clears the places, and then the drawing goes from the top down.

## frontline's page

All of this is for a window of at most 44rem (704 pixels), unless it says otherwise.

- **FR-007**: The header MUST be two rows for the wireframe: the logo, Docs and the model; then the model pane's button, the level and Play.
  At 320 pixels the word "frontline" leaves the logo, and Play stands in the first row.
- **FR-008**: The header's rows MUST NOT depend on where the model pane's button stands in it, because productline and frontline are to have that button first.
- **FR-009**: Play MUST show its short name, "Play" or "No flow", and keep its whole name, such as "Play BorrowTool", for screen readers.
- **FR-010**: The tabs MUST be one row that scrolls sideways and fades at its end.
  The chosen tab, and one reached with the keyboard, MUST be wholly in view.
- **FR-011**: The header's controls MUST be at least 40 pixels high.

## Measured

In Chromium with a phone's settings, 844 pixels high, in archline's new design and frontline's starting example.

| | Before | After |
|---|---|---|
| frontline, where the first screen starts, 390 pixels wide | 564 | 314 |
| the same, 320 pixels wide | 742 | 314 |
| the same in the full design, 390 and 320 pixels wide | 617 and 805 | 360 and 360 |
| frontline's header, 390 pixels wide | 223 high | 104 high |
| one screen opened, 390 pixels wide | 579 | 329 |
| archline's three boxes, 390 pixels wide | one and a half in view | all, at 122% |
| 19 boxes (twitter-pure as microservices), 390 pixels wide | 1304 wide, scrolls sideways | scrolls down only, 1152 high |

## Known limits

- In a large drawing, a line from a box on one side to a box on the other can still touch a box between them.
  In the app's three examples, as a monolith and as microservices, that happens in 5 places on a phone, and in about 50 from left to right.
- With 19 boxes the lines beside the drawing are close together.
- The first time Architecture opens on a phone, the design panel lies over the drawing, as before.
- In the full design, frontline's header is three rows.

## What changes

- `products/productline/app/src/lib/layout.ts` and `components/archline/DiagramCanvas.tsx`: the direction, the lines and the legend.
- `styles/frontline.css` and `styles/frontline-parts.css`: the header and the tabs.
- `test/layout.test.ts`, `e2e/phone-drawing.spec.ts` and `e2e-frontline/phone.spec.ts`.
- One item in archline's docs page "Reading the diagram", and that page's two stored pictures.
- The stored pictures of ten workspace scenes on a phone.
  Five of them were compared with Dyad's on a phone too and no longer are, as [spec 010](../../products/archline/specs/010-archline-ui/spec.md) lists.

## Out of scope

- Moving boxes in the drawing from the top down.
- A drawing with moved boxes that fits a phone.
- The rows above productline's drawing, which are another pull request's.

## Decided

By the owner, from the pictures:

1. **No moving of boxes in the phone's drawing?** Yes.
2. **Do drawings with moved boxes keep today's direction?** Yes.
