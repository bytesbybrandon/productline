// Spec 091 FR-013 to FR-015: the chosen name without a drawing, against the boxes that the engine draws.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import eventline from "eventline-axi";
import type { Drawable } from "../src/lib/model/board-view.ts";
import { archLines, boxesIn, idOfName, linesOfId, namesOfBox, nextOf, wordAt } from "../src/lib/model/names.ts";

const ev = eventline as unknown as { parse: (t: string) => Drawable; render: (m: Drawable, k: string, f: string, t: string, o: unknown) => string };
const examples = ["../../../eventline/examples/", "../src/examples/", "../src/examples/frontline/"].flatMap((dir) => {
  const at = new URL(dir, import.meta.url);
  return fs.readdirSync(at).filter((f) => f.endsWith(".dsl")).map((f) => fs.readFileSync(new URL(f, at), "utf8"));
});
const text = `system S {}
actor U { auth: session }
actor Idle { auth: session }
service Pay-Now { kind: external }
context A {
  worker spare { kind: email }
  U -> same(id) in Bo(id)
    --[default]--> [same-a { id }]
  boundary Bo(id)
  same-a { id } -> mail -> b(id)
  policy Watch = same-a { id } -> guard -> b(id)
}
context B {
  U -> b(id)
    --[default]--> [b-done { id }]
  U -> same(id)
    --[default]--> [same-b { id }]
}
`;
const model = ev.parse(text);
const boxes = boxesIn(model);
const names = (id: string) => namesOfBox(model, boxes.find((b) => b.id === id)!);

test("every box that the engine draws for a name is known, with the same lines", () => {
  assert.ok(examples.length >= 12);
  for (const t of [text, ...examples]) {
    const m = ev.parse(t);
    const known = new Map(boxesIn(m).map((b) => [b.id, b]));
    const drawn = [...ev.render(m, "eventmodel", "svg", "light", {}).matchAll(/<g class="nd"[^>]* data-id="((?:cmd|evt|view|pol|policy|actor):[^"]+)"[^>]*>/g)];
    assert.ok(drawn.length);
    const lines = (tag: string) => /data-lines="([^"]+)"/.exec(tag)?.[1] ?? "";
    assert.deepEqual(drawn.map(([tag, id]) => [id, known.get(id)?.lines.map((r) => r.join("-")).join(",")]), drawn.map(([tag, id]) => [id, lines(tag)]));
  }
});

test("in a very large model a name is not compared with every other one (#673)", () => {
  const many = ev.parse(`context Big {\n${Array.from({ length: 1000 }, (_, i) => `  Admin -> change${i}(id)\n    --[default]--> [changed-${i} { id }]\n`).join("")}}\n`);
  let reads = 0;
  for (const c of many.commands) {
    const { name } = c;
    Object.defineProperty(c, "name", { get: () => (reads++, name) });
  }
  assert.equal(boxesIn(many).filter((b) => b.kind === "command").length, 1000);
  assert.ok(reads < 20_000, `the names were read ${reads} times`);
});

test("every name goes to an id and back", () => {
  for (const t of [text, ...examples]) {
    const m = ev.parse(t);
    const all = boxesIn(m);
    for (const b of all) {
      const id = idOfName(m, all, namesOfBox(m, b)[0]);
      const back = all.find((x) => x.id === id);
      assert.ok(back && namesOfBox(m, back).includes(namesOfBox(m, b)[0]), `${b.id} came back as ${id}`);
    }
  }
});

test("two contexts with one name stay apart, and a policy stands for its workers", () => {
  assert.deepEqual(names("cmd:A.same"), ["A.same", "same"]);
  assert.equal(idOfName(model, boxes, "B.same"), "cmd:B.same");
  assert.deepEqual(names("policy:Watch"), ["Watch", "guard"]);
  assert.equal(idOfName(model, boxes, "guard"), "policy:Watch");
  assert.equal(idOfName(model, boxes, "mail"), "pol:mail");
  assert.equal(idOfName(model, boxes, "spare"), "pol:spare");
  assert.equal(idOfName(model, boxes, "U"), "actor:A.same");
  assert.equal(idOfName(model, boxes, "Idle"), "actor:idle");
  assert.equal(idOfName(model, boxes, "policy"), null);
});

test("a processor above the command that it sends goes by its own name, with its policy's lines", () => {
  const sent = `context A {
  U -> order(id)
    --[default]--> [ordered { id }]
  ordered { id } -> shipper -> ship(id)
  ordered { id } -> shipper -> print(id)
  shipper -> ship(id)
    --[default]--> [shipped { id }]
  shipper -> print(id)
    --[default]--> [printed { id }]
}
`;
  const shared = sent.replace("  shipper -> ship(id)\n", "  clerk -> ship(id)\n    --[default]--> [shipped { id }]\n$&");
  for (const [t, first] of [[sent, "actor:ship"], [shared, "actor:ship@shipper"]]) {
    const m = ev.parse(t);
    const all = boxesIn(m);
    const drawn = [...ev.render(m, "eventmodel", "svg", "light", {}).matchAll(/data-id="(actor:[^"]+)" data-kind="([^"]+)" data-label="([^"]+)" data-lines="([^"]+)"/g)].map((x) => x.slice(1));
    assert.deepEqual(all.filter((b) => b.id.startsWith("actor:")).map((b) => [b.id, b.kind, b.label, b.lines.map((r) => r.join("-")).join(",")]).sort(), drawn.sort());
    assert.equal(drawn.length, first === "actor:ship" ? 3 : 4);
    assert.equal(idOfName(m, all, "shipper"), first, "the first of two");
    assert.deepEqual(all.filter((b) => b.label === "shipper").map((b) => namesOfBox(m, b)), [["shipper"], ["shipper"]]);
  }
});

test("a part goes from one of its names to the next, and tells the others of that kind", () => {
  const ids = ["cmd:A.same", "cmd:b", "bnd:Bo"];
  assert.deepEqual(nextOf(boxes, ids, null), { id: "cmd:A.same", also: ["cmd:b"] });
  assert.deepEqual(nextOf(boxes, ids, "cmd:b"), { id: "bnd:Bo", also: [] });
  assert.equal(nextOf(boxes, ids, "bnd:Bo").id, "cmd:A.same");
});

test("the lines of a name in both texts", () => {
  const arch = "cache A.same redis\ncache B.same redis\n// same\nstore samey\nworkflow Watch saga";
  assert.deepEqual(archLines(arch, names("cmd:A.same")), [1]);
  assert.deepEqual(archLines(arch, names("policy:Watch")), [5]);
  assert.deepEqual(archLines(arch, []), []);
  assert.equal(wordAt("cache A.same redis", 9), "A.same");
  assert.equal(wordAt("a  b", 2), "");
  assert.deepEqual(linesOfId(boxes, "cmd:b", text, []), [[14, 15]]);
  assert.deepEqual(linesOfId(boxes, "evt:b-done", text, []), [[15, 15]]);
  assert.deepEqual(linesOfId(boxes, "cmd:gone", text, []), []);
});

test("each sender of one command has its own box, and two spellings that differ only by case have one (#502)", () => {
  const m = ev.parse(`actor clerk { auth: session }
actor manager { auth: session }
context A {
  clerk -> addRoom(id)
    --[default]--> [room-added { id }]
  manager -> addRoom(id)
    --[default]--> [room-added { id }]
  Manager -> addRoom(id)
    --[default]--> [room-added { id }]
}
`);
  const all = boxesIn(m);
  const drawn = [...ev.render(m, "eventmodel", "svg", "light", {}).matchAll(/data-id="(actor:[^"]+)" data-kind="([^"]+)" data-label="([^"]+)" data-lines="([^"]+)"/g)].map((x) => x.slice(1));
  assert.deepEqual(all.filter((b) => b.id.startsWith("actor:")).map((b) => [b.id, b.kind, b.label, b.lines.map((r) => r.join("-")).join(",")]), drawn);
  assert.deepEqual(["clerk", "manager", "Manager"].map((name) => idOfName(m, all, name)), ["actor:addRoom", "actor:addRoom@manager", "actor:addRoom@manager"]);
  assert.deepEqual(namesOfBox(m, all.find((b) => b.id === "actor:addRoom@manager")!), ["manager"]);
});
