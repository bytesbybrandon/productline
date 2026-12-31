'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parse, check, RULES } = require('../lib');
const { CATEGORIES, PROFILES } = require('../lib/rules');
const { resolve } = require('../lib/rules/profiles');

const found = (text, profile = 'slicerm') => check(parse(text), { profile });
const ids = (text, profile) => found(text, profile).map((i) => i.rule);
const example = (name) => fs.readFileSync(path.join(__dirname, '..', 'examples', `${name}.dsl`), 'utf8');

const SHOP = `boundary Cart(cartId)
user -> addItem(cartId, sku) in Cart(cartId)
  --[default]--> [item-added { cartId, sku }]
view Cart(cartId) = [item-added*(cartId)] => { cartId, items: count(item-added*(cartId)) }
`;

test('the default profile is core, and each profile includes the one before it', () => {
  const text = SHOP.replace('{ cartId, sku }', '{ cartId, sku, note }');
  assert.ok(!check(parse(text)).some((i) => i.rule === 'unsourced-event-field'), 'no profile means core');
  assert.ok(!ids(text, 'core').includes('unsourced-event-field'));
  assert.ok(ids(text, 'eventmodeling').includes('unsourced-event-field'));
  assert.ok(ids(text, 'slicerm').includes('unsourced-event-field'));
  assert.throws(() => check(parse(SHOP), { profile: 'nope' }), /Unknown profile "nope"/);
});

test('every rule that can report is in the catalogue, with its own text, and reports the severity its profile gives it', () => {
  const seen = new Set();
  const texts = [...['twitter-pure', 'billing', 'rate-limiter', 'payment-webhook'].map(example), SHOP.replace('sku }', 'sku, x }')];
  for (const text of texts) for (const profile of PROFILES) for (const i of found(text, profile)) seen.add(`${profile}:${i.rule}:${i.severity}`);
  const byId = new Map(RULES.map((r) => [r.id, r]));
  for (const key of seen) {
    const [profile, id, severity] = key.split(':');
    assert.ok(byId.has(id), `${id} reports but is not in lib/rules/catalogue.js`);
    assert.equal(severity, resolve([profile]).severity('eventline', id), `${id} under ${profile}`);
  }
  assert.equal(new Set(RULES.map((r) => r.id)).size, RULES.length, 'rule ids are unique');
  for (const r of RULES) {
    assert.ok(PROFILES.includes(r.profile) && r.title && r.why && r.fix, `${r.id} needs a profile, title, why and fix`);
    assert.ok(r.category in CATEGORIES, `${r.id} has an unknown category ${r.category}`);
  }
});

test('a finding says what kind of problem it is, which statement it is about, and where that statement ends', () => {
  const [i] = found(SHOP.replace('sku }', 'sku, x }'), 'eventmodeling').filter((x) => x.rule === 'unsourced-event-field');
  assert.equal(i.category, 'fields');
  assert.deepEqual([i.subject.kind, i.subject.name, i.subject.line, i.subject.endLine], ['command', 'addItem', 2, 3]);
  assert.equal(i.line, 3);
  assert.equal(i.endLine, 3);
  assert.match(i.docs, /rules\/#unsourced-event-field$/);
  const [v] = found('view V(id) = [e-done*(id)] => { zzz }\nuser -> go(id)\n  --[default]--> [e-done { id }]\n', 'eventmodeling').filter((x) => x.rule === 'unsourced-view-field');
  assert.equal(v.endLine, v.subject.endLine, 'a finding on the first line of a statement covers the whole statement');
  const named = found('user -> go(id) @slice("Go")\n  --[default]--> [e-done { id, extra }]\n', 'eventmodeling').find((x) => x.rule === 'unsourced-event-field');
  assert.equal(named.slice, 'Go', 'the slice name comes with the finding, so a tool does not need to map lines to slices');
});

test('unsourced fields: an event holds only what its command was given, and computed or assumed things are exempt', () => {
  assert.deepEqual(ids(SHOP, 'eventmodeling').filter((r) => r.startsWith('unsourced')), []);
  assert.ok(ids(SHOP.replace('{ cartId, sku }', '{ cartId, sku, price }'), 'eventmodeling').includes('unsourced-event-field'));
  assert.ok(!ids(SHOP.replace('{ cartId, sku }', '{ cartId, sku, price: lookup(sku) }'), 'eventmodeling').includes('unsourced-event-field'), 'a computed field is exempt');
  const fromFact = 'user -> go(id)\non [signed-in(userId)]\n  --[default]--> [e-done { id, userId }]\n';
  assert.ok(!ids(fromFact, 'eventmodeling').includes('unsourced-event-field'), 'a name bound by a fact the command needs counts');
  const assumed = 'user -> go(id)\non [signed-in(email)]\n  --[default]--> [e-done { id, userId, tierId }]\n';
  assert.ok(!ids(assumed, 'eventmodeling').includes('unsourced-event-field'), 'a fact nothing records may supply anything');
  assert.ok(ids(SHOP.replace('items: count(item-added*(cartId))', 'items'), 'eventmodeling').includes('unsourced-view-field'));
  assert.ok(!ids(SHOP.replace('items: count(item-added*(cartId))', 'sku'), 'eventmodeling').includes('unsourced-view-field'), 'a view may show what its events carry');
});

test('dependency-cycle finds commands that wait on each other in a loop', () => {
  const loop = 'user -> a(id)\non [b-done(id)]\n  --[default]--> [a-done { id }]\nuser -> b(id)\non [a-done(id)]\n  --[default]--> [b-done { id }]\n';
  const [i] = found(loop, 'opinionated').filter((x) => x.rule === 'dependency-cycle');
  assert.match(i.message, /command "a", command "b" wait on each other/);
  const chain = 'user -> a(id)\n  --[default]--> [a-done { id }]\nuser -> b(id)\non [a-done(id)]\n  --[default]--> [b-done { id }]\n';
  assert.ok(!ids(chain, 'opinionated').includes('dependency-cycle'));
  for (const name of ['twitter-pure', 'billing', 'rate-limiter', 'payment-webhook']) assert.ok(!ids(example(name), 'slicerm').includes('dependency-cycle'), name);
});

test('slices: one command each, and one query each, but reading other slices views is never flagged', () => {
  const two = 'user -> a(id) @slice("Do")\n  --[default]--> [a-done { id }]\nuser -> b(id) @slice("Do")\n  --[default]--> [b-done { id }]\n';
  assert.ok(ids(two, 'eventmodeling').includes('slice-multiple-commands'));
  const variants = 'user -> a(id) @slice("Do")\n  --[default]--> [a-done { id }]\nuser -> a(id) @slice("Do")\n  --[x]--> [a-failed { id }]\n';
  assert.ok(!ids(variants, 'eventmodeling').includes('slice-multiple-commands'), 'a command written twice is still one command');
  assert.ok(ids(two.replace(/@slice\("Do"\)/g, '@slice(name="Do")'), 'eventmodeling').includes('slice-multiple-commands'), 'name= names the slice too');
  assert.ok(!ids(two.replace(/@slice\("Do"\)/g, '@slice(owner="x")'), 'eventmodeling').includes('slice-multiple-commands'), 'a slice with no name groups nothing');
  const views = 'view A(id) = [e*(id)] => { id } @slice("Read")\nview B(id) = [e*(id)] => { id } @slice("Read")\nuser -> c(id)\n  --[default]--> [e { id }]\n';
  const sev = (p) => found(views, p).find((x) => x.rule === 'slice-multiple-views').severity;
  assert.equal(sev('eventmodeling'), 'info');
  assert.equal(sev('slicerm'), 'warn', 'slicerm raises it');
  const reads = 'view A(id) = [e*(id)] => { id }\nview B(id) = [e*(id)] => { id }\nuser -> c(id)\nfrom [A(id), B(id)]\n  --[default]--> [e { id }]\n';
  assert.ok(!ids(reads, 'slicerm').includes('slice-multiple-views'));
});

test('scenarios: rejection codes need a scenario, but only in models that use scenarios at all', () => {
  const model = (extra) => `user -> pay(id)\n  --[too poor]--> reject NO_FUNDS\n  --[default]--> [paid { id }]\n${extra}`;
  assert.ok(!ids(model(''), 'slicerm').includes('rejection-uncovered'), 'no scenarios anywhere: they are kept elsewhere');
  const unrelated = model('scenario "happy path" {\n  Given funds\n  When pay\n  Then paid\n}\n');
  assert.ok(ids(unrelated, 'slicerm').includes('rejection-uncovered'));
  const covered = model('scenario "refused" {\n  Given no funds\n  When pay\n  Then rejected with NO_FUNDS\n}\n');
  assert.ok(!ids(covered, 'slicerm').includes('rejection-uncovered'));
  assert.ok(!ids(unrelated, 'eventmodeling').includes('rejection-uncovered'), 'a slicerm rule');
});

test('timers that cannot fire are reported in every profile', () => {
  const timer = (when) => `${when}\n  -> worker -> run()\n`;
  assert.ok(ids(timer('every 0 minutes'), 'core').includes('schedule-invalid'));
  assert.ok(ids(timer('cron "61 * * * *"'), 'core').includes('schedule-invalid'));
  assert.ok(ids(timer('cron "* * *"'), 'core').includes('schedule-invalid'));
  for (const bad of ['20-10 * * * *', '* 5-1 * * *', '* * 20-10 * *', '* * * 12-1 *', '* * * * 5-1', '0,20-10 * * * *', '20-10/5 * * * *']) {
    assert.ok(ids(timer(`cron "${bad}"`), 'core').includes('schedule-invalid'), bad);
  }
  for (const ok of ['every 5 minutes', 'cron "0 9 * * 1"', 'cron "*/15 0-6 * * *"', 'cron "10-10 * * * *"', 'cron "10-20/5 * * * *"', 'cron "0,15,30 * 1-31 1-12 0-7"']) assert.ok(!ids(timer(ok), 'core').includes('schedule-invalid'), ok);
});

test('routes: two things on one route in one context are reported, two triggers on one command are not', () => {
  const t = (name, route, ctx = '') => `user -> ${name}(id) @trigger(type=endpoint, name="n", route="${route}")\n  --[default]--> [${name}-done { id }]\n`;
  assert.ok(ids(t('a', 'POST /x') + t('b', 'POST /x'), 'slicerm').includes('route-duplicate'));
  assert.ok(!ids(t('a', 'POST /x') + t('b', 'POST /y'), 'slicerm').includes('route-duplicate'));
  assert.ok(!ids(t('a', 'POST /x') + t('a', 'POST /x'), 'slicerm').includes('route-duplicate'));
  assert.ok(!ids(t('a', 'POST /x') + t('b', 'POST /x'), 'eventmodeling').includes('route-duplicate'), 'a slicerm rule');
});

test('hints stay quiet unless something is unusual, and the examples do not trip any rule above info beyond known gaps', () => {
  const many = 'user -> go(id)\n  --[default]--> [a-done { id }, b-done { id }]\n';
  assert.ok(ids(many, 'opinionated').includes('many-events'));
  assert.ok(!ids(SHOP, 'opinionated').includes('many-events'));
  assert.ok(ids('view V(id) = [a*(id), b*(id), c*(id), d*(id)] => { id }', 'opinionated').includes('view-many-sources'));
});

test('the rules reference is the one the catalogue produces', () => {
  const { render } = require('../scripts/build-rules-doc');
  const onDisk = fs.readFileSync(path.join(__dirname, '..', 'docs', 'RULES.md'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(onDisk, render(), 'run: node scripts/build-rules-doc.js');
  for (const r of RULES) assert.ok(onDisk.includes(`### ${r.id}\n`), `${r.id} is missing from docs/RULES.md`);
});

test('every example in the catalogue behaves as it says: the bad one is reported and the good one is not', () => {
  for (const r of RULES.filter((x) => x.example)) {
    assert.ok(ids(r.example.bad, 'slicerm').includes(r.id), `${r.id}: the bad example is not reported`);
    assert.ok(!ids(r.example.good, 'slicerm').includes(r.id), `${r.id}: the good example is reported`);
  }
});

test('a command may read events it records itself: that is how a decision checks what already happened', () => {
  for (const text of [
    'user -> refund(id)\non [refunded(id)]\n  --[done]--> reject DONE\n  --[default]--> [refunded { id }]\n',
    'user -> addItem(id)\non [item-added*(id)]\n  --[default]--> [item-added { id }]\n',
  ]) assert.ok(!ids(text, 'slicerm').includes('dependency-cycle'));
});

const CMD2 = 'user -> go(id) %A%\n  --[default]--> [a-done { id }, b-done { id }]\n';
const withAnn = (a) => CMD2.replace('%A%', a);

test('@accept keeps a finding in the list, marked with its reason, and does not change its severity', () => {
  const plain = found(withAnn(''), 'opinionated').find((i) => i.rule === 'many-events');
  const acc = found(withAnn('@accept(rule="many-events", reason="One fact told in two parts")'), 'opinionated').find((i) => i.rule === 'many-events');
  assert.equal(acc.severity, plain.severity);
  assert.equal(acc.accepted.reason, 'One fact told in two parts');
  assert.equal(plain.accepted, undefined);
});

test('@accept needs a real rule and a reason, and one that accepts nothing is reported', () => {
  const r = (a) => ids(withAnn(a), 'opinionated').filter((x) => x.startsWith('accept'));
  assert.deepEqual(r('@accept(rule="many-events", reason="x")'), []);
  assert.deepEqual(r('@accept(rule="many-events")'), ['accept-invalid']);
  assert.deepEqual(r('@accept(rule="nonsense", reason="x")'), ['accept-invalid']);
  assert.deepEqual(r('@accept(reason="x")'), ['accept-invalid']);
  assert.match(found(withAnn('@accept'), 'opinionated').find((x) => x.rule === 'accept-invalid').message, /needs rule="\.\.\." naming a rule in the catalogue$/);
  assert.deepEqual(r('@accept(rule="view-many-sources", reason="x")'), ['accept-unused']);
});

test('@hotspot is an open question: reported while open, quiet when resolved, and checked for its kind, category and status', () => {
  const r = (a, p = 'opinionated') => ids(withAnn(a), p).filter((x) => x.startsWith('hotspot'));
  assert.deepEqual(r('@hotspot("Does the guest lose the deposit?")'), ['hotspot-open']);
  assert.deepEqual(r('@hotspot("Q", kind=assumption, category=rule, status=resolved)'), []);
  assert.deepEqual(r('@hotspot("Q", kind=nope)'), ['hotspot-invalid']);
  assert.deepEqual(r('@hotspot("Q", category=nope)'), ['hotspot-invalid']);
  assert.deepEqual(r('@hotspot("Q", kind=request)'), ['hotspot-invalid']);
  assert.deepEqual(r('@hotspot("Q", kind=request, concerns="scenario")'), ['hotspot-open']);
  assert.deepEqual(r('@hotspot("Q")', 'core'), [], 'core checks only that it is well formed');
  assert.ok(r('@hotspot').includes('hotspot-invalid'), 'a bare @hotspot has no question');
});

test('eventmodeling reports what it adds as info, and opinionated raises it', () => {
  const list = found(SHOP.replace('sku }', 'sku, x }'), 'eventmodeling');
  assert.ok(list.some((i) => i.rule === 'unsourced-event-field'));
  assert.ok(list.filter((i) => i.profile !== 'core').every((i) => i.severity === 'info'));
  assert.equal(found(SHOP.replace('sku }', 'sku, x }'), 'opinionated').find((i) => i.rule === 'unsourced-event-field').severity, 'warn');
});

test('@dedupe and @correlate name keys of outside facts: they count as supplied, and an outside command without one is hinted', () => {
  const ext = (a) => `system S { external: carrier (translator) }\ncarrier -> scanReceived(parcelId) ${a}\n  --[default]--> [parcel-scanned { parcelId, scanId }]\n`;
  assert.ok(ids(ext(''), 'opinionated').includes('unsourced-event-field'));
  assert.ok(!ids(ext('@dedupe(scanId)'), 'opinionated').includes('unsourced-event-field'));
  assert.ok(!ids(ext('@correlate(scanId)'), 'opinionated').includes('unsourced-event-field'));
  assert.ok(ids(ext(''), 'opinionated').includes('translation-no-dedupe'));
  assert.ok(!ids(ext('@dedupe(scanId)'), 'opinionated').includes('translation-no-dedupe'));
  const inbox = 'view Inbox(id) = [parcel-scanned*(id)] => { id, scanId }\n' + ext('@dedupe(scanId)');
  assert.ok(!ids(inbox, 'opinionated').includes('unsourced-view-field'));
  const view = 'view Inbox(id) = [parcel-scanned*(id)] => { id, deliveryId } @dedupe(deliveryId)\n' + ext('@dedupe(scanId)');
  assert.ok(!ids(view, 'opinionated').includes('unsourced-view-field'), 'on a view, a key of the delivery counts for it');
  assert.ok(!ids('user -> a(id)\n  --[default]--> [a-done { id }]\n', 'opinionated').includes('translation-no-dedupe'), 'only outside commands');
});

const STEPPED = (body) => `user -> pay(id)\n  --[too poor]--> reject NO_FUNDS\n  --[default]--> [paid { id }]\n  scenario "s" {\n${body}\n  }\n`;

test('a scenario written as steps is read as steps, and Gherkin stays prose', () => {
  const m = parse(STEPPED('    given [funded { id }, signed-in]\n    when pay(id: 1)\n    then [paid { id: 1 }]'));
  const st = m.commands[0].scenarios[0].steps;
  assert.deepEqual(st.given.map((g) => g.event), ['funded', 'signed-in']);
  assert.equal(st.when.name, 'pay');
  assert.deepEqual(st.then.events.map((e) => e.event), ['paid']);
  assert.equal(st.when.line, 6, 'steps know their own line');
  const rej = parse(STEPPED('    when pay(id: 1)\n    then reject NO_FUNDS')).commands[0].scenarios[0].steps;
  assert.equal(rej.then.reject, 'NO_FUNDS');
  assert.equal(parse(STEPPED('    Given a user\n    When they pay\n    Then it is paid')).commands[0].scenarios[0].steps, null);
  assert.equal(parse(STEPPED('    Given a user\n    When they pay\n    Then it is paid')).commands[0].scenarios[0].text.split('\n').length, 3, 'the text is kept as written either way');
  assert.throws(() => parse(STEPPED('    when pay(id: 1)\n    when pay(id: 2)\n    then [paid]')), /two when steps/);
  assert.throws(() => parse(STEPPED('    when pay(id: 1)\n    and something else\n    then [paid]')), /mixes steps with other text/);
});

test('step scenarios are checked against the command: complete, known events, and only what the command can do', () => {
  const r = (body) => found(STEPPED(body), 'core').filter((i) => i.rule.startsWith('scenario')).map((i) => i.rule);
  assert.deepEqual(r('    when pay(id: 1)\n    then [paid { id: 1 }]'), []);
  assert.deepEqual(r('    when pay(id: 1)\n    then reject NO_FUNDS'), []);
  assert.deepEqual(r('    then [paid]'), ['scenario-steps']);
  assert.deepEqual(r('    when pay(id: 1)'), ['scenario-steps']);
  assert.deepEqual(r('    when refund(id: 1)\n    then [paid]'), ['scenario-steps']);
  assert.deepEqual(r('    given [ghost]\n    when pay(id: 1)\n    then [paid]'), ['scenario-unknown-event']);
  assert.deepEqual(r('    when pay(id: 1)\n    then reject NOPE'), ['scenario-then-mismatch']);
  assert.deepEqual(r('    when pay(id: 1)\n    then [ghost]'), ['scenario-unknown-event']);
});

// ---- #394: the names in step scenarios (spec 089) ----

const wrongNames = (text) => check(parse(text)).filter((f) => f.rule === 'scenario-unknown-field').map((f) => [f.line, f.message.replace('Scenario "s" names ', '')]);
const GO = ({ before = '', params = 'id', emits = 'went { id }', given = '', when = 'go(id: 1)', then = '[went { id: 1 }]', after = '' }) =>
  `${before}user -> go(${params})\n  --[default]--> [${emits}]\n  scenario "s" {\n    given [${given}]\n    when ${when}\n    then ${then}\n  }\n${after}`;

test('#394: a wrong name in given, when or then is reported on its own line, with a near name or the names there are', () => {
  const text = GO({ params: 'id, name: text', emits: 'went { id, name }', given: 'went { id: 1, title: "a" }', when: 'go(id: 1, nmae: "b")', then: '[went { id: 1, label: "b" }]' });
  assert.deepEqual(wrongNames(text), [
    [4, '"title", which event "went" does not have; it has "id", "name"'],
    [5, '"nmae", which command "go" does not have; did you mean "name"?'],
    [6, '"label", which event "went" does not have; it has "id", "name"'],
  ]);
  assert.deepEqual(wrongNames(text.replace('title', 'name').replace('nmae', 'name').replace('label', 'name')), []);
  assert.equal(check(parse(text)).find((f) => f.rule === 'scenario-unknown-field').severity, 'warn');
});

test('#394: the list is cut to five names, a short name gets no guess, and no names give no list', () => {
  const listed = (emits, given) => wrongNames(GO({ emits, given, then: '[went]' })).map(([, m]) => m.split('have')[1]);
  assert.deepEqual(listed('went { a, b, c, d, e }', 'went { zz: 1 }'), ['; it has "a", "b", "c", "d", "e"']);
  assert.deepEqual(listed('went { a, b, c, d, e, f, g }', 'went { zz: 1 }'), ['; it has "a", "b", "c", "d", "e" and 2 more']);
  assert.deepEqual(listed('went { id }', 'went { to: 1 }'), ['; it has "id"'], 'two edits turn to into id');
  assert.deepEqual(listed('went {}', 'went { name: 1 }'), ['']);
});

test('#394: declarations, every recording and the policies an event starts state its fields', () => {
  const ok = (o) => assert.deepEqual(wrongNames(GO(o)), []);
  ok({ before: 'event went { id, price: money }\n', emits: 'went', given: 'went { price: 3 }' });
  ok({ emits: 'went { id, at: now() }', given: 'went { at: 1 }' });
  ok({ before: 'event went { id }\n', emits: 'went { id, more }', given: 'went { more: 1 }' }); // event-contract-mismatch reports the recording
  ok({ given: 'went { extra: 1 }', after: 'went { id, extra } -> worker -> note(id)\n' });
  ok({ before: 'event seen { id, at }\n', given: 'seen { at: 1 }' }); // declared, recorded nowhere
  // An event only a policy records, and one a policy records on its own.
  const policy = { given: 'noted { idd: 1, text: "a" }', after: 'went { id } -> worker -> [noted { id, text }]\n' };
  assert.deepEqual(wrongNames(GO(policy)).map(([line]) => line), [4]);
  ok({ ...policy, given: 'noted { id: 1, text: "a" }' });
  // Two recordings share a field, and each has one of its own.
  const two = { emits: 'went { id, one }', after: 'user -> other(id)\n  --[default]--> [went { id, two }]\n' };
  ok({ ...two, given: 'went { id: 1, one: 1, two: 2 }' });
  assert.deepEqual(wrongNames(GO({ ...two, given: 'went { three: 3 }' })), [[4, '"three", which event "went" does not have; it has "id", "one", "two"']]);
});

test('#394: an event of one name in two contexts is one event, with the fields both contexts record', () => {
  const both = (given) => `context A {\n  user -> go(id)\n    --[default]--> [went { id, inA }]\n    scenario "s" {\n      given [${given}]\n      when go(id: 1)\n      then [went { id: 1 }]\n    }\n}\ncontext B {\n  user -> move(id)\n    --[default]--> [went { id, inB }]\n}\n`;
  assert.deepEqual(wrongNames(both('went { inA: 1, inB: 1 }')), []);
  assert.deepEqual(wrongNames(both('went { nowhere: 1 }')).map(([line]) => line), [5]);
});

test('#394: a command has its parameters, boundary arguments and delivery keys, over all blocks of one actor', () => {
  assert.deepEqual(wrongNames('user -> go(id, note?: text) in Trip(id, day) @dedupe(key)\n  --[default]--> [went { id }]\n  scenario "s" {\n    when go(id: 1, note: "a", day: 2, key: 3)\n    then [went { id: 1 }]\n  }\n'), []);
  const blocks = (actor) => GO({ when: 'go(id: 1, fast: true)', after: `${actor} -> go(id, fast)\n  --[default]--> [went { id }]\n` });
  assert.deepEqual(wrongNames(blocks('user')), []);
  assert.equal(wrongNames(blocks('admin')).length, 1);
});

test('#394: nothing is said where the fields are not all stated, or another rule already speaks', () => {
  const rules = (o) => check(parse(GO(o))).filter((f) => f.rule.startsWith('scenario')).map((f) => f.rule);
  assert.deepEqual(rules({ emits: 'went', given: 'went { zed: 1 }' }), []);
  assert.deepEqual(rules({ given: 'went { zed: 1 }', after: 'user -> other(id)\n  --[default]--> [went]\n' }), [], 'one recording lists no fields');
  assert.deepEqual(rules({ given: 'seen { zed: 1 }', after: 'readmodel Seen(id) = [seen*(id)] => { id }\n' }), [], 'only read');
  assert.deepEqual(rules({ before: 'event went\n', given: 'went { zed: 1 }' }), ['scenario-unknown-field'], 'a declaration with no list leaves the recordings to say');
  assert.deepEqual(rules({ given: 'gone { zed: 1 }' }), ['scenario-unknown-event']);
  assert.deepEqual(rules({ when: 'stay(zed: 1)' }), ['scenario-steps']);
  assert.deepEqual(rules({ when: 'go(1)' }), []);
  assert.deepEqual(wrongNames('user -> go(id)\n  --[default]--> [went { id }]\n  scenario "s" {\n    Given a trip with zed: 1\n  }\n'), []);
});

test('#394: a list with three dots says "and more", so nothing is said about its names', () => {
  const said = (o) => wrongNames(GO(o)).length;
  const given = 'went { zed: 1 }';
  // In a recording, alone and after other fields, as GLOSSARY.md and archline's tinder.dsl write it.
  for (const emits of ['went { id, ...}', 'went {...}', 'went { id, … }']) assert.equal(said({ emits, given }), 0, emits);
  assert.equal(said({ emits: 'went { id }', given }), 1);
  // One list with dots is enough: another recording, the declaration or a policy's trigger.
  assert.equal(said({ given, after: 'user -> other(id)\n  --[default]--> [went { id, ... }]\n' }), 0);
  assert.equal(said({ before: 'event went { id, ... }\n', given }), 0);
  assert.equal(said({ given, after: 'went { id, ... } -> worker -> note(id)\n' }), 0);
  // A command's parameters and boundary arguments.
  const when = 'go(id: 1, zed: 2)';
  assert.equal(said({ params: 'id, ...', when }), 0);
  assert.equal(said({ params: 'id) in Trip(id, ...', when }), 0);
  assert.equal(said({ when }), 1);
  // Dots in a step are no name, and hide none.
  assert.equal(said({ given: 'went { id: 1, ... }' }), 0);
  assert.equal(said({ given: 'went { zed: 1, ... }' }), 1);
});

test('#394: each given step and line break keeps its own line, and one step stays on one line', () => {
  const lines = (given) => `user -> go(id)\n  --[default]--> [went { id }]\n  scenario "s" {\n${given}\n    when go(id: 1)\n    then [went { id: 1 }]\n  }\n`;
  assert.deepEqual(wrongNames(lines('    given [went { zed: 1 }]\n\n    given [went { id: 1 }, went { zod: 1 }]')).map(([line]) => line), [4, 6]);
  assert.throws(() => parse(lines('    given [went { id: 1 },\n      went { zed: 1 }]')), { message: 'Expected an event name, found end of input. A name starts with a letter or _, then has letters, digits, _ or - (line 4)', line: 4 });
});

test('#403: a finding inside a scenario belongs to the command or read model that holds it, so @accept there reaches it', () => {
  const on = (rule, body, head = 'user -> go(id)', rest = '\n  --[default]--> [went { id }]') => {
    const text = `context C {\n${head} @accept(rule="${rule}", reason="later")${rest}\n  scenario "s" {\n${body}\n  }\n}\n`;
    const all = check(parse(text));
    const f = all.find((x) => x.rule === rule);
    assert.deepEqual([f.accepted, f.subject.line], [{ reason: 'later' }, 2], rule);
    assert.ok(!all.some((x) => x.rule === 'accept-unused'), rule);
    return f;
  };
  assert.equal(on('scenario-unknown-event', '    given [gone]\n    when go(id: 1)\n    then [went { id: 1 }]').line, 5, 'the finding stays on its step');
  on('scenario-unknown-field', '    when go(id: 1)\n    then [went { zed: 1 }]');
  on('scenario-steps', '    when go(id: 1)');
  on('scenario-then-mismatch', '    when go(id: 1)\n    then reject NOPE');
  on('scenario-empty', '');
  on('scenario-steps', '    when go(id: 1)\n    then [went]', 'readmodel V(id) = [went*(id)] => { id }', '');
  // Only the command that holds the scenario: the accept of the next one does not reach it.
  const other = check(parse('user -> go(id)\n  --[default]--> [went { id }]\n  scenario "s" {\n    given [gone]\n    when go(id: 1)\n    then [went { id: 1 }]\n  }\nuser -> stay(id) @accept(rule="scenario-unknown-event", reason="later")\n  --[default]--> [stayed { id }]\n'));
  assert.equal(other.find((f) => f.rule === 'scenario-unknown-event').accepted, undefined);
  assert.ok(other.some((f) => f.rule === 'accept-unused'));
});

test('a rejection is covered by a step scenario that expects it, no word match needed', () => {
  assert.ok(!ids(STEPPED('    when pay(id: 1)\n    then reject NO_FUNDS'), 'slicerm').includes('rejection-uncovered'));
  assert.ok(ids(STEPPED('    when pay(id: 1)\n    then [paid { id: 1 }]'), 'slicerm').includes('rejection-uncovered'));
});

test('automation-reads-event: an event-started automation should read a read model fed by that event', () => {
  const bad = 'user -> start(id)\n  --[default]--> [x-happened { id }]\nx-happened { id } -> w -> go(id)';
  const good = 'user -> start(id)\n  --[default]--> [x-happened { id }]\nreadmodel Todo(id) = [x-happened*(id)] => { id }\nx-happened from [Todo] -> w -> go(id)';
  const alone = 'user -> start(id)\n  --[default]--> [x-happened { id }]\nreadmodel Todo(id) = [x-happened*(id)] => { id }\nfrom [Todo] -> w -> go(id)';
  assert.ok(!ids(bad, 'core').includes('automation-reads-event'));
  const em = found(bad, 'eventmodeling').filter((i) => i.rule === 'automation-reads-event');
  assert.equal(em.length, 1); assert.equal(em[0].severity, 'info'); assert.match(em[0].message, /from \[/);
  assert.equal(found(bad, 'slicerm').find((i) => i.rule === 'automation-reads-event').severity, 'warn');
  for (const text of [good, alone]) assert.ok(!ids(text, 'slicerm').includes('automation-reads-event'));
});

test('no rule text people read says view where it means a read model', () => {
  for (const r of RULES) for (const k of ['title', 'why', 'fix']) assert.doesNotMatch(r[k].replace(/state view/gi, '').replace(/`[^`]*`/g, ''), /\bviews?\b(?! model)/i, `${r.id}.${k}`);
});

test('event-declared-unused hints at a declaration nothing uses', () => {
  const t = 'event ghost-seen { id }\nevent x-done { id }\nuser -> go(id)\n  --[default]--> [x-done { id }]';
  const hits = found(t, 'opinionated').filter((i) => i.rule === 'event-declared-unused');
  assert.equal(hits.length, 1); assert.match(hits[0].message, /ghost-seen/); assert.equal(hits[0].severity, 'info'); assert.equal(hits[0].line, 1);
  for (const p of ['core', 'eventmodeling']) assert.ok(!ids(t, p).includes('event-declared-unused'), p);
});

test('a declared event is not assumed, and its declared fields feed unsourced-view-field', () => {
  assert.ok(!ids('event ghost-seen { id }', 'core').includes('assumed-events'));
  const view = (fields) => `event item-added { ${fields} }\nreadmodel Cart(cartId) = [item-added*(cartId)] => { cartId, sku }`;
  assert.ok(!ids(view('cartId, sku'), 'eventmodeling').includes('unsourced-view-field'));
  assert.ok(ids(view('cartId'), 'eventmodeling').includes('unsourced-view-field'));
  assert.ok(!ids('event item-added\nreadmodel Cart(cartId) = [item-added*(cartId)] => { cartId, sku }', 'eventmodeling').includes('unsourced-view-field'));
});

test('event-contract-mismatch checks each recording against the declaration', () => {
  const base = 'event item-added { cartId, sku, addedAt }\n';
  const good = base + 'user -> add(cartId, sku)\n  --[default]--> [item-added { cartId, sku, addedAt: clock.wall(), note: "x" }]';
  const bad = base + 'user -> add(cartId, sku)\n  --[default]--> [item-added { cartId, sku, addedAt: clock.wall() }]\nuser -> add2(cartId, colour)\n  --[default]--> [item-added { cartId, colour }]';
  assert.ok(!ids(good, 'slicerm').includes('event-contract-mismatch'));
  const hits = found(bad, 'opinionated').filter((i) => i.rule === 'event-contract-mismatch');
  assert.equal(hits.length, 1); assert.equal(hits[0].line, 5); assert.equal(hits[0].severity, 'warn');
  assert.match(hits[0].message, /colour/); assert.match(hits[0].message, /sku/); assert.match(hits[0].message, /addedAt/);
  assert.ok(ids(bad, 'core').includes('event-contract-mismatch'), 'a recording that contradicts its declaration is wrong under every set');
  const noList = 'event item-added\nuser -> add(cartId)\n  --[default]--> [item-added { cartId }]';
  const noPayload = base + 'user -> add(cartId)\n  --[default]--> [item-added]';
  for (const t of [noList, noPayload]) assert.ok(!ids(t, 'slicerm').includes('event-contract-mismatch'));
  const policyRecords = base + 'x-done { id } -> w -> [item-added { cartId }]';
  assert.ok(ids(policyRecords, 'opinionated').includes('event-contract-mismatch'));
});
test('a read model reading an undeclared field is reported by unsourced-view-field', () => {
  const t = 'event item-added { cartId }\nuser -> add(cartId)\n  --[default]--> [item-added { cartId }]\nreadmodel Cart(cartId) = [item-added*(cartId)] => { cartId, sku }';
  assert.ok(ids(t, 'eventmodeling').includes('unsourced-view-field'));
});
test('a declared field list is the known payload of a fact a command checks with on', () => {
  const cmd = 'user -> ship(orderId)\n  on [order-paid]\n  --[default]--> [shipped { orderId, carrier }]';
  assert.ok(ids('event order-paid { orderId, carrier }\n' + cmd, 'eventmodeling').every((r) => r !== 'unsourced-event-field'));
  assert.ok(ids('event order-paid { orderId }\n' + cmd, 'eventmodeling').includes('unsourced-event-field'));
  assert.ok(ids('event order-paid\n' + cmd, 'eventmodeling').every((r) => r !== 'unsourced-event-field'));
});
test('a field a recording computes, beyond the declaration, is still carried downstream', () => {
  const rec = 'event item-added { cartId, sku }\nuser -> add(cartId, sku)\n  --[default]--> [item-added { cartId, sku, addedAt: clock.now() }]\n';
  const view = rec + 'readmodel Cart(cartId) = [item-added*(cartId)] => { cartId, addedAt }';
  const cmd = rec + 'user -> stamp(cartId)\n  on [item-added]\n  --[default]--> [stamped { cartId, addedAt }]';
  assert.ok(!ids(view, 'eventmodeling').includes('unsourced-view-field'));
  assert.ok(!ids(cmd, 'eventmodeling').includes('unsourced-event-field'));
  assert.ok(ids(view.replace('addedAt }', 'colour }'), 'eventmodeling').includes('unsourced-view-field'));
  assert.ok(ids(cmd.replace('addedAt }]', 'colour }]'), 'eventmodeling').includes('unsourced-event-field'));
});
test('event-contract-mismatch separates the extra and the missing fields with a semicolon', () => {
  const t = 'event item-added { cartId, sku }\nuser -> add(cartId, colour)\n  --[default]--> [item-added { cartId, colour }]';
  const hit = found(t, 'eventmodeling').find((i) => i.rule === 'event-contract-mismatch');
  assert.match(hit.message, /which the declaration lacks; does not carry "sku"/);
});
test('messages about a named policy call it policy Name', () => {
  const msgs = (t, p = 'opinionated') => found(t, p).map((i) => i.message).join('\n');
  const named = 'policy NotifyLiker = tweet-liked { tweetId } -> w -> notify(tweetId)\n';
  const all = [
    msgs('policy ShipOrders = from [Missing] -> w -> ship(id)\n', 'core'),
    msgs('policy NotifyLiker = tweet-liked { tweetId } -> [noted { userId }]\n'),
    msgs(named.replace('} ->', '} @hotspot("Q", kind=nope) ->')),
    msgs(named.replace('} ->', '} @accept(rule="many-events") ->')),
  ];
  for (const m of all) { assert.match(m, /[Pp]olicy (ShipOrders|NotifyLiker)\b/); assert.doesNotMatch(m, /"(ShipOrders|NotifyLiker)"/); }
});
test('automation-reads-event keeps a named policy in its message and suggested rewrite', () => {
  const rec = 'user -> like(tweetId)\n  --[default]--> [tweet-liked { tweetId }]\n';
  const msg = (t) => found(rec + t, 'eventmodeling').find((i) => i.rule === 'automation-reads-event').message;
  assert.equal(msg('policy NotifyLiker = tweet-liked { tweetId } -> notifier -> notify(tweetId)'),
    'Automation policy NotifyLiker on "tweet-liked" starts straight from the event. To keep pending work visible and resumable, write a to-do read model such as PendingNotifyLiker(...) fed by tweet-liked, and start from it: "policy NotifyLiker = tweet-liked from [PendingNotifyLiker] -> ..." or "policy NotifyLiker = from [PendingNotifyLiker] -> ..."');
  assert.equal(msg('tweet-liked { tweetId } -> notifier -> notify(tweetId)'),
    'Automation on "tweet-liked" starts straight from the event. To keep pending work visible and resumable, write a to-do read model such as PendingNotifier(...) fed by tweet-liked, and start from it: "tweet-liked from [PendingNotifier] -> ..." or "from [PendingNotifier] -> ..."');
});

test('automation-reads-event suggests only from [...] for an event named readmodel or view, whose own from [...] form is an error (#180)', () => {
  for (const word of ['readmodel', 'view']) {
    const rec = `user -> like(tweetId)\n  --[default]--> [${word} { tweetId }]\n`;
    const msg = (t) => found(rec + t, 'eventmodeling').find((i) => i.rule === 'automation-reads-event').message;
    assert.equal(msg(`${word} { tweetId } -> notifier -> notify(tweetId)`),
      `Automation on "${word}" starts straight from the event. To keep pending work visible and resumable, write a to-do read model such as PendingNotifier(...) fed by ${word}, and start from it: "from [PendingNotifier] -> ..."`);
    assert.equal(msg(`policy NotifyLiker = ${word} { tweetId } -> notifier -> notify(tweetId)`),
      `Automation policy NotifyLiker on "${word}" starts straight from the event. To keep pending work visible and resumable, write a to-do read model such as PendingNotifyLiker(...) fed by ${word}, and start from it: "policy NotifyLiker = from [PendingNotifyLiker] -> ..."`);
  }
});

test('triggers, scenarios and read model rules each report once, on the statement they belong to', () => {
  const text = `user -> go(id) @trigger(type=ui) @trigger(name="X", type=cli, route="GET /x") @trigger(name="Y")
  -[default]-> [x-done { id }]
  scenario "" {
    Given x
  }
  scenario "a" {
  }
  scenario "a" {
    Given y
  }
view V(id) = [x-done(id)] => { id } @query(returns="all") @projection @trigger(type=ui, name="S")
view W(id) = [V(id)] => { id }
view Z(id) = [] => { id }
view Q(id) = [x-done(id)] => { id } @query(key=id)
`;
  const rules = ['trigger-name', 'trigger-type', 'trigger-route', 'scenario-name', 'scenario-empty', 'scenario-duplicate', 'query-returns', 'projection-trigger', 'view-from-view', 'view-sources'];
  const found = check(parse(text), { profile: 'eventmodeling' }).filter((i) => rules.includes(i.rule)).map((i) => `${i.rule} ${i.line}`);
  assert.deepEqual(found, ['trigger-name 1', 'trigger-route 1', 'trigger-type 1', 'scenario-name 3', 'scenario-empty 6', 'scenario-duplicate 8', 'query-returns 11', 'projection-trigger 11', 'view-from-view 12', 'view-sources 13', 'query-returns 14']);
});

test('service-kind warns for a kind that is not api, worker, scheduler or gateway, and is quiet for none, bare or empty', () => {
  const model = [
    'service Billing { kind: api, team: payments }',
    'service Mailer { kind: worker }',
    'service Nightly { kind: scheduler }',
    'service Edge { kind: gateway }',
    'service Ledger { team: finance }',
    'service Old { kind: internal }',
    'service Upper { kind: API }',
    'service Bare { kind }',
    'service Empty { kind: }',
  ].join('\n') + '\n';
  const hits = check(parse(model)).filter((i) => i.rule === 'service-kind');
  assert.deepEqual(hits.map((i) => [i.severity, i.line, i.message]), [
    ['warn', 6, 'Service Old has kind "internal". Use api, worker, scheduler, gateway.'],
    ['warn', 7, 'Service Upper has kind "API". Use api, worker, scheduler, gateway.'],
  ]);
  assert.equal(RULES.find((r) => r.id === 'service-kind').category, 'attributes');
});

/* #65: duplicate-default, default-not-last, empty-guard and duplicate-guard. */
const BRANCH_RULES = ['duplicate-default', 'default-not-last', 'empty-guard', 'duplicate-guard'];
const branchFindings = (text) => found(text, 'core').filter((i) => BRANCH_RULES.includes(i.rule)).map((i) => [i.rule, i.line, i.message]);
const C = 'Command "user -> choose"';

test('a second and third default each get duplicate-default at their own line', () => {
  assert.deepEqual(branchFindings('user -> choose(id)\n  --[default]--> [a-made { id }]\n  --[default]--> [b-made { id }]\n  --[default]--> reject NOPE\n'), [
    ['duplicate-default', 3, `${C} has default 2 of its --[default]--> branches (branch 2, recording [b-made]); only the first default can run. Remove it or give it a guard.`],
    ['duplicate-default', 4, `${C} has default 3 of its --[default]--> branches (branch 3, refusing with NOPE); only the first default can run. Remove it or give it a guard.`],
  ]);
});

test('each declaration block keeps its own default, for one actor and for several callers', () => {
  assert.deepEqual(branchFindings('user -> choose(id) --[default]--> [a-made { id }]\nuser -> choose(id) --[small]--> [a-made { id }] --[default]--> [a-made { id }]\n'), []);
  assert.deepEqual(branchFindings('alice -> save(id) --[default]--> [item-saved { id }]\nbob -> save(other) --[default]--> [other-saved { other }]\n'), []);
  assert.deepEqual(branchFindings('user -> choose(id) --[small]--> [a-made { id }] --[default]--> [b-made { id }]\nuser -> choose(id) --[small]--> [c-made { id }] --[default]--> [b-made { id }]\n'), []);
});

test('a branch after the default gets default-not-last, and no branch is reported twice', () => {
  assert.deepEqual(branchFindings('user -> choose(id) --[default]--> [choice-made { id }] --[default]--> [other-made { id }] --[later]--> [later-made { id }]\n'), [
    ['duplicate-default', 1, `${C} has default 2 of its --[default]--> branches (branch 2, recording [other-made]); only the first default can run. Remove it or give it a guard.`],
    ['default-not-last', 1, `${C} has --[later]--> (branch 3, recording [later-made]) after its --[default]--> branch; branches are tried in order, so it can never run. Move the default to the end.`],
  ]);
  assert.deepEqual(branchFindings('user -> choose(id)\n  --[default]--> [a-made { id }]\n  --[bad]--> reject BAD\n'), [
    ['default-not-last', 3, `${C} has --[bad]--> (branch 2, refusing with BAD) after its --[default]--> branch; branches are tried in order, so it can never run. Move the default to the end.`],
  ]);
  assert.deepEqual(branchFindings('user -> choose(id)\n  --[default]--> [a-made { id }]\n  --[]--> [b-made { id }]\n').map((f) => f.slice(0, 2)), [['default-not-last', 3]]);
  assert.deepEqual(branchFindings('user -> choose(id)\n  --[small]--> [a-made { id }]\n  --[default]--> [b-made { id }]\n  --[small]--> []\n'), [
    ['default-not-last', 4, `${C} has --[small]--> (branch 3, recording nothing) after its --[default]--> branch; branches are tried in order, so it can never run. Move the default to the end.`],
  ]);
});

test('the always edge is not a branch, a default or a guard', () => {
  assert.deepEqual(branchFindings('user -> choose(id)\n  --[default]--> [a-made { id }]\n  --[always]--> [b-made { id }]\n'), []);
  assert.deepEqual(branchFindings('user -> choose(id)\n  --[always]--> [b-made { id }]\n  --[x]--> [a-made { id }]\n  --[x]--> [c-made { id }]\n  --[default]--> [a-made { id }]\n').map((f) => f.slice(0, 2)), [['duplicate-guard', 4]]);
});

test('an empty guard gets empty-guard, in every spelling, and policies do not', () => {
  const msg = (n) => `${C} has an empty guard --[]--> (branch ${n}, recording [a-made]); write the condition, or --[default]--> for the happy path.`;
  for (const g of ['--[]-->', '--[ ]-->', '-[]->', '--[ /* x */ ]-->']) {
    assert.deepEqual(branchFindings(`user -> choose(id)\n  ${g} [a-made { id }]\n  --[default]--> [b-made { id }]\n`), [['empty-guard', 2, msg(1)]], g);
  }
  const alone = ids('user -> choose(id) --[]--> [a-made { id }]\n', 'core');
  assert.ok(alone.includes('empty-guard') && alone.includes('missing-default'));
  const policy = ids('user -> one(id) --[default]--> [x-done { id }]\npolicy P = x-done { id } --[]--> w -> two(id)\nw -> two(id) --[default]--> [y-done { id }]\n', 'core');
  assert.ok(!policy.some((r) => BRANCH_RULES.includes(r)));
});

test('a repeated guard gets duplicate-guard naming the first branch, compared as text', () => {
  assert.deepEqual(branchFindings('user -> choose(id) --[small]--> [choice-made { id }] --[small]--> [other-made { id }] --[default]--> [later-made { id }]\n'), [
    ['duplicate-guard', 1, `${C} repeats the guard --[small]--> of branch 1 (branch 2, recording [other-made]); the earlier branch always wins, so this one can never run. Merge them or change one condition.`],
  ]);
  assert.deepEqual(branchFindings('user -> choose(id)\n  --[small]--> [a-made { id }]\n  --[small]--> [a-made { id }]\n  --[default]--> [b-made { id }]\n').map((f) => f.slice(0, 2)), [['duplicate-guard', 3]]);
  assert.deepEqual(branchFindings('user -> choose(id)\n  --[x > 1]--> [a-made { id }]\n  --[x>1]--> [b-made { id }]\n  --[default]--> [c-made { id }]\n'), []);
  assert.deepEqual(branchFindings('user -> choose(id)\n  --[a   b]--> [a-made { id }]\n  -[a b]-> [b-made { id }]\n  --[default]--> [c-made { id }]\n').map((f) => f.slice(0, 2)), [['duplicate-guard', 3]]);
});

test('each catalogue bad example for the branch rules reports only its own rule among the four', () => {
  for (const id of BRANCH_RULES) {
    const r = RULES.find((x) => x.id === id);
    assert.deepEqual(branchFindings(r.example.bad).map((f) => f[0]), [id], id);
    assert.deepEqual(branchFindings(r.example.good), [], id);
    assert.deepEqual([r.profile, r.severity, r.category], ['core', 'warn', 'structure'], id);
  }
});

// ---- #370: the fields a read gives a value to ----

const wrongReads = (text) => check(parse(text)).filter((f) => f.rule === 'read-unknown-field').map((f) => [f.severity, f.line, f.message]);
const READS = ({ before = '', on = '', from = 'paid*(id)', emits = 'paid { id, status }' }) =>
  `${before}clerk -> pay(id, status)\n${on && `  on [${on}]\n`}  --[default]--> [${emits}]\nreadmodel Payments(id) = [${from}] => { id }\n`;

test('#370: a read model that gives a value to a field its event does not have', () => {
  const says = (from) => wrongReads(READS({ from }));
  const near = [['warn', 3, 'Read model "Payments" reads "paid" by "statuss", a field the event does not have; did you mean "status"?']];
  assert.deepEqual(says('paid*(id, statuss: "open")'), near, 'a fixed value');
  assert.deepEqual(says('paid*(id, statuss: wanted)'), near, 'a name');
  assert.deepEqual(says('paid*(id, colour: "a, b: c")'), [['warn', 3, 'Read model "Payments" reads "paid" by "colour", a field the event does not have; it has "id", "status"']], 'no near name, and a value with a comma and a colon');
  assert.deepEqual(says('paid*(id, colour: "red", size: 2)').length, 2);
  for (const right of ['paid*(id: key, status: "open")', 'paid(status: wanted)', 'paid*(status)', 'paid*', 'paid*(id, "a: b")']) assert.deepEqual(says(right), [], right);
});

test('#370: a command that gives a value to a field its event does not have, beside a tag and an alias', () => {
  const says = (on) => wrongReads(READS({ on, before: 'event paid { id, status } @tags(payment: id)\n' }));
  const near = [['warn', 2, 'Command "clerk -> pay" reads "paid" by "statuss", a field the event does not have; did you mean "status"?']];
  assert.deepEqual(says('paid*(id, statuss: "open") as open'), near);
  assert.deepEqual(says('paid*(#payment: id, statuss: status) as open'), near);
  assert.deepEqual(says('paid*(#payment: id, status: "open") as open'), [], 'a tag is not a field');
  assert.deepEqual(says('Payments(key: id)'), [], 'a read model is not an event');
});

test('#663: a name alone that is no field of the event and no value the statement has', () => {
  const ROOMS = 'clerk -> addRoom(roomId, name)\n  --[default]--> [room-added { roomId, name }]\n';
  assert.deepEqual(wrongReads(`${ROOMS}readmodel Rooms(roomId) = [room-added*(id)] => { roomId, name }`), [['warn', 3, 'Read model "Rooms" reads "room-added" by "id", a field the event does not have; it has "roomId", "name"']]);
  const book = (rest) => wrongReads(`boundary Room(key)\n${ROOMS}guest -> book(room)${rest}\n  --[default]--> [room-booked { room }]\n`);
  assert.deepEqual(book('\n  on [room-added(id)]').map(([, line]) => line), [4], 'a command');
  assert.deepEqual(book('\n  on [room-added(name)]'), [], 'a field of the event');
  assert.deepEqual(book('\n  on [room-added(room)]'), [], 'a parameter of the command');
  assert.deepEqual(wrongReads(`${ROOMS}readmodel Rooms(room) = [room-added*(room)] => { roomId }`), [], 'a parameter of the read model');
  assert.deepEqual(book(' in Room(id)\n  on [room-added(id)]'), [], 'an argument of the boundary');
  const lookup = (view, on = 'id') => wrongReads(`${ROOMS}${view}guest -> book(room)\n  from [Doors(room)]\n  on [room-added(${on})]\n  --[default]--> [room-booked { room }]\n`).length;
  assert.equal(lookup('readmodel Doors(room) = [door-made*(room)] => { id }\n'), 0, 'a field of a read model it reads');
  assert.equal(lookup('readmodel Doors(room) = [door-made*(room)] => { id }\n', 'other'), 1, 'which does not show this one');
  assert.equal(lookup('readmodel Doors(room) = [door-made*(room)] => {}\n'), 0, 'a read model that states no fields');
  assert.equal(lookup('context A {\n  readmodel Doors(room) = [door-made*(room)] => { id }\n}\ncontext B {\n  readmodel Doors(room) = [door-made*(room)] => { colour }\n}\n'.replace('}\n}\ncontext B', '}\n}\ncontext B')), 0, 'one of two with this name');
  const FOLLOW = 'user -> follow(userId, targetId)\n  --[default]--> [followed { userId, targetId }]\nuser -> post(userId, text)\n  --[default]--> [posted { userId, text }]\n';
  const feed = (list) => wrongReads(`${FOLLOW}readmodel Feed(userId) = [${list}] => { text }`).length;
  assert.equal(feed('followed*(userId, targetId), posted*(targetId)'), 0, 'a join: another event in the list is read by it');
  assert.equal(feed('followed*(userId), posted*(targetId)'), 1, 'the other event has it but is not read by it');
  assert.equal(feed('followed*(other), posted*(other)'), 2, 'read by it, but neither has it');
  assert.equal(feed('outside-seen*(who), posted*(who)'), 0, 'the fields of the other event are not known');
});

test('#370: window is the time window, whether or not the event has such a field', () => {
  assert.deepEqual(wrongReads(READS({ on: 'paid*(id, window: 60s)', from: 'paid*(id, window: 1d)' })), []);
  assert.deepEqual(wrongReads(READS({ from: 'paid*(id, windw: 60s)' })).length, 1, 'only the word itself');
});

test('#370: an event whose fields are not all stated is not checked', () => {
  const from = 'paid*(id, colour: "red")';
  assert.deepEqual(wrongReads(READS({ from, emits: 'paid' })), [], 'recorded with no payload');
  assert.deepEqual(wrongReads(READS({ from, before: 'other -> pay(id)\n  --[default]--> [paid]\n' })), [], 'one of two recordings has none');
  assert.deepEqual(wrongReads(READS({ from, before: 'event paid { id, ... }\n' })), [], 'and more');
  assert.deepEqual(wrongReads('readmodel Payments(id) = [paid*(id, colour: "red")] => { id }'), [], 'only read');
  assert.deepEqual(wrongReads(READS({ from, emits: 'paid', before: 'event paid { id }\n' })).length, 1, 'a declaration states them all');
  assert.deepEqual(wrongReads(READS({ from, emits: 'paid {}' })).map(([, , m]) => m.split('have')[1]), [''], 'an empty payload states that there are none');
});

test('#370: an event that two contexts record has the fields of both', () => {
  const text = (read) => `context Sales {
  clerk -> pay(id, status)
    --[default]--> [paid { id, status }]
}
context Refunds {
  bank -> repay(id, reason)
    --[default]--> [paid { id, reason }]
  readmodel Payments(id) = [paid*(id, ${read})] => { id }
}`;
  assert.deepEqual(wrongReads(text('status: "open", reason: "late"')), []);
  assert.deepEqual(wrongReads(text('reasn: "late"')), [['warn', 8, 'Read model "Payments" reads "paid" by "reasn", a field the event does not have; did you mean "reason"?']]);
});

// ---- #582: count(...) and sum(...) over what a statement reads ----

const calcs = (text) => check(parse(text)).filter((f) => ['read-unknown-field', 'unread-event'].includes(f.rule)).map((f) => [f.rule, f.severity, f.line, f.message]);
const SALES = ({ shape = 'n: count(sold*(id))', from = 'sold*(id)', guard = 'the show is full', on = 'sold*(id) as mine' }) =>
  `clerk -> refund(id, seats)\n  --> [refunded { id, seats }]\nclerk -> sell(id, seats)\n  on [${on}]\n  --[${guard}]--> reject FULL\n  --[default]--> [sold { id, seats }]\nreadmodel Sales(id) = [${from}] => { id, ${shape} }\n`;

test('#582: a total or a count over an event the statement does not read', () => {
  const view = (says) => [['unread-event', 'warn', 7, `Read model "Sales" ${says} "refunded", an event it does not read; list it in the brackets after "="`]];
  assert.deepEqual(calcs(SALES({ shape: 'n: count(refunded*(id))' })), view('counts'));
  assert.deepEqual(calcs(SALES({ shape: 'n: sum(sold*(id).seats) - sum(refunded*(id).seats)' })), view('adds up'));
  assert.deepEqual(calcs(SALES({ shape: 'n: sum(sold*(id).seats) - sum(refunded*(id).seats)', from: 'sold*(id), refunded*(id)' })), []);
  assert.deepEqual(calcs(SALES({ guard: 'sum(mine.seats) - sum(refunded.seats) > 9' })), [['unread-event', 'warn', 5, 'Command "clerk -> sell" adds up "refunded", an event it does not read; list it in on [...]']]);
  for (const guard of ['count(mine) > 9', 'count(sold) > 9', 'sum(sold.seats) + seats > 9', 'sum(sold*(id).seats) > 9']) assert.deepEqual(calcs(SALES({ guard })), [], guard);
});

test('#582: a total of a field the event does not have', () => {
  assert.deepEqual(calcs(SALES({ shape: 'n: sum(sold*(id, note: "a) b").seatz)' })), [
    ['read-unknown-field', 'warn', 7, 'Read model "Sales" adds up "seatz" of "sold", a field the event does not have; did you mean "seats"?']]);
  assert.deepEqual(calcs(SALES({ guard: 'sum(mine.seatz) > 9' })), [['read-unknown-field', 'warn', 5, 'Command "clerk -> sell" adds up "seatz" of "sold", a field the event does not have; did you mean "seats"?']]);
  assert.deepEqual(calcs(`${SALES({})}sold { id } -> w -> note(id)\n  --[sum(sold.seatz) > 9]--> w -> note(id)\n`).map((f) => f[3]), ['Policy on "sold" adds up "seatz" of "sold", a field the event does not have; did you mean "seats"?']);
  assert.deepEqual(calcs('event sold\nreadmodel Sales(id) = [sold*(id)] => { id, n: sum(sold*(id).seatz) }\n'), [], 'an event whose fields are not stated is not checked');
});

test('#582: anything else is plain words', () => {
  for (const shape of ['n: sum(seats)', 'n: sum(nothing-here.seats)', 'n: latest price', 'n: sum(seats of all sales)', 'n: "count(refunded)"', 'n: account(refunded)', 'n: max(refunded*(id).seatz)', 'n: sum(sold.seats, refunded)']) assert.deepEqual(calcs(SALES({ shape })), [], shape);
  for (const guard of ['sum(tier.limit) > 9', 'the sum (refunded) is high']) assert.deepEqual(calcs(SALES({ guard })), [], guard);
});

test('#582: an event that reaches the statement through a read model is read', () => {
  const PAID = 'clerk -> pay(id, amount)\n  --> [paid { id, amount }]\nreadmodel Payments(id) = [paid*(id)] => { id, amount }\n';
  assert.deepEqual(calcs(`${PAID}readmodel Totals(id) = [Payments(id)] => { id, n: count(paid*(id)), t: sum(paid*(id).amount) }\n`), []);
  assert.deepEqual(calcs(`${PAID}readmodel Months(id) = [Payments(id)] => { id }\nreadmodel Years(id) = [Months(id)] => { id, n: count(paid*(id)) }\n`), []);
  assert.deepEqual(calcs(`${PAID}clerk -> close(id)\n  from [Payments(id) as p]\n  --[sum(paid.amount) > 9]--> reject FULL\n  --[default]--> [closed { id }]\n`), []);
  assert.deepEqual(calcs(`${PAID}readmodel A(id) = [B(id)] => { id, n: count(paid*(id)) }\nreadmodel B(id) = [A(id)] => { id }\n`).map((f) => f[0]), ['unread-event'], 'two read models that read each other end the search');
});

test('#582: a name with its context is plain words, and the event is known by its own name', () => {
  const at = (shape) => calcs(`context Billing {\n  clerk -> pay(id, amount)\n    --> [paid { id, amount }]\n}\ncontext Shop {\n  readmodel T(id) = [paid*(id)] => { id, ${shape} }\n}\n`);
  for (const shape of ['n: count(paid*(id))', 'n: count(Billing.paid*(id))', 'n: count(Billing.paid)', 'n: sum(Billing.paid*(id).amount)', 'n: sum(Billing.paid.amount)']) assert.deepEqual(at(shape), [], shape);
});

test('#582: a calculation repeated in one statement is told once', () => { // counting and adding up are two sentences
  const twice = SALES({ shape: 'a: count(refunded*(id)) - count(refunded*(id)), b: sum(refunded*(id).seats), c: count(refunded), d: sum(sold*(id).seatz), e: sum(sold*(id).seatz) + sum(sold*(id).seat)' });
  assert.deepEqual(calcs(twice).map(([rule, , line, m]) => [rule, line, /"(\w+)" of/.exec(m)?.[1]]), [['unread-event', 7, undefined], ['unread-event', 7, undefined], ['read-unknown-field', 7, 'seatz'], ['read-unknown-field', 7, 'seat']]);
});

// ---- the checks of a first real model (#596 to #599) ----

const told = (text, ...ids) => check(parse(text), { profile: 'eventmodeling' }).filter((f) => ids.includes(f.rule)).map((f) => [f.severity, f.line, f.message]);

test('#596: a read of an event close to one the model has asks for the name that was meant', () => {
  const pay = (read, more = '') => `${more}customer -> pay(orderId)\n  on [${read}*(orderId)]\n  --[count(${read}) > 0]--> []\n  --[default]--> [order-paid { orderId }]\nreadmodel R(orderId) = [${read}*(orderId)] => { orderId }\n${read} { orderId } -> w -> note(orderId)\n`;
  const WHICH = '"order-payed", which nothing records or declares; did you mean "order-paid"?';
  assert.deepEqual(told(pay('order-payed'), 'read-unknown-event', 'assumed-events'), [
    ['warn', 1, `Command "customer -> pay" reads ${WHICH}`], ['warn', 5, `Read model "R" reads ${WHICH}`], ['warn', 6, `A policy starts on ${WHICH}`]], 'and it is not also assumed');
  assert.deepEqual(told(pay('order-payed', 'event order-payed\n'), 'read-unknown-event', 'assumed-events'), [], 'declared: it comes from outside');
  assert.deepEqual(told(pay('user-registered'), 'read-unknown-event', 'assumed-events').map((f) => f[0]), ['info'], 'close to nothing: assumed, as before');
  assert.deepEqual(told(pay('order-paid'), 'read-unknown-event', 'assumed-events'), []);
  for (const typed of ['rder-paid', 'xorder-paidy', 'zyder-paid', 'order-pa']) assert.equal(told(pay(typed), 'read-unknown-event').length, 3, `${typed}: two edits, anywhere`);
  assert.deepEqual(told(pay('zyxer-paid'), 'read-unknown-event'), [], 'three edits');
});

test('#597: an external system that is also a service or an actor', () => {
  const at = (also) => told(`system Shop {\n  external: stripe (payments), mailgun (mail)\n}\n${also}\n`, 'external-kind-conflict');
  assert.deepEqual(at('service Stripe'), [['warn', 4, 'stripe is an external system and also declared as a service (line 4). Keep one: a service is part of your own system, an external is one you depend on']]);
  assert.deepEqual(at('actor stripe'), [['warn', 4, 'stripe is an external system and also declared as an actor (line 4). Keep one: an actor uses your system, an external is one you depend on']]);
  assert.deepEqual(at('service Payments\nactor customer'), []);
});

test('#598: a command that takes a set and decides in the boundary of one', () => {
  const at = (params, args = 'orderId', on = '', key = 'orderId') => told(`boundary Order(${key})\nclerk -> cancel(${params}) in Order(${args})${on}\n  --[default]--> [cancelled { at: clock.wall() }]\n`, 'unsourced-boundary-key').map((f) => f[2]);
  const says = (set, args = 'orderId', key = 'orderId') => [`Command "clerk -> cancel" takes "${set}" but decides in Order(${args}), the boundary of one; nothing gives it "${key}"`];
  for (const [params, set] of [['orders', 'orders'], ['orderIds', 'orderIds'], ['late: list[Order]', 'late'], ['late: list[orderId]', 'late'], ['orders: list[text]', 'orders'], ['orders.except(recent)', 'orders'], ['reason, orders?', 'orders']]) assert.deepEqual(at(params), says(set), params);
  assert.deepEqual(at('stories', 'storyId', '', 'storyId'), says('stories', 'storyId', 'storyId'));
  assert.deepEqual(at('boxes', 'boxId', '', 'boxId'), says('boxes', 'boxId', 'boxId'));
  for (const args of ['orders', 'orders.except(recent)']) assert.deepEqual(at('orders', args), says('orders', args), args);
  for (const params of ['orders, orderId', 'order', 'amount', 'late', 'text, tags: list[text]', 'orders: number', '']) assert.deepEqual(at(params), [], params);
  assert.deepEqual(at('id, orders', 'id'), [], 'the key under another name');
  assert.deepEqual(at('orders', 'sorted(orderId, orderId)', '\n  on [cancelled*(orderId)]'), [], 'a fact it reads gives the key');
  assert.deepEqual(at('orders', '"orders"'), []);
});

test('#599: a field without a source inside a nested shape, and an optional field that has one', () => {
  const at = (shape) => told(`customer -> pay(orderId, customerId, note?)\n  --[default]--> [paid { orderId, customerId, note? }]\nreadmodel Orders(customerId) = [paid*(customerId)] => { ${shape} }\n`, 'unsourced-view-field', 'unsourced-event-field').map((f) => /shows (.*), which/.exec(f[2])[1]);
  assert.deepEqual(at('orders: [{ orderId, price }]'), ['"price"']);
  assert.deepEqual(at('who: { customerId, city? }, orders: [{ orderId, lines: [{ sku, n: count(paid*(customerId)) }] }]'), ['"city", "sku"']);
  assert.deepEqual(at('price, orders: [{ price }]'), ['"price"'], 'one name is told once');
  assert.deepEqual(at('note, orders: [{ orderId, note?, total: sum(a, b) }]'), []);
  assert.deepEqual(at('note?'), []);
});

test('#596: a name with un, re, de or dis before one of its words is the other half of a pair, not a typo', () => {
  const read = (known, name) => told(`user -> act(id)\n  --[default]--> [${known} { id }]\nreadmodel R(id) = [${name}*(id)] => { id }\n`, 'read-unknown-event', 'assumed-events').map((f) => f[0]);
  const pairs = [['post-liked', 'post-unliked'], ['user-locked', 'user-unlocked'], ['card-linked', 'card-unlinked'], ['user-muted', 'user-unmuted'], ['order-opened', 'order-reopened'], ['invoice-sent', 'invoice-resent'], ['user-activated', 'user-deactivated'], ['card-connected', 'card-disconnected'], ['PostLiked', 'PostUnliked']];
  for (const [a, b] of pairs) for (const [known, name] of [[a, b], [b, a]]) assert.deepEqual(read(known, name), ['info'], `${name}, with ${known} recorded`);
  for (const [known, name] of [['order-paid', 'order-payed'], ['order-reopened', 'order-repoened'], ['post-unliked', 'post-unlikd'], ['OrderPaid', 'OrderPayed']]) assert.deepEqual(read(known, name), ['warn'], `${name}, with ${known} recorded`);
});

test('#596: skipping names that cannot be close changes no answer', () => {
  const { eventTypos } = require('../lib/rules/profile');
  const { nearest } = require('@productline/kernel/nearest');
  let seed = 7; // fixed, so a failure repeats
  const pick = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const letter = () => 'abcdnorst-19'[pick(12)]; // no e, i or u, so no name is another with un, re, de or dis before it
  let hits = 0;
  for (let i = 0; i < 500; i++) {
    const names = [...new Set(Array.from({ length: 12 }, () => Array.from({ length: 5 + pick(5) }, letter).join('')))];
    const typed = [...names[0]];
    for (let edits = pick(4); edits > 0; edits--) typed.splice(pick(typed.length), pick(2), ...(pick(2) ? [letter()] : []));
    const name = typed.join('');
    const model = { views: [], events: new Map(names.map((n) => [n, { name: n, emittedBy: ['x'] }])), assumedEvents: () => [name] };
    const want = name.length > 3 ? nearest(name, names) : undefined;
    if (want) hits++;
    assert.equal(eventTypos(model).get(name), want, `${name} among ${names}`);
  }
  assert.ok(hits > 100 && hits < 500, `${hits} of 500 are close`);
});

// ---- #370: filters, which the reader of a list may give ----

const PAYMENTS = (params, shape = 'txId, status, amount') => `actor clerk\nclerk -> queue(txId, payeeId, status, amount)\n  --[default]--> [payment-queued { txId, payeeId, status, amount }]\nreadmodel Payments(${params}) = [payment-queued*(payeeId)] => { ${shape} } @query(returns=page)\n`;
const filtered = (...a) => told(PAYMENTS(...a), 'read-unknown-field', 'unsourced-view-field');

test('#370: a filter close to a field that exists asks for that field, and any other name is no typo', () => {
  const typo = (name, near) => [['warn', 4, `Read model "Payments" is filtered by "${name}", a field neither it nor its events have; did you mean "${near}"?`]];
  assert.deepEqual(filtered('payeeId, stauts?'), typo('stauts', 'status'));
  assert.deepEqual(filtered('payeeId, amuont: range'), typo('amuont', 'amount'));
  assert.deepEqual(filtered('payeeId, totl?', 'txId, total: sum(payment-queued*(payeeId).amount)'), typo('totl', 'total'), 'a field the read model computes');
  for (const params of ['payeeId, status?, amount?: range', 'limit?, after?, search?: text', 'payeId', 'period: range']) assert.deepEqual(filtered(params), [], params);
  assert.deepEqual(filtered('payeeId, total?', 'txId, total: sum(payment-queued*(payeeId).amount)'), []);
  assert.deepEqual(told(PAYMENTS('payeeId, stauts?').replace(' { txId, payeeId, status, amount }]', ']'), 'read-unknown-field'), [], 'an event whose fields are not stated');
});

test('#370: a filter is no source of a field', () => {
  assert.deepEqual(filtered('payeeId, region?', 'txId, region').map((f) => f[2].split(',')[0]), ['Read model "Payments" shows "region"']);
  assert.deepEqual(filtered('payeeId, region', 'txId, region'), [], 'a key is');
});
