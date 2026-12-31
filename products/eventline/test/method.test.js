'use strict';

/* What Event Modeling asks for is never called wrong (spec 098). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parse, check, render, RULES } = require('../lib');
const { resolve } = require('../lib/rules/profiles');
const { buildBoard } = require('../lib/diagram/board');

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

/* A sync in both directions: the CRM reports a change, and our own merge records one too. */
const SYNC = (source) => `event contact-changed${source}
readmodel ToCopy() = [contact-changed*] => {}
from [ToCopy] -> copier -> copyContact()
copier -> copyContact()${OUT}[contact-copied]
contact-copied -> merger -> mergeContact()
merger -> mergeContact()${OUT}[contact-changed]
`;

test('a loop whose event also comes from outside is silent; one with no start in the model is a hint, and a warning for the opinionated', () => {
  const at = (text, profile) => check(parse(text), { profile }).filter((f) => f.rule === 'dependency-cycle').map((f) => f.severity);
  const levels = (text) => ['core', 'eventmodeling', 'opinionated', 'slicerm'].map((p) => at(text, p).join());
  const renewal = `readmodel Ending() = [period-started*] => {}\nfrom [Ending] -> renewer -> renew()\nrenewer -> renew()${OUT}[period-started]\n`;
  const deadlock = `guest -> a()\n  on [b-done]${OUT}[a-done]\nguest -> b()\n  on [a-done]${OUT}[b-done]\n`;
  const HINT = ['info', 'info', 'warn', 'warn'];
  const NONE = ['', '', '', ''];
  assert.deepEqual(levels(SYNC(' @source(system="CRM")')), NONE);
  assert.deepEqual(levels(SYNC('')), HINT, 'the model does not say that it comes from outside');
  assert.deepEqual(levels(SYNC(' @source(version="v2")')), HINT, 'no system is named');
  assert.deepEqual(levels(renewal), HINT, 'the step that starts the first period is missing');
  assert.deepEqual(levels(`event period-started @source(system="Old shop")\n${renewal}`), NONE);
  assert.deepEqual(levels(`guest -> subscribe()${OUT}[period-started]\n${renewal}`), NONE);
  assert.deepEqual(levels(deadlock), HINT);
  assert.equal(check(parse(deadlock)).find((f) => f.rule === 'dependency-cycle').message, 'command "a", command "b" wait on each other, and nothing in the model starts them. Add a first step, or @source(system="...") on an event that comes from outside');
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

/* Outside events: something that the system hears about and does not record itself. */
const board = (text, profile = 'eventmodeling') => buildBoard(parse(text), { profile });
const node = (b, id) => b.nodes.find((n) => n.id === id);
const arrow = (b, from, to) => b.edges.find((e) => e.from === from && e.to === to);
const colOf = (b, id) => node(b, id).col;

test('an outside event starts a processor straight, and no rule asks for a read model between them', () => {
  const outside = 'guest-seen -> translator -> locate()\ntranslator -> locate()\n  --[default]--> [guest-located]\n';
  const b = board(outside);
  assert.equal(node(b, 'implied:guest-seen'), undefined);
  assert.equal(arrow(b, 'evt:guest-seen', 'actor:locate').kind, 'triggers');
  assert.ok(!has(outside, 'automation-reads-event'));
  const own = `guest -> check()${OUT}[guest-seen]\n${outside}`;
  assert.ok(node(board(own), 'implied:guest-seen'), 'an event of ours still waits in a to-do read model');
  assert.ok(has(own, 'automation-reads-event'));
});

test('a read model beside an outside event does not become its to-do list', () => {
  const b = board(`guest -> open()${OUT}[opened]\nreadmodel Other() = [opened*] => {}\nseen from [Other] -> w -> go()\n`);
  assert.equal(arrow(b, 'evt:seen', 'pol:w').kind, 'triggers');
  assert.equal(arrow(b, 'view:Other', 'pol:w').kind, 'reads');
  assert.equal(arrow(b, 'evt:seen', 'view:Other'), undefined);
});

test('an outside event that only a read model uses has a box just before it, and no note', () => {
  const b = board(`guest -> open()${OUT}[opened]\nevent sensor-read\nreadmodel Rooms() = [opened*, sensor-read*, door-moved*] => {}\nguest -> look()\n  from [Rooms]${OUT}[looked]\n`, 'core');
  assert.equal(node(b, 'evt:sensor-read').declared, true);
  assert.equal(node(b, 'evt:door-moved').assumed, true);
  for (const id of ['evt:opened', 'evt:sensor-read', 'evt:door-moved']) {
    assert.equal(arrow(b, id, 'view:Rooms').kind, 'projects');
    assert.ok(colOf(b, id) < colOf(b, 'view:Rooms'), id);
  }
  assert.equal(colOf(b, 'evt:door-moved'), colOf(b, 'evt:sensor-read'), 'in one column');
  assert.ok(colOf(b, 'view:Rooms') < colOf(b, 'cmd:look'));
  assert.deepEqual(node(b, 'view:Rooms').notes, []);
});

test('a model without a box gives an empty board, in every format', () => {
  const text = 'actor guest\n';
  assert.equal(board(text).cols, 0);
  for (const format of ['svg', 'mermaid', 'dot']) assert.doesNotMatch(render(parse(text), 'eventmodel', format), /NaN|Infinity/, format);
  const lanes = `context Sensors {\n  actor guest\n}\ncontext Rooms {\n  guest -> look()\n    --[default]--> [looked]\n}\n`;
  assert.deepEqual(buildBoard(parse(lanes), { context: 'Sensors' }).nodes, []);
});

test('a list of events alone draws them in the order they are written, and they stay while the rest is written (#493)', () => {
  const events = 'event room-added\nevent room-booked\nevent guest-checked-in\n';
  const row = (b) => b.nodes.filter((n) => n.kind === 'event').sort((x, y) => x.col - y.col).map((n) => `${n.label} ${n.sub || 'recorded'}`);
  const alone = board(events);
  assert.deepEqual(row(alone), ['room-added declared', 'room-booked declared', 'guest-checked-in declared']);
  assert.deepEqual(alone.edges, []);
  for (const format of ['svg', 'mermaid', 'dot']) for (const name of ['room-added', 'room-booked', 'guest-checked-in']) assert.match(render(parse(events), 'eventmodel', format), new RegExp(name), format);
  // The next step is a command. A read model nothing reads is a loose end; an event nobody uses yet is not.
  const next = parse(`${events}guest -> book(roomId)${OUT}[room-booked { roomId }]\nreadmodel Loose(id) = [seen-elsewhere] => { id }\n`);
  for (const showUnused of [true, false]) {
    const b = buildBoard(next, { showUnused });
    assert.deepEqual(row(b).filter((x) => !x.startsWith('seen-')), ['room-booked recorded', 'room-added declared', 'guest-checked-in declared']);
    assert.equal(b.nodes.some((n) => n.id === 'view:Loose'), showUnused);
  }
});

/* Given and then for a read model, as the seventh step of the workshop writes them. */
const ROOMS = (body, shape = ' roomId, free ') => `manager -> addRoom(roomId)${OUT}[room-added { roomId }]
readmodel Rooms(day) = [room-added*] => {${shape}}
  scenario "s" {
${body.map((l) => `    ${l}\n`).join('')}  }
guest -> book(roomId)
  from [Rooms(day)]${OUT}[room-booked { roomId }]
`;
const scenario = (text) => check(parse(text)).filter((i) => i.rule.startsWith('scenario')).map((i) => [i.rule, i.line]);

test('a scenario under a read model says which events are given and what it then shows', () => {
  const given = 'given [room-added { roomId: 1 }]';
  assert.deepEqual(scenario(ROOMS([given, 'then [Rooms { roomId: 1, free: true }]'])), []);
  assert.deepEqual(scenario(ROOMS([given, 'then [Rooms { day: 2, roomId: 1 }, Rooms { roomId: 2 }]'])), [], 'its key, and more than one row');
  assert.deepEqual(scenario(ROOMS(['given []', 'then [Rooms]'])), [], 'nothing happened yet');
  assert.deepEqual(scenario(ROOMS(['then [Rooms]'])), [['scenario-steps', 4]], 'no given');
  assert.deepEqual(scenario(ROOMS([given])), [['scenario-steps', 4]], 'no then');
  assert.deepEqual(scenario(ROOMS([given, 'when addRoom(roomId: 1)', 'then [Rooms]'])), [['scenario-steps', 6]], 'a when');
  assert.deepEqual(scenario(ROOMS([given, 'then [Room]'])), [['scenario-then-mismatch', 6]]);
  assert.deepEqual(scenario(ROOMS([given, 'then reject FULL'])), [['scenario-then-mismatch', 6]]);
  assert.deepEqual(scenario(ROOMS(['given [ghost]', 'then [Rooms]'])), [['scenario-unknown-event', 5]]);
  assert.deepEqual(scenario(ROOMS(['given [room-added { room: 1 }]', 'then [Rooms { fre: 1 }]'])), [['scenario-unknown-field', 5], ['scenario-unknown-field', 6]]);
  assert.deepEqual(scenario(ROOMS([given, 'then [Rooms { fre: 1 }]'], '')), [], 'a read model without a shape states no fields');
});

test('a given step of a command may name the read model that the command reads', () => {
  const book = (given) => `${ROOMS(['given []', 'then [Rooms]'])}  scenario "b" {\n    given [${given}]\n    when book(roomId: 1)\n    then [room-booked { roomId: 1 }]\n  }\n`;
  assert.deepEqual(scenario(book('Rooms { roomId: 1, free: true }')), []);
  assert.deepEqual(scenario(book('Rooms { roomId: 1, fre: true }')), [['scenario-unknown-field', 12]]);
  assert.deepEqual(scenario(book('Romos { roomId: 1 }')), [['scenario-unknown-event', 12]]);
});

/* The sets (spec 098): the method as hints, eventline's opinions on top, and the stricter set for tools. */
const SETS = {
  eventmodeling: ['no-events', 'view-sources', 'assumed-events', 'unsourced-event-field', 'unsourced-boundary-key', 'unsourced-view-field', 'automation-reads-event', 'slice-multiple-commands', 'slice-multiple-views', 'translation-many-systems'],
  opinionated: ['command-inputs', 'command-boundary', 'boundaries', 'freshness', 'command-trigger', 'rejection-as-event', 'event-declared-unused', 'hotspot-open', 'translation-no-dedupe', 'many-events', 'view-many-sources', 'cross-context-read', 'worker-undeclared', 'unwritten-command', 'slice-no-scenario', 'id-coverage'],
  slicerm: ['rejection-uncovered', 'route-duplicate'],
};
const EXAMPLES = Object.fromEntries(fs.readdirSync(path.join(__dirname, '..', 'examples')).filter((f) => f.endsWith('.dsl')).map((f) => [f.slice(0, -4), fs.readFileSync(path.join(__dirname, '..', 'examples', f), 'utf8')]));

test('every rule is in exactly one set, and core holds none of the method and none of the opinions', () => {
  assert.equal(new Set(RULES.map((r) => r.id)).size, RULES.length);
  for (const [set, ids] of Object.entries(SETS)) assert.deepEqual(RULES.filter((r) => r.profile === set).map((r) => r.id).sort(), [...ids].sort(), set);
  assert.deepEqual([...new Set(RULES.map((r) => r.profile))], ['core', ...Object.keys(SETS)]);
});

test('the method is hints; the opinions and the stricter set raise some of them, and lower nothing', () => {
  const RANK = ['info', 'warn', 'error'];
  const [method, opinionated, slicerm] = Object.keys(SETS).map((p) => resolve([p]));
  for (const id of SETS.eventmodeling) assert.equal(method.severity('eventline', id), 'info', id);
  const raised = (over, under) => RULES.map((r) => r.id).filter((id) => over.severity('eventline', id) !== under.severity('eventline', id)).sort();
  assert.deepEqual(raised(opinionated, method), ['dependency-cycle', 'no-events', 'slice-multiple-commands', 'unsourced-event-field', 'unsourced-view-field', 'view-sources']);
  assert.deepEqual(raised(slicerm, opinionated), ['automation-reads-event', 'slice-multiple-views']);
  for (const r of RULES) assert.ok(RANK.indexOf(slicerm.severity('eventline', r.id)) >= RANK.indexOf(opinionated.severity('eventline', r.id)), r.id);
});

test('each set reports what the one before it reports, and more', () => {
  for (const [name, text] of Object.entries(EXAMPLES)) {
    const keys = ['core', ...Object.keys(SETS)].map((profile) => check(parse(text), { profile }).map((f) => `${f.rule}:${f.line}:${f.message}`));
    for (let i = 1; i < keys.length; i++) assert.deepEqual(keys[i - 1].filter((k) => !keys[i].includes(k)), [], `${name}, set ${i}`);
  }
});

test('what the seven examples get under each set (the tables of the spec)', () => {
  const count = (text) => ['core', 'eventmodeling', 'opinionated'].map((profile) => check(parse(text), { profile }).length);
  assert.deepEqual(Object.fromEntries(Object.entries(EXAMPLES).map(([n, t]) => [n, count(t)])), {
    billing: [0, 3, 6],
    'payment-webhook': [0, 2, 4],
    'rate-limiter': [0, 3, 5],
    'swipe-right': [1, 1, 2],
    'swipe-right-pair-stream': [0, 0, 1],
    'twitter-pure': [0, 4, 11],
    username: [0, 0, 1],
  });
});

test('an @accept for a rule of a set that is off is not called unused', () => {
  const text = `guest -> book(id) @accept(rule="many-events", reason="one fact in two parts")${OUT}[room-booked { id }, room-held { id }]\n`;
  for (const p of ['core', 'eventmodeling']) assert.ok(!rules(text, p).includes('accept-unused'), p);
  assert.ok(check(parse(text), { profile: 'opinionated' }).some((f) => f.rule === 'many-events' && f.accepted));
  assert.ok(rules(text.replace(', room-held { id }', ''), 'opinionated').includes('accept-unused'), 'its set is on and it reports nothing');
});

test('a translation reads the events of one system', () => {
  const at = (text, profile = 'eventmodeling') => check(parse(text), { profile }).filter((f) => f.rule === 'translation-many-systems').map((f) => [f.severity, f.line, f.message]);
  const events = (a, b) => `event gps-moved${a}\nevent room-cleaned${b}\n`;
  const GPS = ' @source(system="GPS")';
  const list = (from = 'gps-moved*, room-cleaned*') => `readmodel Moves() = [${from}] => {}\nfrom [Moves] -> translator -> note()\n`;
  const straight = 'gps-moved -> translator -> note()\nroom-cleaned -> translator -> clean()\n';
  const two = events(GPS, ' @source(system="Cleaning Co")');
  assert.deepEqual(at(two + list()), [['info', 3, 'Read model "Moves" starts processor "translator" and reads events of 2 outside systems: "GPS", "Cleaning Co". A translation reads one system, so give each system its own read model and processor']]);
  assert.deepEqual(at(two + straight), [['info', 4, 'Processor "translator" starts from events of 2 outside systems: "GPS", "Cleaning Co". A translation reads one system, so give each system its own processor']]);
  const apart = 'readmodel A() = [gps-moved*] => {}\nreadmodel B() = [room-cleaned*] => {}\nfrom [A] -> translator -> note()\nfrom [B] -> translator -> clean()\n';
  assert.deepEqual(at(two + apart).map((f) => f[1]), [6], 'a read model for each system, and one processor for both');
  const unnamed = 'readmodel A() = [gps-moved*] => {}\nreadmodel B() = [room-cleaned*] => {}\nfrom [A, B] -> [guest-moved]\n';
  assert.match(at(two + unnamed)[0][2], /^Processor "from \[A, B\]" starts from events of 2 outside systems/, 'a policy that names no processor');
  const quiet = {
    'one system': events(GPS, GPS) + list() + straight,
    'events without a system': events('', '') + list() + straight,
    'one event with a system and one without': events(GPS, '') + list() + straight,
    'a processor for each system': `${two}gps-moved -> tracker -> note()\nroom-cleaned -> cleaner -> clean()\n`,
    'a read model that starts no processor': `${two}readmodel Moves() = [gps-moved*, room-cleaned*] => {}\n`,
    'an event that the model records is not from outside': `${two}${list()}guest -> clean()${OUT}[room-cleaned]\n`,
  };
  for (const [name, text] of Object.entries(quiet)) assert.deepEqual(at(text), [], name);
  assert.deepEqual(at(two + list(), 'core'), []);
});
