// Spec 091 FR-028 to FR-031: which names, parts and screens belong to one context, on the real engines.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createArchline, importEventlineDsl, project } from "archline-axi";
import eventline from "eventline-axi";
import type { View } from "../src/lib/archline.ts";
import type { Drawable } from "../src/lib/model/board-view.ts";
import { boxesIn } from "../src/lib/model/names.ts";
import { contextsOfBox, homesOf, opensOn, partOfView, screensOf } from "../src/lib/model/one-context.ts";
import { runFrontline } from "../src/lib/frontline.ts";

const large = fs.readFileSync(new URL("../e2e-productline/fixtures/model-large.dsl", import.meta.url), "utf8");
const billing = fs.readFileSync(new URL("../../../eventline/examples/billing.dsl", import.meta.url), "utf8");
const parse = (eventline as unknown as { parse: (text: string) => Drawable }).parse;
let n = 0;
const engine = createArchline({ clock: { now: () => "2026-01-01T00:00:00.000Z" }, ids: { next: () => `id${n++}` } } as never);
const must = <T>(r: { ok: boolean; value?: T }): T => { assert.ok(r.ok); return r.value!; };
const viewOf = (text: string) => project(must(engine.importDraft(engine.initialState(), must(importEventlineDsl(text, { parse, name: null } as never) as never)))) as View;
const refs = (view: View) => new Set(view.nodes.flatMap((x) => x.sourceRefs));

const TWO = `system S {
  event-naming: kebab
}
actor Buyer { auth: session }
actor Packer { auth: session }
context Sales {
  boundary Order(orderId)
  Buyer -> place(orderId: id) in Order(orderId)
    --[default]--> [order-placed { orderId }]
}
context Depot {
  boundary Order(orderId)
  Packer -> pack(orderId: id) in Order(orderId)
    --[default]--> [order-packed { orderId }]
  order-placed { orderId }
    -> pack-worker -> pack(orderId)
}
`;

test("a large model opens on its overview, a small one on everything", () => {
  assert.equal(opensOn(parse(large)), null);
  assert.equal(opensOn(parse(TWO)), "");
  assert.equal(opensOn(parse(billing)), "");
});

test("a name has the contexts it is written in, an event the one that records it", () => {
  const homes = homesOf(parse(TWO));
  assert.deepEqual([...homes.get("Order")!], ["Sales", "Depot"]);
  assert.deepEqual([...homes.get("Sales.Order")!], ["Sales"]);
  assert.deepEqual([...homes.get("order-placed")!], ["Sales"]);
  assert.deepEqual([...homes.get("pack-worker")!], ["Depot"]);
  assert.deepEqual([...homes.get("Buyer")!], ["Sales"]);
  assert.equal(homes.has("policy"), false);
  assert.deepEqual([...homesOf(parse("U -> go(id) in B(id)\n  --[default]--> [gone { id }]\n")).get("gone")!], [""]);
});

test("one context has its own parts, with only its names, and lines only between them", () => {
  const model = parse(large);
  const view = viewOf(large);
  const homes = homesOf(model);
  const part = partOfView(view, homes, "Orders");
  assert.ok(part.nodes.length > 5 && part.nodes.length < view.nodes.length / 3, `${part.nodes.length} of ${view.nodes.length}`);
  assert.deepEqual([...refs(part)].filter((name) => homes.has(name) && !homes.get(name)!.has("Orders")), []);
  assert.ok(refs(part).has("addOrder") && refs(view).has("addShipment") && !refs(part).has("addShipment"));
  const ids = new Set(part.nodes.map((x) => x.id));
  assert.ok(part.edges.length > 0 && part.edges.every((e) => ids.has(e.from) && ids.has(e.to)));
  const said = part.edges.flatMap((e) => e.label.split(", "));
  assert.ok(said.includes("addOrder") && !said.includes("addProduct"));
  assert.deepEqual(part.groups.filter((g) => g.kind === "boundary").map((g) => g.label).sort(), ["Basket", "Order", "OrderLine"]);
  assert.equal(part.operations, view.operations);
});

test("a part for no name stays when it is joined to one of the context", () => {
  const node = (id: string, ...sourceRefs: string[]) => ({ id, label: id, kind: "service", sourceRefs });
  const edge = (from: string, to: string) => ({ id: `${from}>${to}`, from, to, label: "" });
  const view = { nodes: [node("a", "addOrder", "policy"), node("b", "addShipment"), node("bus"), node("far"), node("lb")], edges: [edge("a", "bus"), edge("bus", "b"), edge("b", "far"), edge("lb", "a")], groups: [{ id: "z", kind: "zone", label: "zone a" }] } as unknown as View;
  const part = partOfView(view, homesOf(parse(large)), "Orders");
  assert.deepEqual(part.nodes.map((x) => [x.id, x.sourceRefs]), [["a", ["addOrder", "policy"]], ["bus", []], ["lb", []]]);
  assert.deepEqual(part.edges.map((e) => e.id), ["a>bus", "lb>a"]);
  assert.equal(part.groups.length, 1);
});

test("a box belongs to the contexts of its lines, an event to those that record or use it", () => {
  const model = parse(TWO);
  const of = (id: string) => contextsOfBox(model, boxesIn(model).find((b) => b.id === id)!);
  assert.deepEqual(of("evt:order-placed"), ["Sales", "Depot"]);
  assert.deepEqual(of("cmd:pack"), ["Depot"]);
  assert.deepEqual(of("bnd:Sales.Order"), ["Sales"]);
});

test("one context has the screens with a command or read model of it", () => {
  const run = runFrontline(large);
  assert.ok(run.ok);
  const own = screensOf(run.model as Drawable, run.drawn, "Shipping");
  assert.ok(own.length > 0 && own.length < run.drawn.length);
  assert.ok(own.some((s) => s.parts.some((p) => p.name === "addShipment")));
  assert.deepEqual(screensOf(run.model as Drawable, run.drawn, "Nowhere"), []);
});
