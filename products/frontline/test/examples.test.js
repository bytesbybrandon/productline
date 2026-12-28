import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { frontline } from '../src/index.js';
import { drawScreen, drawPage } from '../src/design.js';
import { examplesOf } from '../src/examples.js';

const require = createRequire(import.meta.url);
const { parse } = require('eventline-axi/parser');
const { check } = require('eventline-axi');
const text = readFileSync(new URL('./fixtures/examples.dsl', import.meta.url), 'utf8');
const run = (dsl) => frontline(dsl, { parse, check });
const drawn = (name, dsl = text) => { const r = run(dsl); return drawScreen(r, { screen: r.screens.find((s) => s.name === name) }); };
const bodyRowsOf = (html) => html.split('<tbody>')[1].split('</tbody>')[0].split('</tr>');
const bodyRows = (html) => bodyRowsOf(html).slice(0, 3);

test('FR-035: the arguments of when fill the inputs of that command, and the scenario is named', () => {
  const form = drawn('ToolsPage').split('<h3>Add tool</h3>')[1].split('</section>')[0];
  assert.match(form, /value="Drill &quot;9000&quot;"/);
  assert.match(form, /type="date" autocomplete="off" value="2026-03-05"/);
  assert.match(form, /type="checkbox" checked/);
  assert.match(form, /<span>Deposit<\/span><input[^>]*autocomplete="off">/, 'the first scenario gives no deposit, and a second one is not mixed in');
  assert.match(form, /Example from the scenario “The clerk adds a drill”/);
  assert.doesNotMatch(drawn('ToolsPage'), /Prose/);
});

test('FR-035: a list shows the events of the one source that gives most of its fields', () => {
  const html = drawn('ToolsPage');
  const rows = bodyRows(html);
  assert.match(rows[0], /Saw &lt;b&gt;&amp; &quot;co&quot;&lt;\/b&gt;/, 'markup in a value is text');
  assert.match(rows[1], /Drill.*2026-03-05/);
  assert.match(rows[2], /g-bar/);
  assert.doesNotMatch(html, /Handsaw|Saw again/, 'not another source, nor a second event for the same tool');
  assert.match(html, /Each row with values is one tool-added event, from the scenario “The clerk adds a drill”/);
  assert.match(rows[0], /data-label="Deposit"><span class="g-bar"/, 'a computed field stays a bar');
});

test('FR-035: of two sources that give as many fields, the first the read model names is used', () => {
  assert.match(drawn('NamesPage'), /Handsaw/);
  assert.doesNotMatch(drawn('NamesPage'), />Drill<|Saw </);
});

test('FR-036: a record shows one event, and what it does not give stays a bar', () => {
  const html = drawn('ToolPage');
  assert.match(html, /<dt>Name<\/dt><dd>Drill<\/dd>.*<dt>Deposit<\/dt><dd>35<\/dd>/);
  assert.match(html, /<dt>Repairs<\/dt><dd><span class="g-bar"/);
  assert.match(html, /The values are one tool-added event, from the scenario “The clerk adds a drill”/);
});

test('FR-036: the page says once whether the model holds examples', () => {
  const says = (dsl) => drawPage(run(dsl)).match(/Example values come from|The model holds no examples/g);
  assert.deepEqual(says(text), ['Example values come from']);
  assert.deepEqual(says(text.replace(/^ *(given|when|then) .*\n/gm, '')), ['The model holds no examples']);
});

test('FR-035: on the page of a refusal, the scenario that ends in it fills the form', () => {
  const r = run(text);
  const screen = r.screens.find((s) => s.name === 'ToolsPage');
  const refused = drawScreen(r, { screen, state: 'reject:NAME_MISSING' });
  assert.match(refused, /<span>Deposit<\/span><input[^>]* value="5">/);
  assert.match(refused, /Example from the scenario “No name is given”/);
  assert.doesNotMatch(refused, /9000/);
  const other = run(text.replace('then reject NAME_MISSING', 'then reject OTHER'));
  assert.match(drawScreen(other, { screen: other.screens.find((s) => s.name === 'ToolsPage'), state: 'reject:NAME_MISSING' }), /9000/, 'with no such scenario, the first one stays');
});

test('FR-035: a button on a row is filled in the row its scenario is about', () => {
  const rows = bodyRows(drawn('ToolsPage'));
  assert.deepEqual(rows.map((row) => /value="Drill two"/.test(row)), [false, true, false]);
  assert.match(rows[1], /Example from the scenario “The clerk renames the drill”/);
});

const context = (name, value, shape = 'v: text', fields = '{ v }') => `context ${name} {\n  boundary T${name}(id)\n  A -> go${name}(id: id) in T${name}(id)\n    --[default]--> [e ${fields}]\n    scenario "s${name}" {\n      given [e { ${value} }]\n      when go${name}()\n      then [e]\n    }\n  readmodel L${name}() = [e*] => { ${shape} }\n    @query(returns=list)\n    @trigger(type=ui, name="P${name}")\n}\n`;
const model = (...contexts) => `actor A { auth: session }\n${contexts.join('')}`;

test('FR-035: a refusal stands in the row that its scenario is about', () => {
  const dsl = text.replace('on [tool-added(toolId)]', 'on [tool-added(toolId)]\n    --[gone]--> reject GONE')
    .replace('scenario "The clerk renames the drill"', 'scenario "The drill is gone" {\n      when renameTool(toolId: "t2", name: "Drill three")\n      then reject GONE\n    }\n    scenario "The clerk renames the drill"');
  const at = (model) => { const r = run(model); return bodyRowsOf(drawScreen(r, { screen: r.screens.find((s) => s.name === 'ToolsPage'), state: 'reject:GONE' })).findIndex((row) => /GONE has no message/.test(row)); };
  assert.equal(at(dsl), 2, 'after the second row, which is t2');
  assert.equal(at(dsl.replace('then reject GONE', 'then [tool-renamed]')), 1, 'with no such scenario, after the first');
});

test('FR-036: only a stated value is an example', () => {
  const one = (...args) => examplesOf(parse(model(context('C', ...args)))).views.values().next().value?.rows[0].values.get('v');
  const none = ['v: ""', 'v', 'v: v', 'v: null', 'v: now()', 'v: ["a", "b"]', 'v: "a" + "b"', 'v: a+b', 'v: customer.name', 'v: w, w: 1', 'v: id', 'v: text', 'v: list[text]'];
  assert.deepEqual(none.map((f) => one(f)), none.map(() => undefined));
  assert.deepEqual(['v: 4.50', 'v: true', 'v: tool-1', 'v: 2026-03-05', 'v: 2026-03-05T10:00:00Z', 'v: "a\\nb"', 'v: "C:\\dir"'].map((f) => one(f)), ['4.50', 'true', 'tool-1', '2026-03-05', '2026-03-05T10:00:00Z', 'a\nb', 'C:\\dir']);
  const computed = ['v: other', 'v: v2', 'v: names[0]', 'v: w'];
  assert.deepEqual(computed.map((shape) => one('v: 1', shape)), computed.map(() => undefined), 'a word that is no known type');
  assert.deepEqual(['v', 'v: e.v', 'v: other.v', 'v: w', 'v: upper(v)'].map((shape) => one('v: 1', shape, '{ v, w }')), ['1', '1', undefined, undefined, undefined], 'w is a field of the event, though the example does not state it');
});

test('FR-036: a word that names what the command is given, a type of the model, or a field elsewhere in the read model is no value', () => {
  const dsl = (value, shape) => model(`context C {\n  boundary T(id)\n  A -> go(id: id, name: text, price: Money) in T(id)\n    --[default]--> [e { id, title }]\n    scenario "s" {\n      when go(id: "1", name: "Drill", price: Money)\n      then [e { id: "1", ${value} }]\n    }\n  A -> other(id: id) in T(id)\n    --[default]--> [f { id, nickname }]\n  readmodel L(label: text) = [e*, f*] => { ${shape} }\n    @query(returns=list)\n}\n`);
  const got = (value, shape) => { const { views, commands } = examplesOf(parse(dsl(value, shape))); return [views.values().next().value?.rows[0].values.get('title'), commands.values().next().value.values.get('price')]; };
  assert.deepEqual(got('title: "Drill"', 'title: text'), ['Drill', undefined]);
  assert.deepEqual(got('title: "Drill"', 'title: Money'), ['Drill', undefined], 'a type the model gives a parameter');
  assert.deepEqual([got('title: name', 'title: text'), got('title: "Drill"', 'title: nickname'), got('title: "Drill"', 'title: label')].map(([title]) => title), [undefined, undefined, undefined]);
});

test('spec 085 FR-017: a type on a field of a declared event is a type of the model, and the name of a field beside it is not', () => {
  const dsl = (declared, expr) => `event bare\nevent tool-added { ${declared} }\ncontext C {\n  boundary T(id)\n  A -> add(id: id) in T(id)\n    --[default]--> [tool-added]\n    scenario "s" {\n      when add(id: "1")\n      then [tool-added { price: 35 }]\n    }\n  readmodel L() = [tool-added*] => { price: ${expr} }\n    @query(returns=list)\n}\n`;
  const price = (declared, expr) => examplesOf(parse(dsl(declared, expr))).views.values().next().value?.rows[0].values.get('price');
  assert.equal(price('price: money', 'money'), '35');
  assert.equal(price('price: money[]', 'money'), '35');
  assert.equal(price('price: money', 'cash'), undefined, 'a word the model never uses as a type');
  assert.equal(price('price, total: price, cost: total', 'total'), undefined, 'a field of the declaration');
  assert.equal(price('price, at: clock.wall()', 'clock'), undefined, 'a call');
});

test('FR-036: an event that two contexts record keeps its examples in each', () => {
  const both = model(context('C', 'v: "from C"'), context('D', 'v: "from D"'));
  assert.match(drawn('PC', both), /from C/);
  assert.doesNotMatch(drawn('PC', both), /from D/);
  assert.match(drawn('PD', both), /from D/);
  assert.doesNotMatch(drawn('PD', both), /from C/);
  const read = both.replace(/--\[default\]--> \[e \{ v \}\]\n    scenario "sD"[^}]*\}[^}]*\}\n/, '--[default]--> [other]\n');
  assert.match(drawn('PD', read), /from C/, 'an event only one context records is read from anywhere');
});

test('FR-036: a declared event is no recording, and an event a policy records has examples too', () => {
  const policy = '  policy Mail = e { v } -> mailer -> [mailed { w }]\n  readmodel LM() = [mailed*] => { w: text }\n    @query(returns=list)\n    @trigger(type=ui, name="PM")\n';
  const reader = 'context D {\n  readmodel LD() = [e*] => { v: text }\n    @query(returns=list)\n    @trigger(type=ui, name="PD")\n  readmodel LN() = [bare*] => { v: text }\n    @query(returns=list)\n    @trigger(type=ui, name="PN")\n}\n';
  const dsl = `event bare\nevent e { v, u }\n${model(context('C', 'v: "from C"').replace('then [e]', 'then [mailed { w: "sent" }]').replace('given [', 'given [bare { v: "left" }, ').replace(/\}\n$/, `${policy}}\n`), reader)}`;
  assert.match(drawn('PD', dsl), /from C/, 'a declaration outside every context is not a second one that records it');
  assert.match(drawn('PN', dsl), /left/, 'a declaration with no field list');
  assert.match(drawn('PM', dsl), /sent/);
  assert.doesNotMatch(drawn('PD', dsl.replace('=> { v: text }\n    @query(returns=list)\n    @trigger(type=ui, name="PD")', '=> { v: u }\n    @query(returns=list)\n    @trigger(type=ui, name="PD")')), /from C/, 'u is a field that only the declaration lists');
});

test('FR-036: a model whose examples fit no field on a screen still holds examples', () => {
  assert.match(drawPage(run(model(context('C', 'zz: "real"')))), /Example values come from/);
});
