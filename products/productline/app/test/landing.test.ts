// The landing page's sentence and drawings (spec 094 FR-002, FR-010).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import eventline from "eventline-axi";
import { drawings } from "../landing/drawings.mjs";
import { runFrontline } from "../src/lib/frontline.ts";
import { BLOCKS, PAGES, SERVICES } from "../landing/room.ts";
import { modelOf, playLink } from "../landing/sentence.ts";

const GOOD = { who: "customer", does: "open an invoice", fact: "invoice opened" };
const text = (blanks: Partial<typeof GOOD>) => {
  const model = modelOf({ ...GOOD, ...blanks });
  assert.ok("text" in model, JSON.stringify(blanks));
  return model.text;
};

test("the sentence becomes a model", () => {
  assert.equal(text({ who: "The Customer", does: "open an invoice " }), `actor Customer { auth: session }
boundary Invoice(invoiceId)

Customer -> openInvoice(invoiceId: id) in Invoice(invoiceId)
  --[default]--> [invoice-opened { invoiceId }]
`);
});

test("eventline reads every sentence without an error, its own words included", () => {
  const words = new Set([...eventline.KEYWORDS.map((k: { word: string }) => k.word), "text", "number", "datetime", "yesno", "hotspot", "note", "tags", "trigger", "accept", "append", "awaits", "in", "on", "reject", "default", "session", "auth", "id", "as", "to", "when", "and", "or", "not", "if", "then", "else", "returns", "external", "description",
    "role", "publishes", "infrastructure", "true", "false", "null", "given", "expect", "kind", "one", "list", "name", "a1", "x", "constructor", "prototype", "valueof"]);
  for (const w of words) {
    for (const blanks of [{ who: w }, { who: `${w} person` }, { does: w }, { does: `${w} it` }, { does: `open ${w}` }, { fact: w }, { fact: `${w} opened` }, { fact: `invoice ${w}` }, { who: w, does: `${w} ${w}`, fact: `${w} ${w}` }]) {
      const written = text(blanks);
      const model = eventline.parse(written);
      assert.equal(model.commands.length, 1, written);
      assert.deepEqual(eventline.check(model).filter((f: { severity: string }) => f.severity === "error"), [], written);
    }
  }
});

test("a blank that makes no name says which one it is", () => {
  for (const blank of ["who", "does", "fact"] as const) {
    for (const bad of ["", "  ", "the", "é", "2 invoices", "invoice 2", "a_b", "x{", "[y]", "名"]) {
      const model = modelOf({ ...GOOD, [blank]: bad });
      assert.ok("wrong" in model, `${blank}: ${bad}`);
      assert.equal(model.blank, blank);
    }
  }
});

test("the link holds the model as the app reads it", () => {
  const [app, code] = playLink("/app/", text({})).split("#play=");
  assert.equal(app, "/app/");
  assert.equal(Buffer.from(code, "base64url").toString(), text({}));
});

test("the drawings mark the name on each side, and the build fails without it", async () => {
  const drawn = await drawings();
  for (const [place, mark] of [["model-near", "command"], ["arch-near", "service"], ["screen", "form"]]) assert.match(drawn[place], new RegExp(`data-line="${mark}"`));
  assert.match(drawn["renamed-says"], /^OverdueInvoices is not a read model/); // the docs quote archline
  for (const [service] of SERVICES) assert.ok(drawn["arch-whole"].includes(`>${service}<`), service); // the Room names them too
  await assert.rejects(drawings("actor A { auth: session"), /./);
  await assert.rejects(drawings(text({ does: "close an invoice" })), /openInvoice/);
});

test("the Room has each name of the billing example once, and its screens", () => {
  const billing = fs.readFileSync(new URL("../src/examples/frontline/billing.dsl", import.meta.url), "utf8");
  const model = eventline.parse(billing);
  const ids = (kind: string) => BLOCKS.filter((b) => b.kind === kind).map((b) => b.id).sort();
  assert.deepEqual(ids("command"), model.commands.map((c: { name: string }) => c.name).sort());
  assert.deepEqual(ids("event"), [...model.events.keys()].sort());
  assert.deepEqual(ids("view"), model.views.map((v: { name: string }) => v.name).sort());
  assert.deepEqual(ids("worker"), model.policies.flatMap((p: { rules: { worker: string }[] }) => p.rules.map((r) => r.worker)).sort());
  const run = runFrontline(billing);
  assert.ok(run.ok);
  assert.deepEqual(PAGES.map(([name]) => name).sort(), run.result.screens.map((s) => s.name).sort());
});
