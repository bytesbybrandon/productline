'use strict';

/* The commands on the landing pages of productline, archline and frontline work when pasted into an empty folder (#524): the file they download is published, and each tool reads it. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { layout } = require('../scripts/build-pages');
const pages = require('../pages.json');

const repo = path.join(__dirname, '..');
const PAGES = {
  'productline/app/landing/index.html': ['eventline', 'archline', 'frontline'],
  'productline/app/src/pages/Landing.tsx': ['archline'],
  'productline/app/src/components/frontline/landing/Last.tsx': ['frontline'],
};

/** The file in the repository that is published at `url`; eventline's site is published as it is. */
function published(url) {
  const { host, pathname } = new URL(url);
  const [source, folder] = layout(pages).find(([from]) => from === 'products/eventline/site');
  const root = `${pages.site}${folder}/`;
  assert.equal(host, pages.visits.host);
  assert.ok(pathname.startsWith(root), url);
  return path.join(repo, source, pathname.slice(root.length));
}

for (const [page, products] of Object.entries(PAGES)) {
  const text = fs.readFileSync(path.join(repo, 'products', page), 'utf8');
  const commands = [...text.matchAll(/<code[^>]*>\s*(curl .*?)\s*<\/code>/g)].map(([, code]) => code.replace(/<wbr \/>/g, '').replace(/&amp;/g, '&'));

  test(`each command on ${page} downloads a published model, and its tool reads it`, () => {
    assert.deepEqual(commands.map((c) => /npx -y (\S+)/.exec(c)[1]), products.map((p) => `${p}-axi`));
    assert.equal(text.match(/npx -y/g).length, commands.length, 'a command without its download');
    for (const command of commands) {
      const [, url, tool, args] = /^curl -sO (\S+) && npx -y (\S+) (.+)$/.exec(command);
      const file = published(url);
      assert.ok(fs.existsSync(file), `${url} is not published`);
      assert.equal(args.split(' ').at(-1), path.basename(file));
      const product = path.join(repo, 'products', tool.replace('-axi', ''));
      const bin = path.join(product, require(path.join(product, 'package.json')).bin[tool]);
      // Throws when the tool refuses the model.
      assert.match(execFileSync(process.execPath, [bin, ...args.split(' ')], { cwd: path.dirname(file), encoding: 'utf8' }), /billing\.dsl/);
    }
  });

  test(`${page} names the Node version that its tools ask for, once`, () => {
    const named = [...text.matchAll(/Node (\d+\.\d+) or later/g)].map(([, version]) => `>=${version}`);
    assert.equal(named.length, 1);
    for (const product of products) assert.equal(require(`../products/${product}/package.json`).engines.node, named[0], product);
  });
}
