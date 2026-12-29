'use strict';

/* The shorter writing (spec 098): each short form means the same as its long form, and the next sign after `a -> b` decides what it is. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { parse, check } = require('../lib');
const { format } = require('../lib/format');

/* A model without its line numbers. */
const shape = (text) => {
  const m = parse(text);
  return JSON.parse(JSON.stringify({ ...m.toJSON(), declarations: m.declarations }, (k, v) => (k === 'line' || k === 'endLine' ? undefined : v)));
};
const same = (short, long) => assert.deepEqual(shape(short), shape(long), short);
const fails = (text, message) => assert.throws(() => parse(text), message, text);
const DONE = '\n  --[default]--> [room-added]';

test('a read model without parentheses and shape', () => {
  same('readmodel Calendar = [appointment-added*]', 'readmodel Calendar() = [appointment-added*] => {}');
  same('view Calendar = [appointment-added*]', 'view Calendar() = [appointment-added*] => {}');
  same('readmodel Calendar(day) = [appointment-added*]', 'readmodel Calendar(day) = [appointment-added*] => {}');
  same('readmodel Calendar = [appointment-added*] => { day }', 'readmodel Calendar() = [appointment-added*] => { day }');
});

test('after the ] of a read model comes a shape, an annotation or the next statement', () => {
  same('readmodel Calendar = [a-b*] @slice("S")', 'readmodel Calendar() = [a-b*] => {} @slice("S")');
  same(`readmodel Calendar = [a-b*]\n\nguest -> addRoom${DONE}`, `readmodel Calendar() = [a-b*] => {}\n\nguest -> addRoom()${DONE}`);
  same('readmodel Calendar = [a-b*]\nfrom [Calendar] -> w -> go', 'readmodel Calendar() = [a-b*] => {}\nfrom [Calendar] -> w -> go()');
  same('readmodel Calendar = [a-b*]\nscenario "s" {\n  given []\n}', 'readmodel Calendar() = [a-b*] => {}\nscenario "s" {\n  given []\n}');
  fails('readmodel Calendar = [a-b*] { day }', /Expected "=>" before the read model shape, found "\{ day \}"/);
  fails('readmodel Calendar = [a-b*] = { day }', /Expected "=>" before the read model shape/);
  fails('readmodel Calendar = [a-b*] =>', /Expected "\{" after "=>", found end of input/);
  fails('readmodel Calendar => { day }', /Expected "=" after the read model name/);
  fails('readmodel Calendar', /Expected "=" after the read model name, found end of input/);
});

test('what follows `a -> b` makes it a command', () => {
  for (const rest of [
    DONE, ' in Hotel(id)\n  --[default]--> [room-added]', '\n  on [room-planned]\n  --[default]--> [room-added]',
    '\n  from [Rooms]\n  --[default]--> [room-added]', ' @slice("Rooms")\n  --[default]--> [room-added]',
    '\n  --[full]--> reject FULL\n  --[default]--> [room-added]', '\n  -[default]-> [room-added]',
    `\n${DONE}`, ` // a note${DONE}`, `\n  // a note${DONE}`, ` /* a note */${DONE}`,
  ]) same(`guest -> addRoom${rest}`, `guest -> addRoom()${rest}`);
});

test('a second arrow keeps `b` a processor, and its command needs no parentheses', () => {
  same('from [GuestRoster] -> checkoutProcessor -> checkOut', 'from [GuestRoster] -> checkoutProcessor -> checkOut()');
  same('room-added -> mailer -> sendMail\n\nguest -> pay\n  --> [paid]', 'room-added -> mailer -> sendMail()\n\nguest -> pay()\n  --[default]--> [paid]');
  same('policy P = room-added -> mailer -> Post.sendMail', 'policy P = room-added -> mailer -> Post.sendMail()');
  assert.equal(parse('room-added -> mailer\n  -> [mail-sent]').policies[0].rules[0].worker, 'mailer');
});

test('--> is --[default]-->, also for the rules', () => {
  same('guest -> addRoom()\n  --> [room-added]', `guest -> addRoom()${DONE}`);
  same('guest -> addRoom\n  --[full]--> reject FULL\n  --[always]--> [asked]\n  --> [room-added]', 'guest -> addRoom()\n  --[full]--> reject FULL\n  --[always]--> [asked]\n  --[default]--> [room-added]');
  const rules = (text) => check(parse(text)).map((f) => f.rule);
  assert.ok(rules('guest -> addRoom\n  --> [room-added]\n  --> [room-kept]').includes('duplicate-default'));
  assert.ok(!rules('guest -> addRoom\n  --> [room-added]').includes('missing-default'));
});

test('a command without an outcome says what is missing', () => {
  const missing = 'Command "addRoom" needs at least one outcome, found end of input. Write what happens on the next line, as in --> [item-bought], or a refusal, as in --[sold out]--> reject SOLD_OUT';
  fails('guest -> addRoom', { message: `${missing}. If "addRoom" is a processor, write its command after it, as in item-bought -> mailer -> sendMail (line 1)` });
  fails('guest -> addRoom()', { message: `${missing} (line 1)` });
  fails('guest -> addRoom\n\nguest -> pay\n  --> [paid]', /"addRoom" needs at least one outcome, found "guest -> pay"/);
  fails('guest -> addRoom in Hotel\n  --> [room-added]', /"in" goes right after the command/);
});

test('an event that sends a command by a slip is named with what was probably meant', () => {
  const slip = (text) => check(parse(text)).filter((f) => f.rule === 'unknown-actor').map((f) => f.message);
  const mail = '\n\nroom-added -> mailer\n  --> [mail-sent]';
  const meant = '"room-added" is an event. To let it start the processor "mailer", write room-added -> mailer -> [mail-sent]. As written, "mailer" is a command that an actor called "room-added" sends';
  assert.deepEqual(slip(`actor guest\nguest -> addRoom\n  --> [room-added]${mail}`), [meant]);
  assert.deepEqual(slip(`event room-added${mail}`), [meant]);
  assert.deepEqual(slip(mail), ['"room-added" in "mailer" is neither a declared actor nor a system external']);
  assert.deepEqual(slip(`event room-added\nactor room-added${mail}`), []);
  assert.deepEqual(slip('event room-added\nroom-added -> mailer\n  --[full]--> reject FULL'), ['"room-added" in "mailer" is neither a declared actor nor a system external']);
  parse('room-added -> mailer -> [mail-sent]'); // what the message says to write
});

const shorten = (text) => text.replaceAll('()', '').replaceAll(' => {}', '').replaceAll('--[default]-->', '-->');
for (const name of ['appointments', 'hotel', 'hotel-lanes', 'specifications']) {
  test(`the published model ${name} is the same in short and in long form`, () => {
    const long = readFileSync(join(__dirname, 'fixtures/method', `${name}.dsl`), 'utf8');
    const short = shorten(long);
    assert.notEqual(short, long);
    same(short, long.replace(/when (\w+)\(\)/g, 'when $1')); // a scenario keeps its text as written, so only that differs
    const found = (text) => check(parse(text)).map((f) => [f.rule, f.message, f.line]);
    assert.deepEqual(found(short), found(long));
  });
}

test('the formatter keeps the form that was written', () => {
  const short = 'readmodel Rooms = [room-added*]\n\nguest -> addRoom\n  --> [room-added]\n\nfrom [Rooms] -> cleaner -> clean\n';
  assert.deepEqual(format(short.replace('  -->', '-->')), { text: short, error: null });
  const long = 'readmodel Rooms() = [room-added*] => {}\n\nguest -> addRoom()\n  --[default]--> [room-added]\n';
  assert.deepEqual(format(long), { text: long, error: null });
});

test('a scenario written as steps takes the command without parentheses, and prose stays prose', () => {
  const scenario = (lines) => parse(`guest -> bookRoom\n  --> [room-booked]\n  scenario "s" {\n${lines}\n  }`).commands[0].scenarios[0].steps;
  const steps = (when) => scenario(`given []\n${when}\nthen [room-booked]`);
  assert.deepEqual(steps('when bookRoom'), steps('when bookRoom()'));
  assert.equal(scenario('a guest arrives\nwhen bookRoom\na room is booked'), null);
  const wrong = check(parse('guest -> bookRoom\n  --> [room-booked]\n  scenario "s" {\n    given []\n    when payRoom\n    then [room-booked]\n  }'));
  assert.ok(wrong.some((i) => i.rule === 'scenario-steps' && i.message.includes('"payRoom"')));
});
