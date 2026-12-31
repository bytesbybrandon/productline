// #401: which texts are asked about before they open, and how their size is said.
import { test } from "node:test";
import assert from "node:assert/strict";
import { inWords, tooLarge } from "../src/lib/model/too-large.ts";

test("a text is too large above 8,000 lines or 400 kB, whichever comes first", () => {
  assert.equal(tooLarge(""), null);
  assert.equal(tooLarge("\n".repeat(7_999)), null);
  assert.deepEqual(tooLarge("\n".repeat(8_000)), { lines: 8_001, bytes: 8_000 });
  assert.equal(tooLarge("a".repeat(400_000)), null);
  assert.deepEqual(tooLarge("a".repeat(400_001)), { lines: 1, bytes: 400_001 });
  assert.deepEqual(tooLarge("é".repeat(200_001)), { lines: 1, bytes: 400_002 });
});

test("the size is said in round numbers", () => {
  assert.deepEqual(inWords({ lines: 30_612, bytes: 1_400_321 }), { lines: "30,600 lines", size: "1.4 MB" });
  assert.deepEqual(inWords({ lines: 8_001, bytes: 8_000 }), { lines: "8,000 lines", size: "8 kB" });
  assert.deepEqual(inWords({ lines: 1, bytes: 748_000 }), { lines: "1 line", size: "0.75 MB" });
});
