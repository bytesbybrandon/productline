// Spec 074 research R3: the ported highlighter gives the same HTML as eventline's playground, line for line, until lane B3
// retires the original. The original is cut out of playground.js by its markers and evaluated here.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { changedLines, hlLine, paint } from "../src/lib/model/highlight.ts";

const eventline = new URL("../../../eventline/", import.meta.url);
const source = fs.readFileSync(new URL("site/playground.js", eventline), "utf8");
const cut = (from: string, to: string) => {
  const a = source.indexOf(from);
  const b = source.indexOf(to, a);
  assert.ok(a >= 0 && b > a, `marker ${from} not found in playground.js`);
  return source.slice(a, b);
};
const original = new Function(
  `${cut("  const esc = (s) =>", "\n  /* The block comments of the last text painted")}\n` +
    `${cut("  function paint(text, spans) {", "\n\n")}\nreturn { hlLine, paint };`,
)() as { hlLine: (l: string) => string; paint: (t: string, s: [number, number][]) => string };
const { blockComments } = createRequire(import.meta.url)(new URL("lib/comments.js", eventline).pathname);

const examples = fs.readdirSync(new URL("examples/", eventline)).filter((f) => f.endsWith(".dsl"));
const texts = [
  ...examples.map((f) => fs.readFileSync(new URL(`examples/${f}`, eventline), "utf8")),
  'system Shop {\n  /* a block\n  comment */ actor User // and a "line" one\n}\n@arch.cache #id "str\\"ing" -> placeOrder(id)',
];

/** The same HTML with a comment over several lines as one span for each of them. */
const lineByLine = (html: string) => html.replace(/<span class="t-cm">[^<]*<\/span>/g, (span) => span.replaceAll("\n", '</span>\n<span class="t-cm">'));

test("a setting of the system block is plain, and an event is not", () => {
  assert.equal(hlLine("  event-naming: kebab"), "  event-naming: kebab");
  assert.match(hlLine("  publishes: tool-taken"), /<span class="t-ev">tool-taken<\/span>/);
});

test("every line of every example highlights as playground.js does", () => {
  assert.ok(examples.length > 3);
  for (const text of texts) {
    for (const line of text.split("\n")) assert.equal(hlLine(line), original.hlLine(line), line);
    const spans = blockComments(text).spans;
    assert.equal(paint(text, spans), lineByLine(original.paint(text, spans)));
  }
});

test("after any edit the changed lines give the full highlight, and each line stands alone (#443)", () => {
  let seed = 443;
  const upTo = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const full = (text: string) => lineByLine(original.paint(text, blockComments(text).spans)).split("\n");
  const pasted = ["x", "\n", "\n\n", "/*", "*/", "/* two\nlines */", "//", '"', "a -> b(c)\n  --> [d-e { c }]\n", "&<b>", ""];
  let few = 0;
  for (const start of texts) {
    let text = start;
    const undo = [text];
    const page = full(text);
    for (let i = 0; i < 60; i++) {
      const at = upTo(text.length + 1);
      if (i % 10 === 9) text = undo[upTo(undo.length)];
      else if (i % 25 === 24) text = texts[upTo(texts.length)]; // another model in its place
      else text = text.slice(0, at) + pasted[upTo(pasted.length)] + text.slice(at + upTo(4) * upTo(40));
      undo.push(text);
      const now = paint(text, blockComments(text).spans).split("\n");
      const { from, gone, come } = changedLines(page, now);
      if (come.length < now.length / 2) few++;
      page.splice(from, gone, ...come);
      assert.deepEqual(page, full(text));
      for (const line of come) assert.equal(line.split("<span").length, line.split("</span>").length, line);
    }
  }
  assert.ok(few > texts.length * 20, "most edits leave most lines as they are");
  assert.deepEqual(changedLines(["a", "b", "c"], ["a", "b", "c"]), { from: 3, gone: 0, come: [] });
  assert.deepEqual(changedLines(["a", "a"], ["a", "a", "a"]), { from: 2, gone: 0, come: ["a"] });
});
