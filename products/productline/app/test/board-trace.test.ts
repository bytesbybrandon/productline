// Spec 078 FR-021: what a box leads to and from, in eventline's words.
import { test } from "node:test";
import fs from "node:fs";
import assert from "node:assert/strict";
import eventline from "eventline-axi";
import type { Box } from "../src/lib/model/board-lines.ts";
import type { Diagram } from "../src/lib/model/board-view.ts";
import { ARROW_WORDS, lineage, traceWords } from "../src/lib/model/board-trace.ts";

const arrows = [["a", "b"], ["b", "c"], ["c", "b"], ["x", "c"], ["c", "d"]].map(([from, to]) => ({ from, to }));

test("everything before and after a box is lit, and the arrows walked, through a loop too", () => {
  const lit = lineage("b", arrows);
  assert.deepEqual([...lit.boxes].sort(), ["a", "b", "c", "d", "x"]);
  assert.equal(lit.arrows.size, 5);
  const start = lineage("a", arrows);
  assert.deepEqual([...start.boxes].sort(), ["a", "b", "c", "d"]);
  assert.ok(!start.arrows.has(arrows[3]));
});

/** What the trace line says about a box of a drawing, by the start of its label. */
function told(model: ReturnType<typeof eventline.parse>, diagram: Diagram) {
  const svg = eventline.render(model, diagram);
  const boxes = new Map<string, Box>();
  const original = new Map<string, string>();
  for (const [, of, id, kind, label] of svg.matchAll(/<g class="nd"(?: data-of="([^"]*)")?(?: id="[^"]*")? data-id="([^"]*)" data-kind="([^"]*)" data-label="([^"]*)"/g)) {
    if (of) original.set(id, of);
    else boxes.set(id, { id, kind, label, lines: [] });
  }
  const own = (id: string) => original.get(id) ?? id;
  const drawn = [...svg.matchAll(/<g class="ed" data-from="([^"]*)" data-to="([^"]*)"/g)].map(([, from, to]) => ({ from: own(from), to: own(to) }));
  return { boxes, say: (name: string) => name + traceWords([...boxes.values()].find((b) => b.label.startsWith(name))!, false, drawn, boxes, diagram) };
}

test("a box of the timeline is described in the words of the event model (#628)", () => {
  const billing = eventline.parse(fs.readFileSync(new URL("../../../eventline/examples/billing.dsl", import.meta.url), "utf8"));
  for (const diagram of ["eventmodel", "timeline"] as const) {
    assert.equal(told(billing, diagram).say("openInvoice").replace("(accountId, amount)", ""), "openInvoice is a command. Sent by Customer. Records invoice-opened.", diagram);
  }
  const shop = told(eventline.parse(`buyer -> order(id)
  --[default]--> [ordered { id }]
readmodel Orders(id) = [ordered(id)] => { id }
  @trigger(type=ui, name="ShopPage")
from [Orders(id)] -> shipper -> ship(id)
ordered -> mailer -> [mail-sent { id }]
`), "timeline");
  assert.equal(shop.say("Orders"), "Orders is a read model. Fed by ordered. Shown on ShopPage. Read by shipper.");
  assert.match(shop.say("ShopPage").replace("(id)", ""), / Shows Orders\.$/); // with its parameters from the next pinned eventline (#635)
  assert.equal(shop.say("mailer"), "mailer is a policy. Starts on ordered. Records mail-sent.");
});

test("a read model's screen has the same words once the engine calls it a screen (#635)", () => {
  const view: Box = { id: "view:Orders", kind: "view", label: "Orders", lines: [] }, screen: Box = { id: "screen:Orders", kind: "screen", label: "OrdersPage", lines: [] };
  const boxes = new Map([view, screen].map((b) => [b.id, b]));
  const arrows = [{ from: view.id, to: screen.id }];
  assert.equal(traceWords(view, false, arrows, boxes, "timeline"), " is a read model. Shown on OrdersPage.");
  assert.equal(traceWords(screen, false, arrows, boxes, "timeline"), " is a screen. Shows Orders.");
});

test("every arrow of every example's timeline has its own words (#628)", () => {
  const dir = new URL("../../../eventline/examples/", import.meta.url);
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".dsl"))) {
    const { boxes, say } = told(eventline.parse(fs.readFileSync(new URL(f, dir), "utf8")), "timeline");
    for (const b of boxes.values()) assert.doesNotMatch(say(b.label), /Link(s to|ed from)/, `${f} ${b.id}`);
  }
});

test("the words are those of eventline's playground, which draws no timeline", () => {
  const playground = fs.readFileSync(new URL("../../../eventline/site/playground.js", import.meta.url), "utf8");
  const [table] = /const SENDS = [\s\S]*?\n {2}\};/.exec(playground)!;
  const own = Object.fromEntries(Object.entries(ARROW_WORDS).filter(([kinds]) => !["view>actor", "view>screen"].includes(kinds)));
  assert.deepEqual(own, new Function(`${table}\nreturn ARROW_WORDS;`)());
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
