'use strict';

/* read-unused-parameter (#669): a key of a read model that nothing in it uses. */
const test = require('node:test');
const assert = require('node:assert');
const { parse, check } = require('../lib');

const EVENTS = `actor guest
guest -> askRoom(roomId, guestId)
  --[default]--> [room-asked { roomId, guestId }]
guest -> leaveRoom(roomId, guestId)
  --[default]--> [room-left { roomId, guestId }]
`;
const found = (view) => check(parse(`${EVENTS}readmodel ${view}`), { profile: 'core' }).filter((i) => i.line === 6).map((i) => [i.rule, i.severity, i.message]);
const same = (view, name, advice = '') => [['read-unused-parameter', 'info', `Read model "${view}" shows the same for every ${name}, because nothing in it uses that parameter${advice}`]];

test('a key that nothing uses is a hint, with a near name when there is one', () => {
  assert.deepEqual(found('Requests(guesstId) = [room-asked*(guestId)] => { roomId }'), same('Requests', 'guesstId', '; did you mean "guestId"?'));
  assert.deepEqual(found('AllRequests(id) = [room-asked*] => { roomId }'), same('AllRequests', 'id'));
  assert.deepEqual(found('Far(guesstId) = [far-away*(guestId)] => { roomId }'), same('Far', 'guesstId', '; did you mean "guestId"?'));
});

test('it gives the brackets to write when one event has a field of that name', () => {
  assert.deepEqual(found('Requests(guestId) = [room-asked*] => { roomId }'), same('Requests', 'guestId', '; to narrow it, write room-asked*(guestId)'));
  assert.deepEqual(found('Request(roomId, guestId) = [room-asked(roomId)] => { roomId }'), same('Request', 'guestId', '; to narrow it, write room-asked(roomId, guestId)'));
  assert.deepEqual(found('Requests(guestId) = [room-asked*, room-left*] => { roomId }'), same('Requests', 'guestId'), 'two events have it');
  assert.deepEqual(found('Requests(guestId) = [room-asked*(guestId: "me")] => { roomId }'), same('Requests', 'guestId'), 'the field has a value already');
});

test('an output field, a route and a name in quotes do not use it', () => {
  assert.deepEqual(found('Requests(id) = [room-asked*(roomId: "id")] => { id } @trigger(type=ui, name="Rooms", route="GET /rooms/{id}")'), same('Requests', 'id'));
});

test('a value between the brackets or in an expression uses it', () => {
  for (const view of [
    'Requests(id) = [room-asked*(guestId: id)] => { roomId }',
    'Requests(day) = [room-asked*(window: day)] => { roomId }',
    'Requests(id) = [room-asked*] => { asked: count(room-asked*(guestId: id)) }',
    'Requests(me, other) = [room-asked*] => { side: guestId == me ? other : roomId }',
  ]) assert.deepEqual(found(view), [], view);
});

test('filters, a read model without sources and one whose brackets name an unknown field are left out', () => {
  assert.deepEqual(found('Requests(search?, day: range) = [room-asked*] => { roomId }'), []);
  assert.deepEqual(found('Requests(id) = [] => { roomId }'), []);
  assert.deepEqual(found('Requests(roomId) = [room-asked*(id)] => { roomId }').map(([rule]) => rule), ['read-unknown-field']);
});
