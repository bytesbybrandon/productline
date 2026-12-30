'use strict';

/* The proof of the base (spec 098, part 4): the models that the method itself publishes, written in eventline, have no finding and draw what their pictures show.
 * appointments: the cheat sheet, https://eventmodeling.org/posts/event-modeling-cheatsheet/
 * hotel, hotel-lanes and specifications: https://eventmodeling.org/posts/what-is-event-modeling/ */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parse, check, RULES } = require('../lib');
const { buildBoard } = require('../lib/diagram/board');

const read = (...at) => fs.readFileSync(path.join(__dirname, ...at), 'utf8');
const model = (name) => read('fixtures', 'method', `${name}.dsl`);
const findings = (text, profile) => check(parse(text), { profile }).map((f) => `${f.severity} ${f.rule} ${f.line}`);

/* Two choices in specifications.dsl are ours and not in the picture: the fourth example, whose Then shows Notification Sent and Notification Failed together,
 * is two scenarios here, because one outcome cannot be both, and the picture does not say which events fill Stay Notifications To Send. */
test('the published models have no finding under the language and the method, hints included', () => {
  for (const name of ['appointments', 'hotel', 'hotel-lanes', 'specifications']) for (const profile of ['core', 'eventmodeling']) assert.deepEqual(findings(model(name), profile), [], `${name} ${profile}`);
});

/* The arrows of a picture, read from the picture and not from our board. "guest: register" is the screen or role from which guest gives register. */
const APPOINTMENTS = {
  picture: `
    role1: addAppointment > addAppointment
    role2: addAppointment > addAppointment
    addAppointment > appointment-added
    appointment-added > Calendar
    Calendar > the screen of role1
    Calendar > the screen of role2
    appointment-added > AppointmentsWithoutForecast
    AppointmentsWithoutForecast > weatherProcessor
    weatherProcessor > addWeatherForecast
    addWeatherForecast > weather-predicted
    weather-forecast-changed > ChangedPredictions
    ChangedPredictions > translator
    translator > translateChangedWeather
    translateChangedWeather > weather-prediction-updated`,
  // A screen that only shows something: screens are left out on purpose (spec 098, part 5).
  pictureOnly: ['Calendar > the screen of role1', 'Calendar > the screen of role2'],
  // The page says in its text that the new event ticks the row off, and its picture leaves that arrow out.
  boardOnly: ['weather-predicted > AppointmentsWithoutForecast'],
};
const HOTEL = {
  picture: `
    guest: register > register
    register > registered
    manager: addRoom > addRoom
    addRoom > room-added
    room-added > RoomAvailability
    RoomAvailability > guest: bookRoom
    guest: bookRoom > bookRoom
    bookRoom > room-booked
    room-booked > CleaningSchedule
    CleaningSchedule > manager: readyRoom
    manager: readyRoom > readyRoom
    readyRoom > room-readied
    guest: checkIn > checkIn
    checkIn > checked-in
    checked-in > GuestRoster
    gps-updated > hotelProximityTranslator
    hotelProximityTranslator > guest-left-hotel
    guest-left-hotel > GuestRoster
    GuestRoster > checkoutProcessor
    checkoutProcessor > checkOut
    checkOut > checked-out
    guest: pay > pay
    pay > payment-requested
    payment-requested > PaymentsToProcess
    PaymentsToProcess > paymentProcessor
    paymentProcessor > processPayment
    processPayment > payment-succeeded
    payment-succeeded > PaymentsToProcess
    payment-succeeded > SalesReport
    SalesReport > the screen of manager`,
  // The picture draws the translator and its command as one box. The example specification beside it calls the command Translate To Location.
  pictureOnly: ['SalesReport > the screen of manager', 'hotelProximityTranslator > guest-left-hotel'],
  boardOnly: ['hotelProximityTranslator > translateToLocation', 'translateToLocation > guest-left-hotel'],
};

/* The arrows of our board in the words of the lists above. A command reads through the screen it is given from. */
function arrows(text, profile) {
  const b = buildBoard(parse(text), { profile });
  const byId = new Map(b.nodes.map((n) => [n.id, n]));
  const bare = (id) => (byId.get(id).kind === 'policy' ? byId.get(id).label : (byId.get(id).repeatOf || id).replace(/^[a-z]+:/, ''));
  const screen = (command) => { const e = b.edges.find((x) => x.kind === 'triggers' && x.to === command); return `${byId.get(e.from).label}: ${bare(command)}`; };
  return b.edges.map((e) => {
    if (byId.get(e.from).kind === 'actor') return `${byId.get(e.from).label}: ${bare(e.to)} > ${bare(e.to)}`;
    return `${bare(e.from)} > ${e.kind === 'reads' && e.to.startsWith('cmd:') ? screen(e.to) : bare(e.to)}`;
  }).sort();
}

test('the board draws the arrows, and so the boxes, of the published pictures', () => {
  for (const [name, { picture, pictureOnly, boardOnly }] of Object.entries({ appointments: APPOINTMENTS, hotel: HOTEL, 'hotel-lanes': HOTEL })) {
    const drawn = picture.trim().split('\n').map((l) => l.trim());
    for (const a of pictureOnly) assert.ok(drawn.includes(a), a);
    const expected = [...drawn.filter((a) => !pictureOnly.includes(a)), ...boardOnly].sort();
    for (const profile of ['core', 'eventmodeling']) assert.deepEqual(arrows(model(name), profile), expected, `${name} ${profile}`);
  }
});

test('each processor of the published pictures has one box, above its command', () => {
  for (const [name, count] of [['appointments', 2], ['hotel', 3], ['hotel-lanes', 3]]) {
    const m = parse(model(name));
    const workers = m.policies.flatMap((p) => p.rules.map((r) => r.worker));
    assert.equal(workers.length, count, name);
    const b = buildBoard(m, { profile: 'eventmodeling' });
    for (const w of workers) {
      const [box, ...more] = b.nodes.filter((n) => n.lane === 'actor' && n.label === w);
      assert.deepEqual(more, [], w);
      assert.equal(b.nodes.find((n) => n.id === b.edges.find((e) => e.from === box.id).to).col, box.col, w);
    }
  }
});

test('the contexts of the hotel hold the events of its lanes', () => {
  const m = parse(model('hotel-lanes'));
  const lanes = {};
  const put = (lane, event) => { lanes[lane] = [...(lanes[lane] || []), event]; };
  for (const c of m.commands) for (const b of c.branches) for (const e of b.emits) put(c.context, e.event);
  for (const d of m.declarations) put(d.context, d.name);
  assert.deepEqual(lanes, {
    Inventory: ['room-added', 'room-booked', 'room-readied', 'checked-in', 'guest-left-hotel', 'checked-out'],
    Auth: ['registered'],
    Payment: ['payment-requested', 'payment-succeeded'],
    GPS: ['gps-updated'],
  });
});

/* For each rule of the method: a model that follows it, and one that breaks it and gets that one hint. */
const OUT = '\n  --[default]--> ';
const LOOK = `actor guest\nguest -> open()${OUT}[opened]\n`;
const PAIRS = {
  'no-events': [LOOK, `${LOOK}guest -> look()${OUT}[]\n`],
  'view-sources': [`${LOOK}readmodel Rooms() = [opened*] => {}\n`, `${LOOK}readmodel Rooms() = [] => {}\n`],
  'assumed-events': [`${LOOK}event cleaned\nreadmodel Rooms() = [opened*, cleaned*] => {}\n`, `${LOOK}readmodel Rooms() = [opened*, cleaned*] => {}\n`],
  'unsourced-event-field': [`actor guest\nguest -> pay(amount)${OUT}[paid { amount }]\n`, `actor guest\nguest -> pay(amount)${OUT}[paid { amount, day }]\n`],
  'unsourced-boundary-key': [['cancelOrder(orderId)', 'cancelLate(orders)'].map((c) => `actor clerk\nboundary Order(orderId)\nclerk -> ${c} in Order(orderId)${OUT}[cancelled { orderId }]\n`)][0],
  'unsourced-view-field': [`actor guest\nguest -> pay(amount)${OUT}[paid { amount }]\nreadmodel Sales() = [paid*] => { amount }\n`, `actor guest\nguest -> pay(amount)${OUT}[paid { amount }]\nreadmodel Sales() = [paid*] => { amount, day }\n`],
  'automation-reads-event': [`${LOOK}readmodel ToClean() = [opened*, cleaned*] => {}\nfrom [ToClean] -> cleaner -> clean()\ncleaner -> clean()${OUT}[cleaned]\n`, `${LOOK}opened -> cleaner -> clean()\ncleaner -> clean()${OUT}[cleaned]\n`],
  'slice-multiple-commands': [`actor guest\nguest -> open() @slice("Open")${OUT}[opened]\nguest -> close() @slice("Close")${OUT}[closed]\n`, `actor guest\nguest -> open() @slice("Door")${OUT}[opened]\nguest -> close() @slice("Door")${OUT}[closed]\n`],
  'slice-multiple-views': [`${LOOK}readmodel A() = [opened*] => {} @slice("A")\nreadmodel B() = [opened*] => {} @slice("B")\n`, `${LOOK}readmodel A() = [opened*] => {} @slice("Doors")\nreadmodel B() = [opened*] => {} @slice("Doors")\n`],
  'translation-many-systems': ['One', 'Other'].map((system) => `event moved @source(system="One")\nevent cleaned @source(system="${system}")\nreadmodel Changes() = [moved*, cleaned*] => {}\nfrom [Changes] -> translator -> note()\ntranslator -> note()${OUT}[noted]\n`),
};

test('each rule of the method is silent on a model that follows it, and gives one hint on a model that breaks it', () => {
  assert.deepEqual(Object.keys(PAIRS).sort(), RULES.filter((r) => r.profile === 'eventmodeling').map((r) => r.id).sort());
  for (const [rule, [follows, breaks]] of Object.entries(PAIRS)) {
    assert.deepEqual(findings(follows, 'eventmodeling'), [], `${rule}, followed`);
    assert.deepEqual(check(parse(breaks), { profile: 'eventmodeling' }).map((f) => `${f.severity} ${f.rule}`), [`info ${rule}`], `${rule}, broken`);
  }
});

/* A model without the fields of its events, read models and triggers. An event with @tags keeps its list, because its tags are computed from it. */
const withoutFields = (text) => text
  .replace(/=> *\{[^}]*\}/g, '=> {}')
  .replace(/^(\s*event [\w-]+) *\{[^}]*\}(?!.*@tags)/gm, '$1')
  .replace(/\[[^\]]*\]/g, (list) => list.replace(/ *\{[^}]*\}/g, ''))
  .replace(/ *\{[^{}]*\}(?=\s*->)/g, '');

test('detail is never asked for: our examples without fields and scenarios get no finding that they did not have', () => {
  const dir = path.join(__dirname, '..', 'examples');
  let shorter = 0;
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.dsl'))) {
    const text = read('..', 'examples', file);
    const bare = withoutFields(text);
    assert.doesNotMatch(text, /^\s*scenario\b/m, 'no example has a scenario to take out');
    if (bare.length < text.length) shorter++;
    for (const profile of ['core', 'eventmodeling']) {
      const before = new Set(check(parse(text), { profile }).map((f) => f.message));
      const after = check(parse(bare), { profile });
      assert.deepEqual(after.filter((f) => !before.has(f.message) || ['fields', 'scenarios'].includes(f.category)).map((f) => f.rule), [], `${file} ${profile}`);
    }
  }
  assert.ok(shorter >= 6, 'the examples had fields');
});
