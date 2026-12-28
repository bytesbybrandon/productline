// Spec 091 FR-022 to FR-024: the lines that name something gone, and the corrections, on the real engine.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { archReferences, createArchline, importEventlineDsl, parseArch, project, readModelsOf, type ArchDocument } from "archline-axi";
import eventline from "eventline-axi";
import { isCached, partsFor, readModelNamed, toggleCache, without } from "../src/lib/model/architecture-says.ts";
import { lostLines } from "../src/lib/model/lost-lines.ts";

const billing = fs.readFileSync(new URL("../../../eventline/examples/billing.dsl", import.meta.url), "utf8");
let n = 0;
const engine = createArchline({ clock: { now: () => "2026-01-01T00:00:00.000Z" }, ids: { next: () => `id${n++}` } } as never);
const must = <T>(r: { ok: boolean; value?: T; error?: { message: string } }): T => { assert.ok(r.ok, r.error?.message); return r.value!; };
const docOf = (text: string) => must(engine.importDraft(engine.initialState(), must(importEventlineDsl(text, { parse: (eventline as unknown as { parse: never }).parse, name: null } as never) as never)));
const toggle = (doc: ArchDocument) => must(toggleCache(engine, project, doc, readModelNamed(readModelsOf(doc.draft), ["OverdueInvoices"])!));
const cached = (doc: ArchDocument) => isCached(doc, project(doc), readModelNamed(readModelsOf(doc.draft), ["OverdueInvoices"])!);
const entries = (a: ArchDocument, b: ArchDocument) => b.history.length - a.history.length;

test("the cache goes in and out, one entry each", () => {
  const doc = docOf(billing);
  assert.equal(cached(doc), false);
  const once = toggle(doc);
  assert.match(once.arch, /\ncache OverdueInvoices redis ttl 5m\n/);
  assert.ok(cached(once));
  const back = toggle(once);
  assert.equal(back.arch, doc.arch);
  assert.deepEqual([entries(doc, once), entries(once, back)], [1, 1]);
});

test("a cache that the model or a load line asks for goes with none, one entry", () => {
  const annotated = docOf(billing.replace(/(readmodel OverdueInvoices[^\n]*)/, "$1 @arch.cache(ttl=24h)"));
  const plain = docOf(billing);
  const loaded = must(engine.editArch(plain, `${plain.arch}Q: OverdueInvoices (50k rps) -> <200ms read p95 | PA/EL cache\n`));
  for (const doc of [annotated, loaded, must(engine.setCache(annotated, { readModel: readModelNamed(readModelsOf(annotated.draft), ["OverdueInvoices"])!.key, engine: "redis", ttl: "5m" }))]) {
    assert.ok(cached(doc));
    const off = toggle(doc);
    assert.match(off.arch, /\ncache OverdueInvoices none\n/);
    assert.doesNotMatch(off.arch, /cache OverdueInvoices redis/);
    assert.equal(cached(off), false);
    assert.equal(entries(doc, off), 1);
  }
});

test("each line that names something gone is counted once, and taking one out leaves the rest as typed", () => {
  const doc = docOf(billing);
  const lostIn = (text: string) => lostLines(parseArch(text, archReferences(doc.draft)).diagnostics, text);
  assert.deepEqual(lostIn(doc.arch), []);
  const text = `${doc.arch}\n// mine\ncache  Gone redis\ncache OverdueInvoices redis\nprimary Nobody { replicas: 2 }\n`;
  const lost = lostIn(text);
  assert.deepEqual(lost.map((l) => l.text), ["cache  Gone redis", "primary Nobody { replicas: 2 }"]);
  assert.equal(without(text, lost[0]), text.replace("cache  Gone redis\n", ""));
  assert.equal(without("a\nb\nc\nd", { line: 2, end: 3, text: "b" }), "a\nd");
  // Two findings about one line are one thing to check, and other rules are none.
  const on = (rule: string, line?: number) => ({ rule, source: { line } });
  assert.deepEqual(lostLines([on("unknown-reference", 2), on("unknown-reference", 1), on("unknown-reference", 2), on("parse", 1), on("unknown-reference")], "a\nb").map((l) => l.line), [1, 2]);
});

test("the parts of a name, each once, and none for a name that archline does not draw", () => {
  const view = project(docOf(billing));
  const parts = partsFor(view, ["OverdueInvoices"]);
  assert.ok(parts.length > 0);
  assert.equal(new Set(parts).size, parts.length);
  assert.deepEqual(partsFor(view, ["every 1 hours"]), []);
});
