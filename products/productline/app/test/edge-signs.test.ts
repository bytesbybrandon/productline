// Issue 516: signs at the canvas's edges for the boxes out of view.
import { test } from "node:test";
import assert from "node:assert/strict";
import { clearest, hiddenBoxes, wayTo } from "../src/lib/edge-signs.ts";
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

test("on a phone the boxes brought into view stand clear of the sign on the opposite side, if there is room", () => {
  const top = (side: "above" | "below", boxes: { x: number; y: number }[], clear: number) => view.y + wayTo(side, boxes, view, clear).y;
  const group = [{ x: 0, y: 700 }, { x: 0, y: 700 + 600 - NODE_H - 60 }]; // 540 high, in a view of 600
  assert.ok(700 - top("below", group, 30) >= 30);
  // Without the room for both, all of the boxes come first.
  const seen = top("below", group, 100);
  assert.ok(seen <= 700 && seen + view.h >= 1240);
  // More than the view holds: the nearest stands clear.
  assert.ok(700 - top("below", [{ x: 0, y: 700 }, { x: 0, y: 3000 }], 40) >= 40);
  assert.ok(top("above", [{ x: 0, y: -300 }, { x: 0, y: -3000 }], 40) + view.h - (-300 + NODE_H) >= 40);
});

test("a sign stands where it hides no name, then the least of the boxes, and in the middle when that is equal", () => {
  const at = (x: number) => ({ x, y: 0, w: 80, h: 32 });
  const places = { start: at(12), middle: at(155), end: at(298) };
  assert.equal(clearest(places, [], []), "middle");
  assert.equal(clearest(places, [at(150)], [at(150)]), "start");
  assert.equal(clearest(places, [at(150), at(0)], [at(150), at(0)]), "end");
  assert.equal(clearest(places, [], [at(150), { ...at(12), h: 5 }, at(298)]), "start");
  assert.equal(clearest(places, [at(12), at(155), at(298)], []), "middle");
});
