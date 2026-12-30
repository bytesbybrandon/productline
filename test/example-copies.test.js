'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

/* The same model without what a product adds to it: archline's @arch hints, frontline's marked lines, comments and indentation. */
const plain = (text) => text.split('\n').filter((l) => !l.includes('// frontline variant'))
  .map((l) => l.replace(/\s*@arch\.\w+(\([^)]*\))?/g, '').replace(/\/\/.*/, '').trim()).filter(Boolean);

const COPIES = {
  billing: ['products/archline/test/fixtures/cli/billing.dsl', 'products/frontline/test/fixtures/billing.dsl', 'products/productline/app/src/examples/frontline/billing.dsl', 'products/productline/test/fixtures/billing.dsl', 'specs/068-frontline/examples/billing.dsl'],
  'twitter-pure': ['products/frontline/test/fixtures/twitter-pure.dsl', 'products/productline/app/src/examples/frontline/twitter-pure.dsl', 'specs/068-frontline/examples/twitter-pure.dsl'],
};
const VARIANTS = {
  billing: ['products/frontline/test/fixtures/billing-front.dsl', 'specs/068-frontline/examples/billing-front.dsl'],
  'twitter-pure': ['products/archline/test/fixtures/twitter-pure.dsl', 'products/productline/app/src/examples/twitter-pure.dsl', 'products/frontline/test/fixtures/twitter-ui.dsl', 'products/productline/app/src/examples/frontline/twitter-ui.dsl', 'specs/068-frontline/examples/twitter-ui.dsl'],
  'rate-limiter': ['products/archline/test/fixtures/rate-limiter.dsl', 'products/productline/app/src/examples/rate-limiter.dsl'],
  'payment-webhook': ['products/productline/app/src/examples/payment-webhook.dsl'],
};

test("every copy of an example model equals eventline's example (#507)", () => {
  for (const [name, files] of Object.entries(COPIES)) for (const f of files) assert.equal(read(f), read(`products/eventline/examples/${name}.dsl`), f);
});

test("every example with a product's own additions is eventline's example without them (#507)", () => {
  for (const [name, files] of Object.entries(VARIANTS)) for (const f of files) assert.deepEqual(plain(read(f)), plain(read(`products/eventline/examples/${name}.dsl`)), f);
});
