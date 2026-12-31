// The landing page's sentence and drawings (spec 094 FR-002, FR-010).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import eventline from "eventline-axi";
import { drawings } from "../landing/drawings.mjs";
import { runFrontline } from "../src/lib/frontline.ts";
import { ARCHITECTURE, BLOCKS, MODEL, PAGES, SERVICES } from "../landing/room.ts";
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
  for (const place of ["model-near", "model-whole"]) assert.doesNotMatch(drawn[place], /class="star"|every matching event/, place); // no legend on this page (#667)
  for (const [service] of SERVICES) assert.ok(drawn["arch-whole"].includes(`>${service}<`), service); // the Room names them too
  await assert.rejects(drawings("actor A { auth: session"), /./);
  await assert.rejects(drawings(text({ does: "close an invoice" })), /openInvoice/);
});

const billing = fs.readFileSync(new URL("../src/examples/frontline/billing.dsl", import.meta.url), "utf8");
const example = eventline.parse(billing);

test("each block of the Room is a name of the billing example, and the screens are all of its screens", () => {
  const names: Record<string, string[]> = {
    command: example.commands.map((c: { name: string }) => c.name),
    event: [...example.events.keys()],
    view: example.views.map((v: { name: string }) => v.name),
    worker: example.policies.flatMap((p: { rules: { worker: string }[] }) => p.rules.map((r) => r.worker)),
  };
  for (const { id, kind } of BLOCKS) assert.ok(names[kind].includes(id), `${kind} ${id}`);
  assert.equal(new Set(BLOCKS.map((b) => b.id)).size, BLOCKS.length);
  const run = runFrontline(billing);
  assert.ok(run.ok);
  assert.deepEqual(PAGES.map(([name]) => name).sort(), run.result.screens.map((s) => s.name).sort());
});

test("the homepage counts the names of the example, and those that the Room has", async () => {
  const drawn = await drawings();
  const { commands, events, views, policies } = example;
  assert.equal(drawn.shown, String(BLOCKS.length));
  assert.equal(drawn.names, String(commands.length + events.size + views.length + new Set(policies.flatMap((p: { rules: { worker: string }[] }) => p.rules.map((r) => r.worker))).size));
  assert.match(fs.readFileSync(new URL("../landing/index.html", import.meta.url), "utf8"), /Part of the billing example: \{\{shown\}\} of its \{\{names\}\} names\./);
});

/** What leads to what in the example, as "from to". */
const leads = new Set<string>([
  ...example.commands.flatMap((c: { name: string; branches: { emits: { event: string }[] }[]; on: { name: string }[] }) => [...c.branches.flatMap((b) => b.emits.map((e) => `${c.name} ${e.event}`)), ...c.on.map((e) => `${e.name} ${c.name}`)]),
  ...example.views.flatMap((v: { name: string; sources: { name: string }[] }) => v.sources.map((e) => `${e.name} ${v.name}`)),
  ...example.policies.flatMap((p: { trigger: { event: string | null }; from: { name: string }[]; rules: { worker: string; command: { name: string } | null }[] }) =>
    p.rules.flatMap((r) => [...[p.trigger.event, ...p.from.map((f) => f.name)].filter(Boolean).map((name) => `${name} ${r.worker}`), ...(r.command ? [`${r.worker} ${r.command.name}`] : [])])),
]);

test("each arrow on the Model wall is in the example", () => {
  const at = ([x, y]: readonly [number, number]) => BLOCKS.find((b) => Math.abs(x - b.x) <= 140 && Math.abs(y - b.y) <= 56)?.id;
  for (const line of MODEL.slice(0, -1)) { // the last is time
    const drawn = `${at(line[0])} ${at(line.at(-1)!)}`;
    assert.ok(leads.has(drawn), drawn);
  }
});

test("each arrow on the Architecture wall is in the example", () => {
  // A service has the blocks of its kind; the first two arrows come from a person.
  const at = ([z, y]: readonly [number, number]) => {
    const own = BLOCKS.filter((b) => Math.abs(z - b.z) <= 137 && Math.abs(y - b.y) <= 56);
    const service = SERVICES.find(([, kind]) => BLOCKS.some((b) => b.kind === kind && y >= b.y - 90 && y <= b.y + 65));
    return (own.length || !service ? own : BLOCKS.filter((b) => b.kind === service[1])).map((b) => b.id);
  };
  for (const line of ARCHITECTURE.slice(2)) {
    const [from, to] = [at(line[0]), at(line.at(-1)!)];
    assert.ok(from.some((a) => to.some((b) => leads.has(`${a} ${b}`))), `${from} to ${to}`);
  }
});
