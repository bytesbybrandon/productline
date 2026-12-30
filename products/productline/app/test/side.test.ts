// Spec 078 FR-035: the project and its side in the address.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PROFILES } from "../src/lib/model/findings.ts";
import { readLinkView, writeLinkView } from "../src/lib/model/link-view.ts";
import { placeIn, readAddress, sideOf, writeAddress } from "../src/lib/model/side.ts";

test("an address holds the project and its side, and reads back", () => {
  assert.equal(writeAddress("a b&c", null), "#project=a%20b%26c");
  assert.equal(writeAddress("a", "architecture"), "#project=a&side=architecture");
  for (const [id, side] of [["a b&c=", "model"], ["x", null]] as const) assert.deepEqual(readAddress(writeAddress(id, side)), { id, side });
});

test("other addresses name no project, and a damaged one is no error", () => {
  for (const hash of ["", "#model", "#diagram-region", "#project=", "#project=%E0%A4%A"]) assert.deepEqual(readAddress(hash), { id: null, side: null }, hash);
});

test("a side the project does not have, or nobody knows, shows Model", () => {
  const all = ["model", "architecture", "screens"] as const;
  assert.equal(sideOf("architecture", all), "architecture");
  assert.equal(sideOf("screens", all), "screens");
  assert.equal(sideOf("architecture", ["model", "screens"]), "model");
  assert.equal(sideOf("room", all), "model");
  assert.equal(sideOf(null, all), "model");
});

test("spec 086 FR-004: the place on Screens follows its side, in a project's address and in a link's", () => {
  const place = "screen=Plans+%26+more&level=design";
  assert.equal(writeAddress("a", "screens", place), `#project=a&side=screens&${place}`);
  assert.equal(writeAddress("a", "model", place), "#project=a&side=model");
  for (const hash of [writeAddress("a", "screens", place), `#share=abc&d=flow&side=screens&${place}`]) assert.equal(placeIn(hash), place);
  assert.equal(placeIn("#project=a&side=screens"), "");
});

test("the chosen checks stand beside the side, and the start set is not written (spec 098)", () => {
  for (const { id: p } of PROFILES) {
    const hash = writeAddress("a", "screens", "screen=B", { profile: p });
    const said = writeLinkView({ profile: p }, null);
    assert.equal(hash, `#project=a${said}&side=screens&screen=B`);
    assert.deepEqual(readAddress(hash), { id: "a", side: "screens" });
    assert.equal(readLinkView(hash).view.profile, said ? p : undefined);
  }
  // A practice attempt starts with another set, which is the one left out there.
  assert.equal(writeAddress("a", null, "", { profile: "core" }, "core"), "#project=a");
  assert.equal(writeAddress("a", null, "", { profile: "eventmodeling" }, "core"), "#project=a&p=eventmodeling");
});
