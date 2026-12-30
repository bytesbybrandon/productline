'use strict';

/* #581: in one block, external, data-classification and publishes over several lines add up; a single value written twice is found, and the last one counts. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { parse, check, render } = require('../lib');
const { format } = require('../lib/format');
const { suggest, namesFrom } = require('../site/app/complete.js');

const all = (text) => check(parse(text), { profile: 'core' });
const found = (text) => all(text).filter((f) => f.rule === 'repeated-attribute').map((f) => [f.severity, f.line, f.message]);

test('external over several lines adds up, each system once', () => {
  const text = 'system Shop {\n  external: stripe (payments), sentry\n  external: carrier (shipping), sentry\n}\nstripe -> pay(id)\n  --> [paid { id }]\ncarrier -> deliver(id)\n  --> [delivered { id }]\n';
  assert.deepEqual(parse(text).system.externals, [{ name: 'stripe', role: 'payments' }, { name: 'sentry', role: '' }, { name: 'carrier', role: 'shipping' }]);
  assert.deepEqual(all(text).filter((f) => ['repeated-attribute', 'unknown-actor'].includes(f.rule)), []);
  const drawn = render(parse(text), 'context', 'svg');
  for (const name of ['stripe', 'carrier']) assert.ok(drawn.includes(name), name);
});

test('one system with two roles is found and the last role counts; a line without a role keeps the one before', () => {
  const two = 'system Shop {\n  external: stripe (payments)\n  external: Stripe (billing)\n}\n';
  assert.deepEqual(parse(two).system.externals, [{ name: 'Stripe', role: 'billing' }]);
  assert.deepEqual(found(two), [['warn', 3, 'System Shop gives "stripe" more than one role, on lines 2 and 3; the last one counts: billing']]);
  for (const text of ['system Shop {\n  external: stripe (payments)\n  external: stripe\n}\n', 'system Shop {\n  external: stripe\n  external: stripe (payments), stripe (payments)\n}\n']) {
    assert.deepEqual(parse(text).system.externals, [{ name: 'stripe', role: 'payments' }]);
    assert.deepEqual(found(text), []);
  }
});

test('an external that is not one plain name is kept as written, once', () => {
  assert.deepEqual(parse('system S {\n  external: acme corp, acme corp\n}\n').system.externals, [{ name: 'acme corp', role: '' }]);
});

test('data-classification over several lines adds up, each value once', () => {
  const text = 'system S {\n  data-classification: public, pii\n  data-classification: pci, pii\n}\n';
  assert.deepEqual(parse(text).system.dataClassification, ['public', 'pii', 'pci']);
  assert.deepEqual(found(text), []);
});

test('publishes adds up over the lines of a block and over the blocks of a context', () => {
  const text = 'context A {\n  publishes: one-made, two-made\n  publishes: two-made, three-made\n  user -> go(id)\n    --> [one-made { id }, three-made { id }, four-made { id }]\n}\ncontext A {\n  publishes: four-made\n}\ncontext B {\n  view V(id) = [one-made*(id), three-made*(id), four-made*(id)] => { id }\n}\n';
  assert.deepEqual(parse(text).contexts[0].publishes, ['one-made', 'two-made', 'three-made']);
  assert.deepEqual(all(text).filter((f) => ['repeated-attribute', 'unpublished-event'].includes(f.rule)), []);
  assert.equal(all(text.replace('  publishes: four-made\n', '')).filter((f) => f.rule === 'unpublished-event').length, 1, 'an event no line lists is still found');
});

test('a second publishes line completes the events of its context', () => {
  const text = 'context A {\n  publishes: one-made\n  publishes: \n  user -> go(id)\n    --> [one-made { id }, two-made { id }]\n}\n';
  const names = namesFrom(parse(text));
  const labels = suggest({ text, caret: text.indexOf('publishes: \n') + 11, names: () => names, forced: true }).items.map((i) => i.label);
  assert.deepEqual(labels.sort(), ['one-made', 'two-made']);
});

test('a single value of a system or context written twice is found, and the last one counts', () => {
  const sys = parse('system S {\n  team: x\n  constraint: a\n  team: y\n  constraint: b\n}\n');
  assert.deepEqual([sys.system.attrs, sys.system.constraints], [{ team: 'y' }, ['a', 'b']]);
  assert.deepEqual(sys.repeatedLines.map((r) => r.lines), [[2, 4]]);
  const says = (key) => found(`context C {\n  ${key}: one\n\n  ${key}: two\n}\n`);
  for (const key of ['description', 'role', 'owner']) assert.deepEqual(says(key), [['warn', 4, `Context C writes "${key}" more than once, on lines 2 and 4; the last one counts: two`]]);
  assert.deepEqual(found('context C {\n  role: core\n}\ncontext C {\n  role: adapter\n}\n'), [], 'two blocks are not one');
});

test('a value of an actor, service or worker written twice is found on its own line', () => {
  for (const kind of ['actor', 'service', 'worker']) {
    const text = `\n${kind} mailer { // a { note\n  kind: api, /* over\n  lines */\n  mfa, kind: worker,\n  kind: gateway\n}\n`;
    assert.equal(parse(text)[`${kind}s`][0].attributes.kind, 'gateway');
    assert.deepEqual(found(text), [['warn', 6, `${kind[0].toUpperCase()}${kind.slice(1)} mailer writes "kind" more than once, on lines 3, 5 and 6; the last one counts: gateway`]]);
  }
  assert.deepEqual(found('actor a { auth: x,\n x,\n x }\n').map((f) => f[2]), ['Actor a writes "x" more than once, on lines 2 and 3; the last one counts'], 'a short name is not looked for inside the part before');
  assert.deepEqual(found('actor a { scope: (b,\n c), d,\n d }\n').map((f) => f[2]), ['Actor a writes "d" more than once, on lines 2 and 3; the last one counts'], 'a line break inside a part counts');
  assert.deepEqual(found('actor a { mfa, mfa }\n'), [['warn', 1, 'Actor a writes "mfa" more than once, on line 1; the last one counts']]);
});

test('lines are counted through comments, and a key named like an object member is no repeat', () => {
  assert.deepEqual(found('system S { /* a\n b */ // c }\n  team: x // y\n  team: z\n}\n').map((f) => f[1]), [4]);
  assert.deepEqual(found('actor a { constructor: x }\ncontext C {\n  constructor: y\n}\n'), []);
});

test('the formatter keeps every repeated line, and the parsed output has no new key', () => {
  const text = 'system S {\n  external: a (x)\n  external: b (y)\n  team: x\n  team: y\n}\n\ncontext C {\n  publishes: one-made\n  publishes: two-made\n  role: core\n  role: adapter\n}\n';
  assert.equal(format(text).text, text);
  assert.ok(!('repeatedLines' in JSON.parse(JSON.stringify(parse(text)))));
});
