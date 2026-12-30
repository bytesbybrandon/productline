import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

// vite.config.ts puts only the version of eventline's package.json in the page, so any other field would be undefined there.
test("eventline's engine reads only the version from its package.json", () => {
  const installed = path.dirname(createRequire(import.meta.url).resolve("eventline-axi/package.json"));
  for (const root of [installed, path.resolve(import.meta.dirname, "../../../eventline")]) {
    const reads = fs.readdirSync(path.join(root, "lib"), { recursive: true })
      .filter((file) => /\.[cm]?js$/.test(file))
      .flatMap((file) => fs.readFileSync(path.join(root, "lib", file), "utf8").split("\n"))
      .filter((line) => /["'`][^"'`]*package\.json["'`]/.test(line));
    assert.ok(reads.length, `${root}: nothing reads package.json, so the plugin engine-version can go`);
    for (const line of reads) assert.match(line, /^const \{ version \} = require\('[./]+\/package\.json'\);$/, root);
  }
});
