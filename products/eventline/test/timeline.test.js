'use strict';

/* The timeline (#478): one column for each step, in the order written, under its slice's name. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { parse, render, check, linkMap } = require('../lib');
const { buildTimeline } = require('../lib/diagram/timeline');

const example = (name) => fs.readFileSync(path.join(__dirname, '..', 'examples', `${name}.dsl`), 'utf8');
const build = (text, context) => buildTimeline(parse(text), { context });
const step = (d, name) => d.steps.find((s) => s.name === name);
const box = (svg, id) => { const at = svg.indexOf(`data-id="${id}"`); assert.ok(at > 0, `${id} is drawn`); return svg.slice(at, svg.indexOf('</g>', at)); };
const place = (svg, id) => { const [, x, y] = box(svg, id).match(/<rect x="([\d.]+)" y="([\d.]+)"/); return { x: +x, y: +y }; };

const SHOP = `actor clerk
context Orders {
  clerk -> place(id, total, note) @slice("Take an order") @trigger(type=ui, name="Till", part="Pay")
    --[default]--> [order-placed { id }]
    --[again]--> [order-repeated { id }]
  clerk -> cancel(id)
    --[default]--> [order-cancelled { id }]
  readmodel Orders(id) = [order-placed, order-cancelled, order-paid] => { id } @slice("Take an order") @trigger(type=ui, name="Order list")
  every 1 hours from [Orders(id), Stock(id), Gone(id)] -> packer -> pack(id)
  order-shipped -> mailer -> [mail-sent { id }]
  order-placed -> booker -> cancel(id)
  order-placed -> caller -> phone(id)
}
context Store {
  readmodel Stock(id) = [order-shipped] => { id }
  packer -> pack(id)
    --[default]--> [order-shipped { id }]
}
`;

test('steps with one @slice stand side by side where the first is written; a step without one stands alone', () => {
  const d = build(SHOP);
  assert.deepEqual(d.slices.map((s) => [s.name, s.named, s.steps.length]).slice(0, 3), [['Take an order', true, 2], ['cancel', false, 1], ['mailer', false, 1]]);
  assert.deepEqual(d.steps.slice(0, 2).map((s) => s.name), ['place', 'Orders']);
  const svg = render(parse(SHOP), 'timeline');
  assert.match(svg, /<title>cancel \(no @slice\)<\/title>/);
  assert.match(svg, /<title>Take an order<\/title>/);
});

test('a step is one straight line down, and its events are stacked under it', () => {
  const svg = render(parse(SHOP), 'timeline');
  const at = ['act', 'cmd:place', 'evt:order-placed', 'evt:order-repeated'].slice(1).map((id) => place(svg, id));
  assert.equal(new Set(at.map((p) => p.x)).size, 1);
  assert.ok(at[0].y < at[1].y && at[1].y < at[2].y);
  assert.ok(!/NaN|undefined/.test(svg));
});

test('an event nothing records stands under the first step that reads it, below what that step records', () => {
  const d = build('a-b -> w -> [c-d { id }]\nreadmodel V(id) = [a-b, e-f] => { id }\n');
  assert.deepEqual(d.steps.map((s) => s.outside.map((e) => e.name)), [['a-b'], ['e-f']]);
  const svg = render(parse('a-b -> w -> [c-d { id }]\nreadmodel V(id) = [a-b, e-f] => { id }\n'), 'timeline');
  assert.ok(place(svg, 'evt:c-d').y < place(svg, 'evt:a-b').y);
  assert.equal(place(svg, 'evt:c-d').x, place(svg, 'evt:a-b').x);
  assert.match(box(svg, 'evt:a-b'), /stroke-dasharray.*nothing here records it/);
  assert.equal(place(svg, 'evt:e-f').x, place(svg, 'view:V').x);
});

test('a command\'s screen shows two inputs, how many more, and its part; a read model\'s screen only its name', () => {
  const svg = render(parse(SHOP), 'timeline');
  const till = box(svg, 'actor:place');
  for (const s of ['Till', '>id<', '>total<', '+1 more', 'Pay', 'clerk']) assert.ok(till.includes(s), s);
  assert.ok(!till.includes('>note<'));
  const list = box(svg, 'screen:Orders');
  assert.ok(list.includes('Order list'));
  assert.ok(!/more|button|>id</.test(list));
  assert.match(svg, /data-from="view:Orders" data-to="screen:Orders"/);
  assert.match(box(render(parse('actor u\nu -> go(id)\n  --> [a-b { id }]\n'), 'timeline'), 'actor:go'), /screen not named/);
});

test('a schedule of one hour reads as every hour', () => {
  assert.equal(build('every 1 hours -> w -> [a-b { id }]\n').steps[0].who.sub, 'every hour');
  assert.equal(build('every 2 hours -> w -> [a-b { id }]\n').steps[0].who.sub, 'every 2 hours');
});

test('a processor that sends another issuer\'s command, or one nobody states, still has its step', () => {
  const d = build(SHOP);
  const by = (who) => d.steps.find((s) => s.who && s.who.name === who);
  assert.deepEqual([by('booker').name, by('booker').note, !!by('booker').dashed], ['cancel', 'also started by clerk', false]);
  assert.deepEqual([by('caller').name, by('caller').note, by('caller').dashed], ['phone', 'not modeled', true]);
  assert.equal(d.steps.filter((s) => s.name === 'pack').length, 1, 'a processor that is the issuer is the command\'s own step');
});

test('with a context, only its statements are drawn, and what they take from elsewhere says where that is stated', () => {
  const d = build(SHOP, 'Orders');
  assert.deepEqual([step(d, 'pack').note, step(d, 'pack').dashed, step(d, 'pack').events], ['in Store', true, []]);
  assert.equal(step(d, 'pack').who.sub, 'reads Stock in Store, Gone (not modeled)');
  assert.ok(!step(d, 'Stock'));
  assert.deepEqual(d.steps.flatMap((s) => s.outside), [{ name: 'order-paid', note: 'nothing here records it' }, { name: 'order-shipped', note: 'recorded in Store' }]);
  assert.match(render(parse(SHOP), 'timeline', 'svg', 'light', { context: 'Orders' }), / · timeline · Orders/);
  assert.deepEqual(build(SHOP, 'Store').steps.map((s) => s.name), ['Stock', 'pack']);
  assert.throws(() => render(parse(SHOP), 'timeline', 'svg', 'light', { context: 'Nope' }), { code: 'UNKNOWN_CONTEXT' });
});

test('a command two contexts state, a statement outside any context, and a policy without a slice of its own', () => {
  const two = `context A {
  u -> go(id)
    --[default]--> [a-b { id }]
}
context B {
  u -> go(id)
    --[default]--> [a-c { id }]
}
x-y -> w -> go(id)
v -> stop(id)
  --[default]--> [x-y { id }]
`;
  const d = build(two);
  assert.equal(d.steps.find((s) => s.who.name === 'w').note, 'stated in several contexts');
  const inA = build(`${two}context C {\n  readmodel V(id) = [x-y] => { id }\n  x-y -> z -> stop(id)\n}\n`, 'C');
  assert.deepEqual(inA.steps[0].outside, [{ name: 'x-y', note: 'recorded outside any context' }]);
  assert.equal(inA.steps[1].note, 'outside any context');
});

test('a long slice name takes two lines and is cut after that; its title has it whole', () => {
  const name = 'Remind every customer about each of their very late invoices again';
  const svg = render(parse(`actor u\nu -> go(id) @slice("${name}")\n  --> [a-b { id }]\n`), 'timeline', 'svg', 'no-such-theme');
  assert.ok(svg.includes(`<title>${name}</title>`));
  const lines = [...svg.matchAll(/font-size="12.5"[^>]*>([^<]+)</g)].map((m) => m[1]);
  assert.equal(lines.length, 2);
  assert.ok(lines[1].endsWith('\u2026') && lines.every((l) => l.length <= 20), lines.join('|'));
});

test('a screen without a name says so, for a read model too', () => {
  assert.match(box(render(parse('readmodel V(id) = [a-b] => { id } @trigger(type=ui)\n'), 'timeline'), 'screen:V'), /screen not named/);
});

test('with links, a box opens the same box on the board, @link can lead to the timeline, and each id is there once', () => {
  const m = parse(SHOP), map = linkMap(m);
  assert.deepEqual(map.timeline['cmd:place'].map((t) => [t.diagram, t.node]), [['eventmodel', 'cmd:place']]);
  assert.equal(map.timeline['screen:Orders'], undefined, 'the board has no such box');
  const svg = render(m, 'timeline', 'svg', 'light', { links: true });
  const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((x) => x[1]);
  assert.equal(ids.length, new Set(ids).size);
  assert.match(svg, /href="eventmodel\.svg#cmd:place"/);
  const linked = parse('user -> go(id) @link(to="timeline", node="evt:x-done")\n  --[default]--> [x-done { id }]\n');
  assert.deepEqual(check(linked).filter((f) => f.rule === 'link-target'), []);
  assert.match(render(linked, 'eventmodel', 'svg', 'light', { links: true }), /href="timeline\.svg#evt:x-done"/);
});

test('a light and a dark drawing on one page each keep their own arrowheads', () => {
  const heads = (theme) => {
    const svg = render(parse(SHOP), 'timeline', 'svg', theme);
    const colours = new Map([...svg.matchAll(/<marker id="([^"]+)".*?fill="([^"]+)"/g)].map((m) => [m[1], m[2]]));
    const lines = [...svg.matchAll(/stroke="([^"]+)" stroke-width="1.4" marker-end="url\(#([^)]+)\)"/g)];
    assert.ok(lines.length);
    for (const [, stroke, id] of lines) assert.equal(colours.get(id), stroke);
    return new Set(lines.map((l) => l[2]));
  };
  const light = heads('light'), dark = heads('dark');
  assert.equal(light.size, 2);
  assert.ok([...light].every((id) => !dark.has(id)));
});

test('names from the model are escaped', () => {
  const svg = render(parse('actor u\nu -> go(id) @slice("<b>&") @trigger(type=ui, name="<i>")\n  --> [a-b { id }]\n'), 'timeline');
  assert.ok(!/<b>|<i>/.test(svg));
});

test('an empty model draws an empty timeline', () => {
  assert.match(render(parse('system A {}\n'), 'timeline'), /0 steps, 0 named slices/);
});

test('the command line draws it as svg and says why it has no other format', () => {
  const run = (...a) => spawnSync(process.execPath, [path.join(__dirname, '..', 'bin', 'eventline-axi'), 'diagram', 'timeline', path.join(__dirname, '..', 'examples', 'billing.dsl'), ...a], { encoding: 'utf8' });
  assert.equal(run().stdout, render(parse(example('billing')), 'timeline'));
  const dot = run('-f', 'dot');
  assert.equal(dot.status, 1);
  assert.match(dot.stderr, /^error: the timeline is drawn as svg only, not as dot$/m);
});

test('a box is called what the event model calls it: a person an actor, an outside system an external, a read model\'s screen a screen (#635)', () => {
  const model = parse(`system Shop {\n  external: stripe (payments)\n}\nactor clerk\nclerk -> open(id)\n  --> [opened { id }]\nstripe -> settle(id)\n  --> [settled { id }]\nstripe -> refund(id) @trigger(type=ui, name="Portal")\n  --> [refunded { id }]\nreadmodel Orders(id) = [opened] => { id } @trigger(type=ui, name="Order list")\nopened -> mailer -> [mail-sent { id }]\n`);
  const kinds = (diagram) => new Map([...render(model, diagram).matchAll(/<g class="nd"(?: data-of="[^"]*")? data-id="([^"]*)" data-kind="([^"]*)"/g)].map(([, id, kind]) => [id, kind]));
  const [line, board] = [kinds('timeline'), kinds('eventmodel')];
  assert.deepEqual(['actor:open', 'actor:settle', 'actor:refund', 'screen:Orders'].map((id) => line.get(id)), ['actor', 'external', 'external', 'screen']);
  for (const [id, kind] of line) if (board.has(id)) assert.equal(kind, board.get(id), id);
  assert.deepEqual(new Set(buildTimeline(model).nodes.map((n) => n.kind)), new Set(line.values()), 'the links see the same kinds');
});

test('a command and a read model are told with their parameters, as on the event model, and drawn with the short name (#635)', () => {
  const model = parse(`clerk -> open(id, note?)\n  --> [opened { id, at }]\nreadmodel Daily(id, day: range) = [opened(id)] => { id, day: at }\nfrom [Daily(id, day)] -> sweeper -> open(id, note)\nopened -> mailer -> send()\n`);
  const boxes = (diagram) => [...render(model, diagram).matchAll(/<g class="nd"[^>]*? data-id="((?:cmd|view):[^"~]*)[^"]*"[^>]* data-label="([^"]*)"[^>]*>(.*?)<\/g>/g)];
  const labels = (diagram) => new Map(boxes(diagram).map(([, id, label]) => [id, label]));
  const line = labels('timeline'), board = labels('eventmodel');
  assert.deepEqual([...line], [['cmd:open', 'open(id, note?)'], ['view:Daily', 'Daily(id, day: range)'], ['cmd:send', 'send']]);
  for (const id of ['cmd:open', 'view:Daily']) assert.equal(line.get(id), board.get(id), id);
  for (const [, id, , drawn] of boxes('timeline')) assert.match(drawn, new RegExp(`>${id.split(':')[1]}</text>`), id);
});
