'use strict';

/* The examples inside the parser's messages. The messages themselves, with their lines, are pinned in fixtures/guarantee/parse-errors.json. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parse, check } = require('../lib');
const PINNED = require('./fixtures/guarantee/parse-errors.json');

const OUTCOME = '\n  --[default]--> [done]';
const whole = (example) => example;
const command = (rest) => `Customer -> ${rest}${OUTCOME}`;
const clause = (rest) => command(`buy() ${rest}`);
const outcome = (rest) => `Customer -> buy()\n  ${rest}`;

/* Each example, and how it becomes a whole statement. */
const EXAMPLES = new Map([
  ['buy(itemId) in Order(orderId)', command],
  ['Customer -> buy(itemId)', (e) => e + OUTCOME],
  ['buy(itemId)', command],
  ['{ itemId }', (e) => `event item-bought ${e}`],
  ['@note("text")', clause],
  ['@fresh<10s>', (e) => clause(`from [Cart ${e}]`)],
  ['on [item-added]', clause],
  ['from [Cart]', clause],
  ['on [item-bought*(#customer: customerId)]', clause],
  ['--[in stock]-->', (e) => outcome(`${e} [item-bought]`)],
  ['--[default]--> [item-bought { itemId }]', outcome],
  ['--[sold out]--> reject SOLD_OUT', outcome],
  ['reject SOLD_OUT', (e) => outcome(`--[sold out]--> ${e}`)],
  ['[item-bought]', (e) => outcome(`--[default]--> ${e}`)],
  ['[item-added, item-removed]', (e) => clause(`on ${e}`)],
  ['[item-added as added]', (e) => clause(`on ${e}`)],
  ['item-bought -> mailer -> sendMail(itemId)', whole],
  ['mailer -> sendMail(itemId)', (e) => `item-bought -> ${e}`],
  ['sendMail(itemId)', (e) => `item-bought -> mailer -> ${e}`],
  ['sendMail()', (e) => `item-bought -> mailer -> ${e}`],
  ['policy P = item-bought -> mailer -> sendMail(itemId)', whole],
  ['policy Restock = item-bought -> mailer -> sendMail(itemId)', whole],
  ['every 5 minutes -> mailer -> sendMail()', whole],
  ['cron "0 * * * *" -> mailer -> sendMail()', whole],
  ['system Shop { }', whole],
  ['context Billing { }', whole],
  ['context Billing {', (e) => `${e}\n  actor Customer\n}`],
  ['actor Customer', whole],
  ['service Payments', whole],
  ['worker mailer', whole],
  ['boundary Order(orderId)', whole],
  ['view Cart(cartId) = [item-added] => { items }', whole],
  ['readmodel Cart(cartId) = [item-added] => { items }', whole],
  ['event item-added { itemId }', whole],
  ['flow Checkout { pay, ship }', whole],
  ['flow Checkout "from cart to payment" { pay, ship }', whole],
  ['scenario "sold out" {', (e) => `Customer -> buy()${OUTCOME}\n${e}\n  a customer buys the last item\n}`],
]);

for (const [example, complete] of EXAMPLES) {
  test(`the example ${example} parses`, () => { parse(complete(example)); });
}

test('every example in a message is one of these, and every one of these is in a message', () => {
  const longest = [...EXAMPLES.keys()].sort((a, b) => b.length - a.length);
  const seen = new Set();
  // The messages with a second sentence: what is wrong, then what to write.
  const advice = PINNED.map((p) => p.error).filter((m) => /never closed|, found |needs (more|something else) after it|needs what starts it|^Unexpected /.test(m)).map((m) => m.slice(m.indexOf('. ') + 2).replace(/ \(line \d+\)$/, ''));
  assert.ok(advice.length > 40, `${advice.length} messages`);
  for (const text of advice) {
    let rest = text;
    for (const e of longest) if (rest.includes(e)) { seen.add(e); rest = rest.replaceAll(e, '§'); }
    assert.doesNotMatch(rest, /\bas in (?!§)|\bas view|Write (system|context)|--\[|[^"]->/, text);
  }
  assert.deepEqual(longest.filter((e) => !seen.has(e)), []);
});

test('what a second boundary is told to write is led on by the findings, until the model has none', () => {
  const model = (event) => check(parse(`system Shop {}
actor Customer { auth: session }
boundary Order(itemId)
${event}
Customer -> buy(itemId, customerId) in Order(itemId)
  on [item-bought*(#customer: customerId) as bought]
  --[count(bought) > 2]--> reject LIMIT_REACHED
  --[default]--> [item-bought { itemId, customerId }]
`)).map((i) => `${i.rule}: ${i.message}`);
  const event = 'event item-bought { itemId, customerId }';
  assert.deepEqual(model(''), ['unknown-tag-query: Command "buy" queries tags of event "item-bought", which is not declared. Declare it with its tags: event item-bought { ... } @tags(...).']);
  assert.deepEqual(model(event), ['unknown-tag-query: Command "buy" queries tag "customer" of event "item-bought", which declares no tags. Add it to the declaration\'s @tags or query a declared tag.']);
  assert.deepEqual(model(`${event} @tags(customer: customerId)`), []);
});

test('only another boundary after a boundary gets that message', () => {
  for (const rest of ['in A(x), y', 'in A(x)', 'in A(x) on y', ', B(y)', 'in A(x) into(y)']) assert.throws(() => parse(`U -> go() ${rest}`), /needs at least one outcome/, rest);
});
