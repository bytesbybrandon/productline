// Spec 078 FR-021: what a box leads to and from, in eventline's words.
import { test } from "node:test";
import assert from "node:assert/strict";
import eventline from "eventline-axi";
import type { Box } from "../src/lib/model/board-lines.ts";
import type { Diagram } from "../src/lib/model/board-view.ts";
import { lineage, traceWords } from "../src/lib/model/board-trace.ts";

const arrows = [["a", "b"], ["b", "c"], ["c", "b"], ["x", "c"], ["c", "d"]].map(([from, to]) => ({ from, to }));

test("everything before and after a box is lit, and the arrows walked, through a loop too", () => {
  const lit = lineage("b", arrows);
  assert.deepEqual([...lit.boxes].sort(), ["a", "b", "c", "d", "x"]);
  assert.equal(lit.arrows.size, 5);
  const start = lineage("a", arrows);
  assert.deepEqual([...start.boxes].sort(), ["a", "b", "c", "d"]);
  assert.ok(!start.arrows.has(arrows[3]));
});

test("the trace line says what the box is, and what each arrow means by the kinds of its two boxes", () => {
  const model = eventline.parse(`actor buyer { auth: session }
buyer -> order(id)
  --[default]--> [ordered { id }]
readmodel OrdersToShip(id) = [ordered(id), shipped*(id)] => { id }
from [OrdersToShip(id)]
  -> shipper -> ship(id)
buyer -> ship(id)
  on [ordered(id)]
  from [OrdersToShip(id)]
  --[default]--> [shipped { id }]
shipped { id }
  -> mailer -> [mail-sent { id }]
every 1 hours -> sweeper -> order(id)
`);
  const svg = eventline.render(model, "eventmodel");
  const boxes = new Map<string, Box>();
  for (const [, id, kind, label] of svg.matchAll(/<g class="nd" data-id="([^"]*)" data-kind="([^"]*)" data-label="([^"]*)"/g)) boxes.set(id, { id, kind, label, lines: [] });
  const drawn = [...svg.matchAll(/<g class="ed" data-from="([^"]*)" data-to="([^"]*)"/g)].map(([, from, to]) => ({ from, to }));
  const say = (name: string, repeat = false, diagram: Diagram = "eventmodel", arrows = drawn) => {
    const box = [...boxes.values()].find((b) => b.label.startsWith(name))!;
    return name + traceWords(box, repeat, arrows, boxes, diagram);
  };
  assert.equal(say("buyer"), "buyer is an actor. Sends order(id).");
  assert.equal(say("ship"), "ship is a command. Sent by buyer, shipper. Reads OrdersToShip(id). Checks ordered. Records shipped.");
  assert.equal(say("ordered"), "ordered is an event. Recorded by order(id). Feeds OrdersToShip(id). Checked by ship(id).");
  assert.equal(say("OrdersToShip"), "OrdersToShip is a read model. Fed by ordered. Read by ship(id), shipper.");
  assert.equal(say("shipper"), "shipper is a policy. Reads OrdersToShip(id). Sends ship(id).");
  assert.equal(say("mailer"), "mailer is a policy. Starts on shipped. Records mail-sent.");
  assert.equal(say("every"), "every is a timer. Starts sweeper.");
  assert.equal(say("sweeper"), "sweeper is a policy. Starts on every 1 hours. Sends order(id).");
  assert.equal(say("mail-sent", true, "eventmodel", []), "mail-sent is an event (repeat). Nothing links to it in this model.");
  assert.equal(say("shipper", false, "flow"), "shipper is a policy. Linked from OrdersToShip(id). Links to ship(id).");
  // Two arrows between the same boxes are said once.
  assert.equal(say("buyer", false, "eventmodel", [...drawn, ...drawn]), "buyer is an actor. Sends order(id).");
});
