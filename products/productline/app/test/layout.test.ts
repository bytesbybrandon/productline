// Spec 097: archline's drawing on a phone goes from the top down, and its lines go around the boxes between.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createArchline, importEventlineDsl, project } from "archline-axi";
import eventline from "eventline-axi";
import type { ArchDocument, View } from "../src/lib/archline.ts";
import { DOWN_PAD, NODE_H, NODE_W, bounds, layoutNodes, routeEdges } from "../src/lib/layout.ts";

const parse = (eventline as unknown as { parse: (text: string) => unknown }).parse;
let n = 0;
const engine = createArchline({ clock: { now: () => "2026-01-01T00:00:00.000Z" }, ids: { next: () => `id${n++}` } } as never);
const must = <T>(r: { ok: boolean; value?: T }): T => { assert.ok(r.ok); return r.value!; };
const viewOf = (example: string, topology: string) => {
  const text = fs.readFileSync(new URL(`../src/examples/${example}.dsl`, import.meta.url), "utf8");
  const doc = must(engine.importDraft(engine.initialState(), must(importEventlineDsl(text, { parse, name: null } as never) as never))) as ArchDocument;
  return project({ ...doc, topology } as never) as View;
};
const VIEWS = ["twitter-pure", "rate-limiter", "payment-webhook"].flatMap((e) => ["monolith", "microservices"].map((t) => [`${e}, ${t}`, viewOf(e, t)] as const));

/** Points along a line's curve. */
const along = (d: string) => {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = d.match(/-?[\d.]+/g)!.map(Number);
  return Array.from({ length: 199 }, (_, i) => (i + 1) / 200).map((t) => {
    const u = 1 - t, at = (a: number, b: number, c: number, e: number) => u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * e;
    return [at(x0, x1, x2, x3), at(y0, y1, y2, y3)];
  });
};

/** The lines that run behind a box that is not one of their ends. */
const behind = (view: View, down: boolean) => {
  const pos = layoutNodes(view.nodes, {}, down ? 2 : 0, view.edges);
  return routeEdges(view.edges, pos, down).filter(({ edge, d }) => [...pos].some(([id, p]) =>
    id !== edge.from && id !== edge.to && along(d).some(([x, y]) => x > p.x && x < p.x + NODE_W && y > p.y && y < p.y + NODE_H)))
    .map(({ edge }) => ({ edge, sameSide: pos.get(edge.from)!.x === pos.get(edge.to)!.x }));
};

for (const [name, view] of VIEWS) {
  test(`from the top down, at most two boxes stand beside each other, in the order of the steps: ${name}`, () => {
    const pos = layoutNodes(view.nodes, {}, 2, view.edges), sideways = layoutNodes(view.nodes, {});
    const all = [...pos.values()];
    for (const p of all) assert.ok(all.filter((q) => q.y === p.y).length <= 2);
    for (const a of all) for (const b of all) assert.ok(a === b || Math.abs(a.x - b.x) >= NODE_W || Math.abs(a.y - b.y) >= NODE_H, "two boxes overlap");
    for (const a of view.nodes) for (const b of view.nodes) {
      if (sideways.get(a.id)!.x < sideways.get(b.id)!.x) assert.ok(pos.get(a.id)!.y < pos.get(b.id)!.y, `${a.label} is not above ${b.label}`);
    }
  });
  test(`from the top down, a line goes around the boxes between its ends: ${name}`, () => {
    const lines = behind(view, true);
    assert.deepEqual(lines.filter((l) => l.sameSide).map((l) => l.edge.id), []);
    // A line from one side to the other can still touch a box: far fewer than from left to right.
    assert.ok(lines.length < behind(view, false).length, `${lines.length} lines`);
  });
}

test("from the top down, every label is drawn inside the frame", () => {
  for (const [name, view] of VIEWS) {
    const pos = layoutNodes(view.nodes, {}, 2, view.edges), frame = bounds(pos, DOWN_PAD);
    for (const { label } of routeEdges(view.edges, pos, true)) {
      if (label) assert.ok(label.rect.x >= frame.x && label.rect.x + label.rect.w <= frame.x + frame.w, `${name}: ${label.text}`);
    }
  }
});

test("from the top down, the same design always gives the same drawing, and a box goes to the side of what it is connected to", () => {
  const view = VIEWS[1][1];
  const drawn = (edges: View["edges"]) => [...layoutNodes(view.nodes, {}, 2, edges)];
  assert.deepEqual(drawn(view.edges), drawn(view.edges));
  assert.deepEqual(drawn(view.edges), drawn([...view.edges].reverse()));
  const pos = layoutNodes(view.nodes, {}, 2, view.edges);
  const x = (label: string) => pos.get(view.nodes.find((n) => n.label === label)!.id)!.x;
  assert.equal(x("UserTimeline Event Store"), x("UserTimeline Service"));
  assert.equal(x("UserFollows Event Store"), x("UserFollows Service"));
});

test("a box that comes later steps aside for a moved box, and every other box keeps its place", () => {
  const view = viewOf("twitter-pure", "serverless");
  const added = view.nodes.find((n) => n.label === "UserTimeline queries")!, moved = view.nodes.find((n) => n.label === "followUser")!;
  const free = layoutNodes(view.nodes, {}), spot = free.get(added.id)!;
  const at = { x: spot.x + 20, y: spot.y + 20 };
  const pos = layoutNodes(view.nodes, { [moved.id]: at });
  assert.deepEqual(pos.get(moved.id), at);
  assert.notDeepEqual(pos.get(added.id), spot);
  const all = [...pos.values()];
  for (const a of all) for (const b of all) assert.ok(a === b || Math.abs(a.x - b.x) >= NODE_W || Math.abs(a.y - b.y) >= NODE_H, "two boxes overlap");
  for (const n of view.nodes) if (n !== moved && n !== added) assert.deepEqual(pos.get(n.id), free.get(n.id), n.label);
});
