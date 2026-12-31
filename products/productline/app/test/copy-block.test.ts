// Spec 100 FR-011 and FR-012: one context cut out of a model, on eventline's own parser.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import eventline from "eventline-axi";
import { oneContext, type Block, type Parse } from "../src/copy/block.ts";

const parse = (eventline as unknown as { parse: Parse }).parse;
const read = (path: string) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const cut = (text: string, name: string) => oneContext(text, parse(text), name, parse);
/** What the person does with the answer: each block is pasted over its own lines. */
const putBack = (text: string, blocks: Block[], change: (block: string) => string) => {
  const lines = text.split("\n");
  for (const b of [...blocks].reverse()) lines.splice(b.from - 1, b.to - b.from + 1, ...change(b.text).split("\n"));
  return lines.join("\n");
};
const names = (ties: { name: string; context: string }[]) => ties.map((t) => `${t.context}.${t.name}`).sort();

const SHOP = `system Shop {
  external: stripe (payments)
}
actor Buyer { auth: session }
context Sales { // orders } and more
  boundary Order(orderId)
  Buyer -> place(orderId: id) in Order(orderId)
    @hotspot("what of a } in a note?")
    --[default]--> [order-placed { orderId }]
  stripe -> pay(orderId: id) in Order(orderId)
    --[default]--> [order-paid { orderId }]
}
// between the two }
context Depot {
  boundary Order(orderId)
  readmodel ToPack(orderId: id) = [order-paid*(orderId), order-packed*(orderId)] => { orderId }
  policy Pack = every 1 hours
    from [ToPack] -> packer -> pack(orderId)
  Buyer -> pack(orderId: id) in Order(orderId)
    on [order-placed(orderId)]
    --[default]--> [order-packed { orderId }]
}
context Sales {
  readmodel Mine(orderId: id) = [order-placed*(orderId), order-packed*(orderId)] => { orderId }
}
flow Buy { place, ToPack }
`;

test("every context of the larger models is cut out whole, and put back changes nothing else", () => {
  for (const text of [SHOP, read("../e2e-productline/fixtures/model-large.dsl"), read("../../../eventline/examples/billing.dsl")]) {
    const all = [...new Set(parse(text).contexts.map((c) => c.name))];
    assert.ok(all.length > 1);
    for (const name of all) {
      const one = cut(text, name);
      assert.ok(one, name);
      assert.equal(putBack(text, one.blocks, (b) => b), text);
      const lastBlock = one.blocks.at(-1)!.text;
      const changed = putBack(text, one.blocks, (b) => b !== lastBlock ? b : b.replace(/\}\s*$/, "  readmodel AddedHere(id: id) = [added-event*(id)] => { id }\n}"));
      const outside = (t: string, blocks: Block[]) => t.split("\n").filter((_, i) => !blocks.some((b) => b.from <= i + 1 && i + 1 <= b.to));
      const after = cut(changed, name);
      assert.ok(after, name);
      assert.deepEqual(outside(changed, after.blocks), outside(text, one.blocks));
      for (const other of all.filter((n) => n !== name)) assert.deepEqual(cut(changed, other)!.blocks.map((b) => b.text), cut(text, other)!.blocks.map((b) => b.text), `${other} beside ${name}`);
    }
  }
});

test("a context in two blocks gives both, with their lines in the whole text", () => {
  const { blocks } = cut(SHOP, "Sales")!;
  assert.deepEqual(blocks.map((b) => [b.from, b.to]), [[5, 12], [23, 25]]);
});

test("the names that cross the edge, both ways, each with its context", () => {
  const depot = cut(SHOP, "Depot")!;
  assert.deepEqual(names(depot.uses), [".Buyer", "Sales.order-paid", "Sales.order-placed"]);
  assert.deepEqual(names(depot.used), ["Depot.ToPack", "Depot.order-packed"]);
  const sales = cut(SHOP, "Sales")!;
  assert.deepEqual(names(sales.uses), [".Buyer", ".stripe", "Depot.order-packed"]);
  assert.deepEqual(names(sales.used), ["Sales.order-paid", "Sales.order-placed", "Sales.place"]);
});

test("an event that another context records too is shared, and a name written with its context is found there", () => {
  const text = `context A {
  boundary X(id)
  readmodel List(id: id) = [done*(id)] => { id }
  Ann -> one(id: id) in X(id)
    --[default]--> [done { id }]
}
context B {
  boundary X(id)
  readmodel List(id: id) = [done*(id)] => { id }
  Ann -> two(id: id) in X(id)
    from [A.List(id)]
    --[default]--> [done { id }]
}
`;
  assert.deepEqual(names(cut(text, "A")!.used), ["A.List", "A.done"]);
  assert.deepEqual(names(cut(text, "B")!.uses), ["A.List"]);
});

test("two contexts on one line cannot be cut by lines, and an unknown one is not there", () => {
  const text = "context A { boundary X(id) } context B { boundary Y(id) }\n";
  assert.equal(cut(text, "A"), null);
  assert.equal(cut(SHOP, "Nothing"), null);
});
