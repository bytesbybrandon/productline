// Issue 516: signs at the canvas's edges for the boxes out of view.
import { test } from "node:test";
import assert from "node:assert/strict";
import { hiddenBoxes, wayTo } from "../src/lib/edge-signs.ts";
import { NODE_H, NODE_W } from "../src/lib/layout.ts";

const view = { x: 0, y: 0, w: 1000, h: 600 };
const count = (...boxes: { x: number; y: number }[]) => Object.fromEntries(Object.entries(hiddenBoxes(boxes, view)).map(([s, b]) => [s, b.length]).filter(([, n]) => n));

test("a box counts when more than half of it is out of view, once, on the nearest side it is past", () => {
  assert.deepEqual(count({ x: 100, y: 100 }), {});
  assert.deepEqual(count({ x: 1000 - NODE_W / 2, y: 100 }), {});
  assert.deepEqual(count({ x: 1001 - NODE_W / 2, y: 100 }), { right: 1 });
  assert.deepEqual(count({ x: -300, y: 100 }, { x: 100, y: -300 }, { x: 100, y: 900 }), { above: 1, left: 1, below: 1 });
  // Past the corner: 40% beyond each edge hides 64% of the box, though its middle is in view.
  assert.deepEqual(count({ x: 1000 - NODE_W * 0.6, y: 600 - NODE_H * 0.6 }), { below: 1 });
  assert.deepEqual(count({ x: 1500, y: 580 }), { below: 1 });
});

test("a press shows all of a side's boxes, or from the nearest on where they don't fit", () => {
  const after = (side: "above" | "left" | "right" | "below", boxes: { x: number; y: number }[]) => {
    const way = wayTo(side, boxes, view);
    const now = { ...view, x: view.x + way.x, y: view.y + way.y };
    return boxes.map(({ x, y }) => x >= now.x && x + NODE_W <= now.x + now.w && y >= now.y && y + NODE_H <= now.y + now.h);
  };
  assert.deepEqual(after("right", [{ x: 1100, y: 100 }, { x: 1400, y: 300 }]), [true, true]);
  assert.deepEqual(after("right", [{ x: 1100, y: 100 }, { x: 3000, y: 100 }]), [true, false]);
  assert.deepEqual(after("left", [{ x: -3000, y: 100 }, { x: -300, y: 100 }]), [false, true]);
  assert.deepEqual(after("above", [{ x: 100, y: -3000 }, { x: 100, y: -300 }]), [false, true]);
  // Off to the other axis as well, and too far apart there: the nearest still comes into view.
  assert.deepEqual(after("below", [{ x: 1500, y: 610 }, { x: -900, y: 700 }]), [true, false]);
  // Nothing moves on an axis that already shows them.
  assert.equal(wayTo("right", [{ x: 1100, y: 100 }], view).y, 0);
});
