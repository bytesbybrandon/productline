// This repository is public, and docs-steward writes the folder it ran in into .documentation: no local path may be published.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '../.documentation');
const HOME = /(?<![\w.-])(\/|[A-Z]:\\+)(home|Users)[\\/]/;

test('.documentation names the repository as "." and holds no home-folder path', () => {
  assert.ok(JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')).root === '.', '"root" in .documentation/project.json must be "."');
  const files = fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name));
  assert.deepEqual(files.filter((f) => HOME.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(dir, f)), []);
});
