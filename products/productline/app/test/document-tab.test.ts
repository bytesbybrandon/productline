// archline spec 014: one document, two tabs. The store is one browser storage; each tab hears the other's saves when `hear` runs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createDocumentTab, type Stored, type Texts } from "../src/lib/document-tab.ts";

interface Doc { d: string }

function browser(first: Stored | null = null) {
  const s = { doc: first, other: null as string | null, texts: undefined as Texts | undefined, aside: [] as string[], full: false, blocked: false, writes: 0 };
  const open = (changed?: string) => {
    const saved = s.doc && s.doc.text !== "bad" ? s.doc : null;
    const start = { d: changed ?? saved?.text ?? "baseline" };
    return createDocumentTab<Doc>({
      read: () => (s.blocked ? "failed" : s.doc),
      decode: (text) => (text === "bad" ? null : { d: text }),
      encode: (doc) => doc.d,
      write: (rev, doc) => { if (s.full || s.blocked) return false; s.doc = { rev, text: doc.d }; s.writes++; return true; },
      keep: (doc, texts) => { if (s.full || s.blocked) return false; s.other = doc.d; s.texts = texts; return true; },
      setAside: () => { if (s.full) return false; s.aside.push(s.doc!.text); return true; },
    }, { doc: start, previous: changed !== undefined && saved ? { d: saved.text } : undefined, saved, failed: s.blocked }, () => {});
  };
  return { s, open };
}
const shows = (tab: { view: { present: Doc } }) => tab.view.present.d;

test("opening writes nothing, and the first save is one revision higher", () => {
  const { s, open } = browser({ rev: 0, text: "old" });
  const a = open();
  assert.equal(s.writes, 0);
  assert.equal(shows(a), "old");
  a.commit({ d: "new" });
  assert.deepEqual(s.doc, { rev: 1, text: "new" });
  a.commit({ d: "newer" });
  assert.equal(s.doc!.rev, 2);
});

test("a tab with nothing unsaved takes the other's save as an Undo step and writes nothing back", () => {
  const { s, open } = browser({ rev: 3, text: "x" });
  const [a, b] = [open(), open()];
  a.commit({ d: "xa" });
  b.heard();
  assert.equal(shows(b), "xa");
  assert.equal(b.view.unsaved, false);
  assert.deepEqual(b.view.past, [{ d: "x" }]);
  assert.equal(s.writes, 1);
  b.commit({ d: "xab" });
  a.heard();
  assert.equal(shows(a), "xab");
});

test("an untouched tab on an empty browser takes a first save, with or without a revision", () => {
  for (const rev of [0, 1]) {
    const { s, open } = browser();
    const a = open();
    s.doc = { rev, text: "x" };
    a.heard();
    assert.equal(shows(a), "x");
    assert.equal(a.view.clash, false);
  }
});

test("another document under the same, a lower or no revision is a clash", () => {
  for (const rev of [2, 1, 0]) {
    const { s, open } = browser({ rev: 1, text: "x" });
    const a = open();
    a.commit({ d: "mine" });
    s.doc = { rev, text: "theirs" };
    a.heard();
    assert.equal(a.view.clash, true);
    assert.equal(shows(a), "mine");
    assert.equal(s.doc.text, "theirs");
  }
});

test("a save the tab has not heard of is seen by its next change", () => {
  const { s, open } = browser({ rev: 1, text: "x" });
  const a = open();
  s.doc = { rev: 2, text: "theirs" };
  a.commit({ d: "mine" });
  assert.equal(a.view.clash, true);
  assert.equal(s.doc.text, "theirs");
  // Changes go on, unsaved, until the person chooses.
  a.commit({ d: "mine more" });
  assert.equal(s.doc.text, "theirs");
  a.keepMine();
  assert.deepEqual(s.doc, { rev: 3, text: "mine more" });
  assert.equal(s.other, "theirs");
  assert.deepEqual([a.view.clash, a.view.unsaved], [false, false]);
});

test("Load the other keeps this tab's document, and Undo back to it asks", () => {
  const { s, open } = browser({ rev: 1, text: "x" });
  const a = open();
  s.doc = { rev: 2, text: "theirs" };
  a.commit({ d: "mine" });
  a.loadOther();
  assert.equal(shows(a), "theirs");
  assert.equal(s.other, "mine");
  a.undo();
  assert.deepEqual([shows(a), a.view.clash, s.doc.text], ["mine", true, "theirs"]);
  // Redo is a way back without choosing.
  a.redo();
  assert.deepEqual([shows(a), a.view.clash, a.view.unsaved], ["theirs", false, false]);
});

test("Load the other keeps the texts with an error beside this tab's document, and says when it could not", () => {
  const { s, open } = browser({ rev: 1, text: "x" });
  const a = open();
  s.doc = { rev: 2, text: "theirs" };
  a.heard(true);
  assert.equal(a.view.clash, true);
  s.full = true;
  assert.equal(a.loadOther({ arch: "half a li" }), false);
  assert.deepEqual([shows(a), a.view.clash, s.texts], ["x", true, undefined]);
  s.full = false;
  assert.equal(a.loadOther({ arch: "half a li" }), true);
  assert.deepEqual([shows(a), s.other, s.texts], ["theirs", "x", { arch: "half a li" }]);
  // With nothing to load, this tab's document is saved and the text stays where it is.
  s.doc = null;
  assert.equal(a.loadOther({ arch: "half a li" }), false);
});

test("Undo of this tab's own step on the other's document saves; the step before it asks", () => {
  const { s, open } = browser({ rev: 1, text: "x" });
  const a = open();
  s.doc = { rev: 2, text: "theirs" };
  a.heard();
  a.commit({ d: "theirs, and mine" });
  a.undo();
  assert.deepEqual([a.view.clash, s.doc!.text], [false, "theirs"]);
  a.undo();
  assert.deepEqual([a.view.clash, s.doc!.text], [true, "theirs"]);
  a.keepMine();
  assert.deepEqual([s.doc!.text, s.other], ["x", "theirs"]);
});

test("the same document from both tabs is no clash", () => {
  const { s, open } = browser({ rev: 1, text: "x" });
  const a = open();
  s.doc = { rev: 2, text: "same" };
  a.commit({ d: "same" });
  assert.deepEqual([a.view.clash, a.view.unsaved, s.writes], [false, false, 0]);
});

test("a stored document that can't be read is never taken, and is set aside before a save replaces it", () => {
  const { s, open } = browser({ rev: 1, text: "x" });
  const a = open();
  s.doc = { rev: 2, text: "bad" };
  a.heard();
  assert.equal(shows(a), "x");
  s.full = true;
  a.commit({ d: "mine" });
  assert.deepEqual([a.view.failed, s.doc.text], [true, "bad"]);
  s.full = false;
  a.commit({ d: "mine more" });
  assert.deepEqual([s.doc!.text, s.aside], ["mine more", ["bad"]]);
});

test("a full browser replaces nothing, and a failed save becomes a clash when the other tab saves", () => {
  const { s, open } = browser({ rev: 1, text: "x" });
  const a = open();
  s.full = true;
  a.commit({ d: "mine" });
  assert.deepEqual([a.view.failed, a.view.unsaved, s.doc!.text], [true, true, "x"]);
  s.doc = { rev: 2, text: "theirs" };
  a.heard();
  assert.equal(a.view.clash, true);
  for (const choose of [a.keepMine, a.loadOther]) {
    choose();
    assert.deepEqual([shows(a), a.view.clash, a.view.failed, s.doc.text], ["mine", true, true, "theirs"]);
  }
  s.full = false;
  a.keepMine();
  assert.deepEqual([s.doc.text, s.other, a.view.failed], ["mine", "theirs", false]);
});

test("a browser that blocks storage keeps the work and says so", () => {
  const { s, open } = browser();
  s.blocked = true;
  const a = open();
  assert.deepEqual([a.view.failed, a.view.unsaved], [true, false]);
  a.commit({ d: "mine" });
  a.heard();
  assert.deepEqual([shows(a), a.view.failed, a.view.unsaved], ["mine", true, true]);
  s.blocked = false;
  a.commit({ d: "mine more" });
  assert.deepEqual([a.view.failed, s.doc!.text], [false, "mine more"]);
});

test("a choice after storage was cleared saves this tab's document", () => {
  for (const choose of ["keepMine", "loadOther"] as const) {
    const { s, open } = browser({ rev: 1, text: "x" });
    const a = open();
    s.doc = { rev: 2, text: "theirs" };
    a.commit({ d: "mine" });
    s.doc = null;
    a.heard();
    a[choose]();
    assert.deepEqual([s.doc!.text, a.view.clash, s.other], ["mine", false, null]);
  }
});

test("a share link is a change: it is saved, and Undo saves the one before", () => {
  const { s, open } = browser({ rev: 1, text: "x" });
  const a = open("shared");
  a.save();
  assert.deepEqual(s.doc, { rev: 2, text: "shared" });
  a.undo();
  assert.deepEqual(s.doc, { rev: 3, text: "x" });
});

test("choosing over a save without a revision does not lower the revision", () => {
  const { s, open } = browser({ rev: 5, text: "x" });
  const [a, b] = [open(), open()];
  s.doc = { rev: 0, text: "old tab" };
  a.heard();
  a.keepMine();
  assert.deepEqual(s.doc, { rev: 6, text: "x" });
  b.heard();
  assert.equal(b.view.clash, false);
});

test("Undo keeps the last 100 steps", () => {
  const { open } = browser();
  const a = open();
  for (let i = 0; i < 105; i++) a.commit({ d: `${i}` });
  assert.equal(a.view.past.length, 100);
  a.commit(a.view.present);
  assert.equal(a.view.past.length, 100);
});

test("spec 091 FR-004: a run of typing is one step, saved once when it ends", () => {
  const { s, open } = browser({ rev: 1, text: "x" });
  const tab = open();
  for (const d of ["xa", "xab", "xabc"]) {
    assert.deepEqual(tab.runStart(), { d: "x" });
    tab.type({ d });
  }
  assert.equal(shows(tab), "xabc");
  assert.equal(s.writes, 0);
  tab.endRun();
  tab.endRun();
  assert.equal(s.writes, 1);
  assert.deepEqual(tab.view.past, [{ d: "x" }]);
  tab.type({ d: "xabcd" });
  tab.undo();
  assert.equal(shows(tab), "xabc");
  tab.undo();
  assert.equal(shows(tab), "x");
  assert.equal(s.doc!.text, "x");
});

test("a run that ends where it started is no step, and any other change ends a run", () => {
  const { s, open } = browser({ rev: 1, text: "x" });
  const tab = open();
  const start = tab.view.present;
  tab.type({ d: "xa" });
  tab.type(start);
  tab.endRun();
  assert.deepEqual([tab.view.past, s.writes], [[], 0]);
  tab.type({ d: "xb" });
  tab.commit({ d: "xb moved" });
  assert.deepEqual(tab.view.past, [{ d: "x" }, { d: "xb" }]);
  assert.equal(s.doc!.text, "xb moved");
});

test("another tab's save is asked about while this one types, or holds a text that is in no document", () => {
  for (const typing of [true, false]) {
    const { s, open } = browser({ rev: 1, text: "x" });
    const [a, b] = [open(), open()];
    if (typing) a.type({ d: "xa" });
    b.commit({ d: "xb" });
    a.heard(!typing);
    assert.equal(a.view.clash, true);
    assert.equal(s.doc!.text, "xb");
  }
});
