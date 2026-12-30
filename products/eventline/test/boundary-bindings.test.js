'use strict';

/* Issue #67: the board labels a boundary group with the boundary name alone when its commands bind it with
 * different keys, and shows each command's own bindings on its sub-label, so no binding is lost or misattributed. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { parse, render } = require('../lib');
const { buildBoard } = require('../lib/diagram/board');

const REPRO = `boundary Order(id)
user -> a(id) in Order(id) --[default]--> [order-created { id }]
user -> b(id) in Order(otherId) --[default]--> [order-updated { id }]
`;
const SHARED = `boundary Order(id)
user -> a(id) in Order(id) --[default]--> [order-created { id }]
admin -> a(id) in Order(otherId) --[default]--> [order-updated { id }]
`;
const two = (x, y) => `user -> a(id) in Order(${x}) --[default]--> [order-created { id }]\nuser -> b(id) in Order(${y}) --[default]--> [order-updated { id }]\n`;
const board = (text) => buildBoard(parse(text), { showUnused: true });
const node = (b, id) => b.nodes.find((n) => n.id === id);
const group = (b, id) => b.groups.find((g) => g.id === id);
const draw = (text, fmt) => render(parse(text), 'eventmodel', fmt, 'light');

test('#67: the reproduction labels the group by name and shows each binding on its command', () => {
  const b = board(REPRO);
  assert.equal(b.groups.length, 1);
  const g = group(b, 'bnd:Order');
  assert.equal(g.label, 'Order');
  assert.deepEqual(g.members, ['cmd:a', 'evt:order-created', 'cmd:b', 'evt:order-updated']);
  assert.equal(node(b, 'cmd:a').sub, 'state change · in Order(id)');
  assert.equal(node(b, 'cmd:b').sub, 'state change · in Order(otherId)');
});

test('#67: SVG, Mermaid and DOT all show otherId, and none labels the group Order(id)', () => {
  for (const fmt of ['svg', 'mermaid', 'dot']) {
    const out = draw(REPRO, fmt);
    assert.match(out, /in Order\(otherId\)/, fmt);
    assert.match(out, /in Order\(id\)/, fmt);
  }
  assert.match(draw(REPRO, 'mermaid'), /subgraph g0\["Order"\]/);
  assert.match(draw(REPRO, 'dot'), /subgraph cluster_0 \{ label="Order";/);
  assert.match(draw(REPRO, 'svg'), />Order<\/text>/);
});

test('#67: matching bindings leave the board as on main', () => {
  for (const [x, y] of [['id', 'id'], [' id ', 'id'], ['sorted(a,   b)', 'sorted(a, b)']]) {
    const b = board(two(x, y));
    assert.equal(b.groups[0].label, `Order(${y})`, `${x} / ${y}`);
    assert.equal(node(b, 'cmd:a').sub, 'state change');
    assert.equal(node(b, 'cmd:b').sub, 'state change');
  }
});

test('#67: differently written expressions are not inferred equal', () => {
  const b = board(two('sorted(a,b)', 'sorted(a, b)'));
  assert.equal(b.groups[0].label, 'Order');
  assert.equal(node(b, 'cmd:a').sub, 'state change · in Order(sorted(a,b))');
  assert.equal(node(b, 'cmd:b').sub, 'state change · in Order(sorted(a, b))');
});

test('#67: an undeclared boundary and a planned card', () => {
  const ghost = board('user -> a(x) in Ghost(x) --[default]--> [x-done { x }]\nuser -> b(y) in Ghost(y) --[default]--> [y-done { y }]\n');
  assert.equal(ghost.groups[0].label, 'Ghost');
  assert.equal(node(ghost, 'cmd:b').sub, 'state change · in Ghost(y)');
  const planned = board('user -> a(id) in Order(id) @planned --[default]--> [order-created { id }]\nuser -> b(id) in Order(otherId) --[default]--> [order-updated { id }]\n');
  assert.equal(node(planned, 'cmd:a').sub, 'planned · in Order(id)');
});

test('#67: a repeat never shows a binding', () => {
  const b = board('user -> a(x) in Order(y)\n  --[default]--> [ done { x } ]\nuser -> b(x) in Order(x) @planned\non [ done(x) ]\n  --[default]--> [ more { x } ]\nmore { x }\n--[go]--> w -> a(x)');
  assert.equal(node(b, 'cmd:b').sub, 'planned · in Order(x)');
  const reps = b.nodes.filter((n) => n.repeatOf === 'cmd:b');
  assert.ok(reps.length > 0);
  for (const r of reps) assert.equal(r.sub, 'repeat · planned');
});

test('#67: the binding part is capped at 60 characters by whole bindings', () => {
  const keys = ['a'.repeat(18), 'b'.repeat(18), 'c'.repeat(18)];
  const text = keys.map((k, i) => `${i ? 'admin' : 'user'}${i} -> a(id) in Order(${k}) --[default]--> [e${i} { id }]`).join('\n');
  const sub = node(board(text), 'cmd:a').sub;
  const part = sub.slice('state change · in '.length);
  assert.equal(part, `Order(${keys[0]}) | Order(${keys[1]}) | …`);
  assert.ok(part.length <= 60);
  const long = 'x'.repeat(70);
  const one = node(board(`user -> a(id) in Order(${long}) --[default]--> [e1 { id }]\nuser -> b(id) in Order(y) --[default]--> [e2 { id }]`), 'cmd:a').sub;
  assert.equal(one, `state change · in Order(${long})`);
  const first = node(board(`user -> a(id) in Order(${long}) --[default]--> [e1 { id }]\nadmin -> a(id) in Order(y) --[default]--> [e2 { id }]`), 'cmd:a').sub;
  assert.equal(first, `state change · in Order(${long}) | …`);
});

test('#67: the group keeps its id for links', () => {
  const svg = render(parse(REPRO), 'eventmodel', 'svg', 'light', { links: true });
  assert.match(svg, /data-id="bnd:Order"/);
});

test('#67: a shared command keeps every binding of its declarations', () => {
  const b = board(SHARED);
  assert.equal(group(b, 'bnd:Order').label, 'Order');
  assert.equal(node(b, 'cmd:a').sub, 'state change · in Order(id) | Order(otherId)');
  for (const fmt of ['svg', 'mermaid', 'dot']) assert.match(draw(SHARED, fmt), /Order\(otherId\)/, fmt);
});

test('#67: a shared command bound to two boundaries shows both without changing either group label', () => {
  const b = board(`boundary Order(id)
boundary Payment(id)
user -> a(id) in Order(id) --[default]--> [order-created { id }]
admin -> a(id) in Payment(id) --[default]--> [paid { id }]
user -> b(id) in Payment(id) --[default]--> [payment-started { id }]
user -> c(id) in Order(id) --[default]--> [order-closed { id }]
`);
  assert.ok(group(b, 'bnd:Order').members.includes('cmd:a'));
  assert.equal(group(b, 'bnd:Order').label, 'Order(id)');
  assert.equal(group(b, 'bnd:Payment').label, 'Payment(id)');
  assert.equal(node(b, 'cmd:a').sub, 'state change · in Order(id) | Payment(id)');
  assert.equal(node(b, 'cmd:b').sub, 'state change');
  assert.equal(node(b, 'cmd:c').sub, 'state change');
});

/* Issue #371: a command that also decides by a tag outside its own bracket says so under its box. */
const PAY = (where, on) => `actor admin
boundary Payment(txId)
event payment-queued { payeeId, txId } @tags(payee: payeeId, tx: txId)
event payment-disbursed { payeeId, txId } @tags(payee: payeeId, tx: txId, pair: sorted(payeeId, txId))
admin -> pay(payeeId, txId)${where}
  on [payment-queued(txId), payment-disbursed*(txId) as done, ${on}]
  --[count(done) > 0]--> reject ALREADY_PAID
  --[count(paid) >= 3]--> reject PAYEE_LIMIT
  --[default]--> [payment-disbursed { payeeId, txId }]
`;
const also = (text) => node(board(text), 'cmd:pay').notes.filter((n) => n.startsWith('also decides on'));
const BY_PAYEE = 'payment-disbursed*(#payee: payeeId, window: 1d) as paid';

test('#371: a tag queried by a value that is no key of the boundary is noted, once, in every format', () => {
  assert.deepEqual(also(PAY(' in Payment(txId)', BY_PAYEE)), ['also decides on #payee']);
  assert.deepEqual(also(PAY(' in Payment(txId)', `payment-queued*(#payee: payeeId), ${BY_PAYEE}`)), ['also decides on #payee']);
  assert.deepEqual(also(PAY(' in Payment(txId)', 'payment-disbursed*(#payee: payeeId, #pair: sorted(payeeId, txId)) as paid')), ['also decides on #payee, #pair']);
  for (const [fmt, tag] of [['svg', '#payee'], ['mermaid', '#35;payee'], ['dot', '#payee']]) assert.ok(draw(PAY(' in Payment(txId)', BY_PAYEE), fmt).includes(`also decides on ${tag}`), fmt);
});

test('#371: a tag whose value is a key of the boundary, however it is spaced, is not noted', () => {
  assert.deepEqual(also(PAY(' in Payment(txId)', 'payment-disbursed*(#tx: txId) as paid')), []);
  assert.deepEqual(also(PAY(' in Payment(sorted(payeeId,txId))', 'payment-disbursed*(#pair: sorted(payeeId, txId)) as paid')), []);
});

test('#371: a command in no boundary has no bracket to reach past, so nothing is noted', () => {
  assert.deepEqual(also(PAY('', BY_PAYEE)), []);
});
