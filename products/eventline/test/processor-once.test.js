'use strict';

/* A processor that sends its own command is drawn once, above that command (spec 098, part 12). */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parse } = require('../lib');
const { buildBoard } = require('../lib/diagram/board');
const { linkMap } = require('../lib/diagram/links');
const { render } = require('../lib');
const entry = require('../lib/parse');

const board = (text, opts) => buildBoard(parse(text), opts);
const boxes = (b, label) => b.nodes.filter((n) => n.lane === 'actor' && n.label === label);
const col = (b, id) => b.nodes.find((n) => n.id === id).col;
const arrows = (b, id) => b.edges.filter((e) => e.from === id || e.to === id).map((e) => `${e.from} > ${e.to} ${e.kind}${e.label ? ` ${e.label}` : ''}`);
const LIST = 'guest -> order\n  --> [ordered]\n\nreadmodel ToShip = [ordered*, shipped*]\n';

test('one box, with the read model\'s arrow up to it and one arrow down', () => {
  const b = board(`${LIST}\nfrom [ToShip] -> shipper -> ship\n\nshipper -> ship\n  --> [shipped]`);
  const [box, ...more] = boxes(b, 'shipper');
  assert.deepEqual(more, []);
  assert.deepEqual([box.kind, box.sub, box.col, box.ranges], ['policy', 'automation', col(b, 'cmd:ship'), [[6, 6]]]);
  assert.ok(col(b, 'view:ToShip') < box.col);
  assert.deepEqual(arrows(b, box.id), ['view:ToShip > actor:ship reads', 'actor:ship > cmd:ship invokes']);
});

test('its arrow says the arguments and how the command is started', () => {
  const b = board('ordered -> shipper -> ship(orderId)\n\nshipper -> ship(orderId) @trigger(name="Nightly run")\n  --> [shipped]');
  assert.deepEqual(arrows(b, 'actor:ship'), ['evt:ordered > actor:ship triggers', 'actor:ship > cmd:ship invokes orderId · Nightly run']);
});

test('somebody else who sends the command keeps a box beside it', () => {
  const b = board(`${LIST}\nfrom [ToShip] -> shipper -> ship\n\nclerk -> ship\n  --> [shipped]\n\nshipper -> ship\n  --> [shipped]`);
  assert.deepEqual(b.nodes.filter((n) => n.lane === 'actor').map((n) => [n.id, n.label, n.kind]), [['actor:order', 'guest', 'actor'], ['actor:ship', 'clerk', 'actor'], ['actor:ship@shipper', 'shipper', 'policy']]);
  assert.deepEqual(arrows(b, 'actor:ship@shipper').at(-1), 'actor:ship@shipper > cmd:ship invokes');
});

test('a processor that sends two commands stands above each', () => {
  const b = board(`${LIST}\nfrom [ToShip] -> shipper -> ship\nfrom [ToShip] -> shipper -> print\n\nshipper -> ship\n  --> [shipped]\n\nshipper -> print\n  --> [label-printed]`);
  assert.deepEqual(boxes(b, 'shipper').map((n) => n.col).sort(), [col(b, 'cmd:ship'), col(b, 'cmd:print')].sort());
});

test('a named policy, a processor that records events and one that sends somebody else\'s command keep their own box', () => {
  const SHIP = '\n\nshipper -> ship\n  --> [shipped]';
  assert.deepEqual(board(`policy P = ordered -> shipper -> ship${SHIP}`).nodes.filter((n) => n.lane === 'actor').map((n) => n.id), ['actor:ship', 'policy:P']);
  assert.deepEqual(board(`shipped -> shipper -> [label-filed]${SHIP}`).nodes.filter((n) => n.lane === 'actor').map((n) => n.id), ['actor:ship', 'pol:shipper']);
  assert.deepEqual(board(`ordered -> mailer -> ship${SHIP}`).nodes.filter((n) => n.lane === 'actor').map((n) => n.id), ['actor:ship', 'pol:mailer']);
});

test('the board of one context draws the processor beside the command of the other', () => {
  const text = 'context Sales {\n  publishes: ordered\n  guest -> order\n    --> [ordered]\n  ordered -> biller -> bill\n}\ncontext Billing {\n  biller -> bill\n    --> [billed]\n}';
  const sales = board(text, { context: 'Sales' });
  assert.equal(boxes(sales, 'biller')[0].kind, 'policy');
  assert.ok(boxes(sales, 'biller')[0].col < col(sales, 'cmd:bill'));
  const billing = board(text, { context: 'Billing' });
  assert.deepEqual(arrows(billing, 'actor:bill'), ['actor:bill > cmd:bill triggers']);
});

test('the @link of the automation is on the one box', () => {
  const map = linkMap(parse(`${LIST}\nfrom [ToShip] @link(url="https://example.com/shipping") -> shipper -> ship\n\nshipper -> ship\n  --> [shipped]`));
  assert.deepEqual(map.eventmodel['actor:ship'].map((l) => l.url), ['https://example.com/shipping']);
});

/* The playground's own caret code, on the boxes of a drawing. */
const PLAYGROUND = fs.readFileSync(path.join(__dirname, '..', 'site', 'playground.js'), 'utf8');
function boxAtLine(text, line) {
  const part = (name) => new RegExp(`^    function ${name}\\([\\s\\S]*?^    }`, 'm').exec(PLAYGROUND)[0];
  const nodes = new Map([...render(parse(text), 'eventmodel').matchAll(/<g class="nd"[^>]*? data-id="([^"]*)" data-kind="([^"]*)" data-label="([^"]*)"(?: data-lines="([^"]*)")?/g)]
    .map(([, id, kind, label, lines]) => [id, { dataset: { kind, label, lines } }]));
  const selectionStart = text.split('\n').slice(0, line - 1).join('\n').length + 1;
  const code = `${/^    const closer = .*$/m.exec(PLAYGROUND)[0]}\n${part('rangesOf')}\n${part('nodeAtCaret')}\nreturn nodeAtCaret();`;
  return new Function('pgBoard', 'pgEl', code)({ tracer: { nodes } }, { text: { value: text, selectionStart } });
}

test('the caret on the command of a processor selects the command, and on its policy the processor', () => {
  const text = `${LIST}\nfrom [ToShip] -> shipper -> ship\nfrom [ToShip] -> shipper -> print\n\nshipper -> ship\n  --> [shipped]\n\nshipper -> print\n  --> [label-printed]\n`;
  assert.deepEqual([6, 7, 9, 12].map((n) => boxAtLine(text, n)), ['actor:ship', 'actor:print', 'cmd:ship', 'cmd:print']);
  assert.equal(boxAtLine('// a person\nguest -> order\n  --> [ordered]\n', 2), 'cmd:order');
});

test('a processor that two policies start carries the lines of both, and none of its command', () => {
  const b = board('ordered -> shipper -> ship\npaid -> shipper -> ship\n\nshipper -> ship\n  --> [shipped]');
  assert.deepEqual(boxes(b, 'shipper').map((n) => n.ranges), [[[1, 1], [2, 2]]]);
});

test('the parser entry gives the box of a policy rule before the board is drawn', () => {
  const text = `${LIST}\nfrom [ToShip] -> shipper -> ship\nordered -> mailer -> [mail-sent]\npolicy P = paid -> biller -> [billed]\nshipped\n  --[urgent]--> [filed]\n\nclerk -> ship\n  --> [shipped]\n\nshipper -> ship\n  --> [shipped]`;
  const model = entry.parse(text);
  const ids = model.policies.flatMap((p) => p.rules.map((_, i) => entry.ruleBoxId(model, p, i)));
  assert.deepEqual(ids, ['actor:ship@shipper', 'pol:mailer', 'policy:P', 'auto:9:0']);
  const drawn = new Set(board(text).nodes.map((n) => n.id));
  assert.deepEqual(ids.filter((id) => !drawn.has(id)), []);
});

test('the parser entry gives the box of the actor that sends a command (#502)', () => {
  const ids = (text) => {
    const model = entry.parse(text);
    const out = model.commands.map((c) => entry.senderBoxId(model, c));
    const drawn = new Map(board(text).nodes.map((n) => [n.id, n]));
    model.commands.forEach((c, i) => assert.equal(drawn.get(out[i]).label.toLowerCase(), c.actor.toLowerCase(), `${out[i]} is the box of ${c.actor}`));
    return out;
  };
  const sends = (...actors) => actors.map((a) => `${a} -> addRoom\n  --> [room-added]`).join('\n\n');
  assert.deepEqual(ids(sends('clerk', 'manager')), ['actor:addRoom', 'actor:addRoom@manager']);
  assert.deepEqual(ids(sends('clerk', 'Manager', 'manager', 'Clerk')), ['actor:addRoom', 'actor:addRoom@manager', 'actor:addRoom@manager', 'actor:addRoom'], 'two spellings that differ by case are one sender');
  assert.deepEqual(ids(`context A {\n${sends('clerk')}\n}\ncontext B {\n${sends('clerk', 'manager')}\n}`), ['actor:A.addRoom', 'actor:B.addRoom', 'actor:B.addRoom@manager'], 'a name that two contexts share');
});
