// Spec 100, "The answer": a reply of an AI taken back into the model, on eventline's own parser.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import eventline from "eventline-axi";
import { Apart, difference, droppedFrom, findModel, isWhole, putIn, type Found, type Parse } from "../src/copy/answer.ts";

const parse = (eventline as unknown as { parse: Parse }).parse;
const billing = fs.readFileSync(new URL("../../../eventline/examples/billing.dsl", import.meta.url), "utf8");
const large = fs.readFileSync(new URL("../e2e-productline/fixtures/model-large.dsl", import.meta.url), "utf8");
const find = (reply: string, mine = billing) => findModel(reply, mine.trim() ? parse(mine) : null, parse);
const fence = (text: string, language = "eventline") => `\`\`\`${language}\n${text.trimEnd()}\n\`\`\``;
const textOf = (f: Found) => ("text" in f ? f.text : assert.fail(f.kind));
const lost = (before: string, after: string) => droppedFrom({ text: before, model: parse(before) }, { text: after, model: parse(after) });
const CANCEL = `Customer -> cancelInvoice(invoiceId: id) in Invoice(invoiceId)
  on [invoice-opened(invoiceId), invoice-cancelled*(invoiceId)]
  --[the invoice was cancelled before]--> reject ALREADY_CANCELLED
  --[default]--> [invoice-cancelled { invoiceId, accountId }]`;
const contextOf = (text: string, name: string) => {
  const from = text.indexOf(`context ${name}`);
  return text.slice(from, text.indexOf("\n}", from) + 2);
};

test("the whole model is found between other words, with and without a code block", () => {
  const reply = `Sure! I changed the system as you asked.\n\n${fence(billing)}\n\nThe context Billing has a new command.`;
  for (const text of [reply, reply.replace(/```\w*/g, ""), reply.replaceAll("\n", "\r\n"), `Here it is:\n${"````"}\n${billing}${"````"}`]) {
    const found = find(text);
    assert.equal(found.kind, "whole");
    assert.equal(textOf(found).trim(), billing.trim());
  }
  // A snippet before it is not joined with it, also one that does not read.
  const both = find(`This line changed:\n${fence("--[x]-> reject A", "")}\n${fence(billing)}`);
  assert.deepEqual([both.kind, textOf(both).trim(), "others" in both && both.others], ["whole", billing.trim(), 1]);
});

test("a text without any model says so, and words that begin like a statement are none", () => {
  for (const reply of ["", "You could add a command.\n\nDo you want me to write it?", "event sourcing is one way.\non the other hand, no.\n- actor models\n", fence("arch 1\nstyle eda", "arch"), fence('{ "a": 1 }', "json")])
    assert.deepEqual(find(reply), { kind: "none" }, reply);
});

test("what does not parse is said with its line, and a reply that was cut off is not taken", () => {
  const bad = billing.replace("]--> reject ALREADY_PAID", "] -> reject ALREADY_PAID");
  const line = bad.split("\n").findIndex((l) => l.includes("] -> reject")) + 1;
  const found = find(`One moment.\n\n${fence(bad)}`);
  assert.ok(found.kind === "unread");
  assert.deepEqual([found.at.line, found.at.run.from], [line, 4]);
  assert.match(found.at.message, /guard/);
  assert.equal(find(`\`\`\`\n${billing.slice(0, billing.length - 60)}`).kind, "unread");
});

test("every example is found with nothing cut off, in a code block and as plain text between prose", () => {
  const folder = new URL("../../../eventline/examples/", import.meta.url);
  const files = fs.readdirSync(folder).filter((f) => f.endsWith(".dsl"));
  assert.ok(files.length > 5);
  for (const file of files) {
    const text = fs.readFileSync(new URL(file, folder), "utf8");
    for (const reply of [fence(text), text]) {
      const found = find(`Of course. I changed it (a little), as you asked:\n\n${reply}\n\nTell me if you want more [or less].`, text);
      assert.equal(found.kind, isWhole(parse(text), parse(text)) ? "whole" : "piece", `${file}: ${JSON.stringify("at" in found && found.at.message)}`);
      assert.deepEqual(parse(textOf(found)).commands.map((c) => c.name), parse(text).commands.map((c) => c.name), file);
    }
  }
  const list = "readmodel V(a) = [\n  e(a), // one (of two\n  f(a)\n] => { a }";
  assert.equal(textOf(find(`Add this:\n${list}\nThat is all.`)), list);
});

test("the same thing in two blocks is not chosen between, and the reason names it", () => {
  const twice = (a: string, b = a) => {
    const found = find(`Before:\n${fence(a)}\nAfter:\n${fence(b)}`);
    return found.kind === "apart" ? found.why : found.kind;
  };
  assert.equal(twice("readmodel V(a) = [e(a)] => { a }", "readmodel V(a) = [f(a)] => { a }"), "The answer has V twice.");
  assert.equal(twice("context B {\n  boundary Z(a)\n}"), "The answer has Z twice.");
  assert.equal(twice("system S {\n}"), "The answer has the system block twice.");
  assert.equal(twice(CANCEL, CANCEL.replace("ALREADY_CANCELLED", "GONE")), "The answer has cancelInvoice twice.");
  assert.equal(twice("actor Admin { auth: oauth }", "actor Admin { auth: passkey }"), "The answer has Admin twice.");
  // An actor that stands the same in both blocks is one, and two policies on one event are two.
  assert.equal(twice(`actor Admin { auth: oauth }\n${CANCEL}`, "actor Admin { auth: oauth }\nreadmodel V(a) = [e(a)] => { a }"), "piece");
  assert.equal(twice("e -> mailer -> mail(a)", "e -> biller -> bill(a)"), "piece");
  // One name in two contexts is two things.
  assert.equal(twice("context B {\n  boundary Z(a)\n}", "context C {\n  boundary Z(a)\n}"), "piece");
});

test("what counts as the whole model", () => {
  const [system] = billing.match(/system [\s\S]*?\n\}/)!;
  const one = `${system}\n${contextOf(billing, "Billing")}\n`;
  const kinds = (mine: string, answers: string[]) => answers.map((a) => find(fence(a), mine).kind);
  // Two contexts and a system block: without that block, or with one context, it is a piece.
  assert.deepEqual(kinds(billing, [billing, billing.replace(system, ""), one, CANCEL]), ["whole", "piece", "piece", "piece"]);
  // One context: the system block alone says it.
  assert.deepEqual(kinds(one, [one, contextOf(one, "Billing"), system]), ["whole", "piece", "whole"]);
  // Nothing to lose in an empty model.
  assert.deepEqual(kinds("", [CANCEL]), ["whole"]);
  // The blocks of one answer count together.
  assert.equal(find(`${fence(system)}\n${fence(contextOf(billing, "Billing"))}\n${fence(contextOf(billing, "Notifications"))}`).kind, "whole");
});

test("a shortened model: everything that is dropped is named, contexts first", () => {
  const short = billing.replace(contextOf(billing, "Notifications"), "context Extra {\n}").replace("    --[the invoice was paid before]--> reject ALREADY_PAID\n", "").replace(/ {2}\/\/ A paid.*\n/, "");
  assert.equal(find(fence(short)).kind, "whole");
  assert.deepEqual(lost(billing, short), {
    count: 6,
    lines: [
      "the context Notifications",
      "the command sendInvoiceEmail, from the context Notifications",
      "the refusal ALREADY_PAID of recordPayment, from the context Billing",
      "the event invoice-email-sent, from the context Notifications",
      "the policy on invoice-opened, from the context Notifications",
      "1 comment line",
    ],
  });
  assert.deepEqual(lost(billing, billing), { count: 0, lines: [] });
});

test("several of a kind are named in the plural", () => {
  const all = "context Shop {\n  // One.\n  // Two.\n  boundary Cart(cartId)\n  boundary Order(orderId)\n  readmodel Carts(cartId) = [cart-opened*(cartId)] => { cartId }\n  readmodel Orders(orderId) = [order-sent*(orderId)] => { orderId }\n  policy Send = cart-opened -> System -> sendOrder(orderId)\n  policy Tell = order-sent -> System -> openCart(cartId)\n  Admin -> openCart(cartId) in Cart(cartId)\n    --[default]--> [cart-opened { cartId }]\n  Admin -> sendOrder(orderId) in Order(orderId)\n    --[default]--> [order-sent { orderId }]\n}\n";
  assert.deepEqual(lost(all, "context Shop {\n}\n").lines, [
    "the boundaries Cart and Order, from the context Shop",
    "the commands openCart and sendOrder, from the context Shop",
    "the events cart-opened and order-sent, from the context Shop",
    "the read models Carts and Orders, from the context Shop",
    "the policies Send and Tell, from the context Shop",
    "2 comment lines",
  ]);
});

test("a renamed command is one that is dropped and one that is added", () => {
  const renamed = billing.replaceAll("refundInvoice", "payBack");
  assert.deepEqual(lost(billing, renamed).lines, ["the command refundInvoice, from the context Billing"]);
  const changed = difference(billing, renamed).filter((r) => r.sign !== " ");
  assert.deepEqual(changed.map((r) => [r.sign, r.words?.filter(([, on]) => on).map(([t]) => t)]), [["-", ["refundInvoice"]], ["+", ["payBack"]]]);
});

test("a context takes the place of that context, and nothing else changes", () => {
  for (const [text, name] of [[billing, "Billing"], [large, parse(large).contexts.at(-1)!.name]]) {
    const same = contextOf(text, name);
    assert.equal(putIn(text, same, parse).text, text);
    const put = putIn(text, same.replace(/\}$/, "  readmodel Added(id: id) = [added-event*(id)] => { id }\n}"), parse);
    assert.deepEqual([put.replaced, put.added], [[name], []]);
    assert.deepEqual(difference(text, put.text).filter((r) => r.sign !== " ").map((r) => r.sign), ["+"]);
  }
  const without = contextOf(billing, "Billing").replace(/ {2}readmodel InvoiceStatus.*\n/, "");
  assert.deepEqual(lost(billing, putIn(billing, without, parse).text).lines, ["the read model InvoiceStatus, from the context Billing"]);
});

test("a context in two blocks is put back block for block, and in one when the answer has one", () => {
  const two = `context A {\n  actor X\n}\n// between\ncontext B {\n  actor Z\n}\ncontext A {\n  actor Y\n}\n`;
  assert.equal(putIn(two, "context A {\n  actor X2\n}\ncontext A {\n  actor Y2\n}", parse).text, two.replace("X", "X2").replace("Y", "Y2"));
  assert.equal(putIn(two, "context A {\n  actor X\n  actor Y\n}", parse).text, `context A {\n  actor X\n  actor Y\n}\n// between\ncontext B {\n  actor Z\n}\n`);
});

test("a statement goes where its name or its boundary is, else to the end", () => {
  // A new one, into the context of its boundary.
  const put = putIn(billing, CANCEL, parse);
  assert.deepEqual(put.added, [{ name: "cancelInvoice", context: "Billing" }]);
  assert.equal(parse(put.text).commands.find((c) => c.name === "cancelInvoice")!.context, "Billing");
  assert.deepEqual(lost(billing, put.text).lines, []);
  // Put in again, it takes its own place.
  assert.deepEqual([putIn(put.text, CANCEL, parse).text, putIn(put.text, CANCEL, parse).added], [put.text, []]);
  // Known ones in their place, whatever the piece's own indent is, and the comment above stays.
  const view = "readmodel OverdueInvoices(accountId: id) = [invoice-opened*(accountId)] => { invoiceId: id }";
  assert.deepEqual(difference(billing, putIn(billing, view, parse).text).filter((r) => r.sign === "+").map((r) => r.text), [`  ${view}`]);
  assert.equal(putIn(billing, "actor Admin { auth: passkey }", parse).text, billing.replace("Admin { auth: oauth }", "Admin { auth: passkey }"));
  // Nothing says where these belong.
  const end = putIn(billing, `readmodel Totals(day) = [invoice-paid*(day)] => { day }\ncontext New {\n}`, parse);
  assert.deepEqual(end.added, [{ name: "New", context: "" }, { name: "Totals", context: "" }]);
  assert.deepEqual(putIn(billing, "invoice-paid -> mailer -> sendReceipt(invoiceId)", parse).added, [{ name: "the policy on invoice-paid", context: "" }]);
  assert.ok(end.text.trimEnd().endsWith("=> { day }"));
  assert.ok(putIn("actor A\n", "system S {\n}", parse).text.startsWith("system S {"));
  // The same name in two contexts, and nothing that tells them apart.
  const twice = "context A {\n  B -> go(id)\n    --[default]--> [x { id }]\n}\ncontext C {\n  B -> go(id)\n    --[default]--> [y { id }]\n}\n";
  assert.deepEqual(putIn(twice, "B -> go(id)\n  --[default]--> [z { id }]", parse).added, [{ name: "go", context: "" }]);
});

test("a policy without a name is known by what starts it, and is new when two could be meant", () => {
  const model = "A -> open(id)\n  --[default]--> [opened { id }]\n";
  const [mail, bill, log] = ["mail", "bill", "log"].map((x) => `opened -> ${x}er -> ${x}(id)\n`);
  const after = (mine: string, piece: string) => {
    const put = putIn(model + mine, piece, parse);
    return [parse(put.text).policies.length, put.added.length, lost(model + mine, put.text).lines.length];
  };
  assert.deepEqual(after(mail, log), [1, 0, 0]);
  assert.deepEqual(after(mail + bill, log), [3, 1, 0]);
  assert.deepEqual(after(mail, bill + log), [3, 2, 0]);
  assert.deepEqual(after("", bill + log), [2, 2, 0]);
});

test("statements that share a line cannot be put in by themselves", () => {
  assert.throws(() => putIn("actor A actor B\n", "actor A { auth: none }", parse), Apart);
});

test("the difference holds both texts, whatever they are", () => {
  const cases = [[billing, billing.replace("Admin", "Boss")], ["a\nb\nc", "c\nb\na"], ["a", ""], [large, billing], ["x\n".repeat(5200), "y\n".repeat(5200)]];
  for (const [a, b] of cases) {
    const rows = difference(a, b);
    assert.equal(rows.filter((r) => r.sign !== "+").map((r) => r.text).join("\n"), a.trimEnd());
    assert.equal(rows.filter((r) => r.sign !== "-").map((r) => r.text).join("\n"), b.trimEnd());
    for (const r of rows) if (r.words) assert.equal(r.words.map(([t]) => t).join(""), r.text);
  }
});
