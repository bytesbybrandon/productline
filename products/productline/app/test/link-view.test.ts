// Spec 084 FR-005: what a link says after the project.
import { test } from "node:test";
import assert from "node:assert/strict";
import eventline from "eventline-axi/parser";
import { EVERYTHING, OVERVIEW } from "../src/lib/model/contexts-view.ts";
import { PROFILES, START } from "../src/lib/model/findings.ts";
import { readLinkView, withSide, writeLinkView } from "../src/lib/model/link-view.ts";

test("a view is written in eventline's form, without what every project opens with, and reads back", () => {
  assert.equal(writeLinkView({ diagram: "eventmodel", selected: null, links: false, profile: START }, null), "");
  assert.equal(START, "eventmodeling");
  assert.equal(writeLinkView({ profile: "core" }, null), "&p=core");
  const view = { diagram: "flow", selected: "cmd:a&b=c", links: true, profile: "slicerm" } as const;
  const said = writeLinkView(view, "architecture");
  assert.equal(said, "&d=flow&n=cmd%3Aa%26b%3Dc&links=1&p=slicerm&side=architecture");
  assert.deepEqual(readLinkView(`#play=abc${said}`), { view, side: "architecture" });
  assert.equal(withSide(`#play=abc${said}`, "model"), `#play=abc${said.replace("architecture", "model")}`);
  for (const { id: profile } of PROFILES) assert.equal(withSide(`#play=abc${said}`, "model", { profile }), `#play=abc${writeLinkView({ ...view, profile }, "model")}`);
});

test("what this page does not know is ignored", () => {
  for (const said of ["", "&d=board&p=toString&links=yes&n=", "&mode=dark&zoom=3&%E0%A4%A"]) assert.deepEqual(readLinkView(`#play=abc${said}`), { view: {}, side: null }, said);
});

test("the part that is shown: a context by its name, and the two views by words that no name can be", () => {
  for (const [part, said] of [["Stock", "Stock"], ["Overview", "Overview"], ["Everything", "Everything"], [OVERVIEW, "*overview"], [EVERYTHING, "*everything"]] as const) {
    assert.equal(writeLinkView({ part }, null), `&c=${said}`);
    assert.deepEqual(readLinkView(`#project=a&c=${said}`).view, { part });
  }
  assert.throws(() => eventline.parse("context *overview {\n}\n"));
  for (const said of ["&c=", "&c=*", "&c=*Overview", ""]) assert.deepEqual(readLinkView(`#project=a${said}`).view, {}, said);
  assert.equal(withSide("#play=abc&c=Stock&p=slicerm", null, { part: undefined }), "#play=abc&p=slicerm");
});
