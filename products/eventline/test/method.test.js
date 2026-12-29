'use strict';

/* What Event Modeling asks for is never called wrong (spec 098). */
const test = require('node:test');
const assert = require('node:assert/strict');
const { parse, check } = require('../lib');

const rules = (text, profile = 'slicerm') => check(parse(text), { profile }).map((i) => i.rule);
const has = (text, rule) => rules(text).includes(rule);
const OUT = '\n  --[default]--> ';

const TO_DO = `guest -> pay()${OUT}[payment-requested]
readmodel ToPay() = [payment-requested*, payment-succeeded*] => {}
from [ToPay] -> processor -> process()
processor -> process()${OUT}[payment-succeeded]
`;

test('a loop is reported only when nothing in it can ever start', () => {
  const starts = {
    'a to-do list that its own outcome ticks off': TO_DO,
    'a renewal: a person starts the first round': `guest -> subscribe()${OUT}[period-started]\nreadmodel Ending() = [period-started*] => {}\nfrom [Ending] -> renewer -> renew()\nrenewer -> renew()${OUT}[period-started]\n`,
    'book and cancel: a * fact may read none': `guest -> book(id)\n  on [room-booked*(id), booking-cancelled*(id)]${OUT}[room-booked { id }]\nguest -> cancel(id)\n  on [room-booked(id)]${OUT}[booking-cancelled { id }]\n`,
    'an event from outside starts it': `a-done -> w -> b()\nw -> b()${OUT}[b-done]\nb-done -> v -> c()\nv -> c()${OUT}[c-done]\nc-done -> w -> b()\n`,
    'a person sends the command that a processor sends too': `b-done -> w -> a()\nw -> a()${OUT}[a-done]\nguest -> a()${OUT}[a-done]\na-done -> v -> b()\nv -> b()${OUT}[b-done]\n`,
    'a policy that records its events itself': `guest -> begin()${OUT}[a-done]\na-done\n  --[ok]--> [b-done]\nb-done\n  --[ok]--> [a-done]\n`,
  };
  for (const [name, text] of Object.entries(starts)) assert.ok(!has(text, 'dependency-cycle'), name);
  const stuck = {
    'two commands that need each other': `guest -> a()\n  on [b-done]${OUT}[a-done]\nguest -> b()\n  on [a-done]${OUT}[b-done]\n`,
    'two processors that nothing else starts': `b-done -> w -> a()\nw -> a()${OUT}[a-done]\na-done -> v -> b()\nv -> b()${OUT}[b-done]\n`,
    'a to-do list that only its own outcome fills': TO_DO.replace('payment-requested*, ', ''),
    'a processor behind a loop on two read models': `readmodel A() = [b-done*] => {}\nreadmodel B() = [a-done*] => {}\nfrom [A] -> w -> a()\nw -> a()${OUT}[a-done]\nfrom [B] -> v -> b()\nv -> b()${OUT}[b-done]\n`,
  };
  for (const [name, text] of Object.entries(stuck)) assert.ok(has(text, 'dependency-cycle'), name);
});

test('fields are compared only where the model states them', () => {
  const view = (event) => `guest -> pay(amount)${OUT}[${event}]\nreadmodel Sales() = [payment-made*] => { total }\n`;
  assert.ok(!has(view('payment-made'), 'unsourced-view-field'), 'the event states no fields');
  assert.ok(has(view('payment-made { amount }'), 'unsourced-view-field'));
  const twice = `guest -> pay(amount)${OUT}[payment-made { amount }]\nclerk -> book()${OUT}[payment-made]\nreadmodel Sales() = [payment-made*] => { total }\n`;
  assert.ok(!has(twice, 'unsourced-view-field'), 'one of its recordings states none');

  const event = 'unsourced-event-field';
  assert.ok(!has(`guest -> pay()${OUT}[payment-made { amount }]\n`, event), 'the command states no parameters');
  assert.ok(has(`guest -> pay(id)${OUT}[payment-made { amount }]\n`, event));
  const fact = (opened) => `guest -> open(id)${OUT}[${opened}]\nguest -> pay(id)\n  on [order-opened(id)]${OUT}[payment-made { id, amount }]\n`;
  assert.ok(!has(fact('order-opened'), event), 'a fact it needs states no fields');
  assert.ok(has(fact('order-opened { id }'), event));
  const read = (shape) => `guest -> open(id)${OUT}[order-opened { id }]\nreadmodel Orders(id) = [order-opened*(id)] => {${shape}}\nguest -> pay(id)\n  from [Orders(id)]${OUT}[payment-made { id, amount }]\n`;
  assert.ok(!has(read(''), event), 'a read model it reads states no fields');
  assert.ok(has(read(' id '), event));
  const policy = (trigger) => `guest -> open(id)${OUT}[order-opened { id }]\norder-opened${trigger}\n  --[ok]--> [order-queued { id }]\n`;
  assert.ok(!has(policy(''), event), 'a policy whose trigger lists no fields');
  assert.ok(has(policy(' { other }'), event));
});

test('a processor that a policy runs is known, and any other undeclared name is not', () => {
  assert.deepEqual(check(parse(TO_DO)).filter((i) => i.rule === 'unknown-actor').map((i) => i.message), ['"guest" in "pay" is neither a declared actor nor a system external']);
});

test('contexts are lanes until one says what it publishes', () => {
  const lanes = (line) => `context Payment {\n${line}  guest -> pay()${OUT}[payment-made]\n}\ncontext Reports {\n  readmodel Sales() = [payment-made*] => {}\n}\n`;
  assert.ok(!has(lanes(''), 'unpublished-event'));
  assert.ok(has(lanes('  publishes: payment-refunded\n'), 'unpublished-event'));
  assert.ok(!has(lanes('  publishes: payment-made\n'), 'unpublished-event'));
});

test('an event name is held to a convention only when the model sets one', () => {
  const text = `guest -> register()${OUT}[registered]\n`;
  assert.ok(!has(text, 'event-naming'));
  assert.ok(!has(`system Hotel {}\n${text}`, 'event-naming'));
  assert.ok(has(`system Hotel { event-naming: kebab }\n${text}`, 'event-naming'));
});
