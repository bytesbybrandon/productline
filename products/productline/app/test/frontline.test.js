// Spec 075 FR-016: the page shows what frontline-axi prints. runFrontline, as the page calls it, against frontline() and its rows
// on the eventline-axi that frontline-axi itself resolves, the CLI's, on every fixture; and the binary itself on one.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { frontline, countsOf, screenRows, findingRows, flowsOf as stopsOf } from 'frontline-axi';
import { checksOf, runFrontline, FILE } from '../src/lib/frontline.ts';
import { STARTER, drawScreen, placed, readTokens, setBy } from '../src/lib/frontline-design.ts';
import { cueOf, doneWith, flowsOf, screenAt } from '../src/lib/frontline-play.ts';
import { openGaps } from '../src/lib/frontline-gaps.ts';
import { idOf, isPart, statesOf, inputFor, leftoversOf, readAddress, startSize, wouldRecord, writeAddress } from '../src/lib/frontline-view.ts';

const require = createRequire(import.meta.url);
const entry = require.resolve('frontline-axi');
const cliEventline = createRequire(entry)('eventline-axi');
const pkg = path.dirname(require.resolve('frontline-axi/package.json'));
const fixtures = path.join(pkg, 'test', 'fixtures');
const bin = path.join(pkg, 'bin', 'frontline-axi.mjs');
const here = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => fs.readFileSync(path.join(fixtures, f), 'utf8');
const strip = (data) => JSON.parse(JSON.stringify(data, (k, v) => (['command', 'view', 'element', 'policy'].includes(k) ? undefined : v)));

for (const file of fs.readdirSync(fixtures).filter((f) => f.endsWith('.dsl'))) {
  test(`${file}: the page's result is frontline() and its rows on the CLI's eventline (FR-016)`, () => {
    const text = read(file);
    const r = frontline(text, { parse: cliEventline.parse, check: cliEventline.check, file: FILE });
    const got = runFrontline(text);
    assert.equal(got.ok, true);
    // The model is the parser's own, which the editor's completion reads.
    assert.deepEqual(got.model.commands.map((c) => [c.name, c.line]), r.model.commands.map((c) => [c.name, c.line]));
    assert.equal(openGaps(got).length, got.counts.coverage, 'a gap in the panel for each coverage finding it counts');
    assert.deepEqual({ ...got, model: null, result: null }, {
      ok: true, counts: countsOf(r), ...screenRows(r), findings: findingRows(r), html: r.html,
      drawn: strip(r.screens), coverage: strip(r.coverage), system: r.model.system?.name ?? null, model: null, result: null,
    });
  });
}

test('billing.dsl: the frontline-axi binary prints the same counts and draws the same wireframe (FR-016)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frontline-page-'));
  fs.copyFileSync(path.join(fixtures, 'billing.dsl'), path.join(dir, FILE));
  const run = (...args) => spawnSync(process.execPath, [bin, ...args], { cwd: dir, encoding: 'utf8' });
  const got = runFrontline(read('billing.dsl'));
  assert.deepEqual(JSON.parse(run(FILE, '-f', 'json').stdout).counts, got.counts);
  assert.equal(run('draw', FILE, '-o', 'out.html').status, 0);
  assert.equal(fs.readFileSync(path.join(dir, 'out.html'), 'utf8'), got.html);
  const broken = 'system A {\n  actor\n';
  fs.writeFileSync(path.join(dir, FILE), broken);
  const { message, line } = runFrontline(broken);
  assert.match(message, /\(line \d+\)$/); // it names the line itself, and the page has no file to name
  assert.equal(`error: parse failed: ${FILE}:${line}: ${message}\n`, run(FILE).stderr);
});

test('an error that is not a parse error is worded as the CLI words its exit 70', () => {
  assert.deepEqual(runFrontline('', () => { throw new Error('boom'); }), { ok: false, message: 'frontline hit an unexpected error: boom' });
});

test('the examples are the fixtures, byte for byte (FR-012)', () => {
  for (const f of ['billing.dsl', 'twitter-pure.dsl', 'twitter-ui.dsl']) {
    assert.equal(fs.readFileSync(path.join(here, '..', 'src', 'examples', 'frontline', f), 'utf8'), read(f), f);
  }
});

test('a screen\'s states come from the engine\'s data', () => {
  const got = runFrontline(read('billing.dsl'));
  const invoices = got.drawn.find((s) => s.name === 'InvoicesPage');
  assert.deepEqual(statesOf(invoices), [{ id: 'normal', label: 'Normal', gap: false }, { id: 'reject:AMOUNT_INVALID', label: 'AMOUNT_INVALID', gap: true }]);
  const ui = runFrontline(read('twitter-ui.dsl')).drawn;
  const states = ui.flatMap(statesOf).map((s) => s.id);
  assert.ok(states.some((s) => s.startsWith('empty:')), states.join(' '));
});

test('a press says what the command records, and a type picks its input (spec 081 FR-024)', () => {
  const { model, drawn } = runFrontline(`actor A
actor B
A -> go(id: id) in Go(id) @trigger(type=ui, name="P")
  --[x]--> [went { id }, seen { id }]
  --[y]--> [stayed { id }]
  --[z]--> reject NO
  --[always]--> [logged { id }]
A -> no(id: id) in Go(id) @trigger(type=ui, name="P")
  --[z]--> reject NO
`);
  assert.deepEqual(drawn[0].parts.map((p) => wouldRecord(model, p)), ['go would record went and seen, or stayed, and always logged.', 'no would record nothing.']);
  assert.deepEqual(['boolean', 'yesno', 'date', 'datetime', 'number', 'text', null].map((t) => inputFor(t).type), ['checkbox', 'checkbox', 'date', 'datetime-local', 'text', 'text', 'text']);
  assert.equal(inputFor('number').inputMode, 'decimal');
});

test('a leftover message belongs to its own command (spec 081 FR-024)', () => {
  const { coverage, drawn } = runFrontline(fs.readFileSync(path.join(here, '..', 'src', 'examples', 'frontline', 'tool-library.dsl'), 'utf8'));
  const has = drawn.flatMap((s) => s.parts).filter((p) => leftoversOf(coverage, p).length).map((p) => [p.name, leftoversOf(coverage, p)]);
  assert.deepEqual(has, [['extendLoan', ['TOOL_BOOKED']]]);
});

test('a suggestion named like a stated screen has an id of its own', () => {
  const text = read('billing.dsl').replace(/(\n.*-> refundInvoice\(.*\n)/, '$1    @trigger(type=ui, name="InvoiceStatusScreen")\n');
  const { drawn } = runFrontline(text);
  assert.deepEqual(drawn.map((s) => idOf(drawn, s)), ['InvoicesPage', 'InvoiceStatusScreen', 'InvoiceStatusScreen (suggested)', 'OverdueInvoicesScreen']);
});

test('the address keeps the example, the size, the screen and the state, and drops the defaults', () => {
  const models = ['billing', 'twitter-pure', 'twitter-ui'];
  assert.deepEqual(readAddress(''), { model: null, level: 'wire', screen: null, state: 'normal', size: null });
  assert.deepEqual(readAddress('?model=nope&size=huge'), { model: 'nope', level: 'wire', screen: null, state: 'normal', size: null });
  const a = { model: 'twitter-ui', level: 'design', screen: 'TimelineScreen', state: 'empty:Timeline', size: 'phone' };
  assert.equal(writeAddress(a), '?model=twitter-ui&level=design&size=phone&screen=TimelineScreen&state=empty%3ATimeline');
  assert.deepEqual(readAddress(writeAddress(a)), a);
  assert.equal(writeAddress({ ...a, level: 'wire', size: null, screen: null, state: 'normal' }), '?model=twitter-ui');
  assert.equal(writeAddress({ ...a, level: 'wire', size: 'desktop', screen: null, state: 'normal' }), '?model=twitter-ui&size=desktop');
});

test("the examples' tokens files are the mock's, and one line says what a file sets (spec 083 FR-009, FR-012)", () => {
  for (const name of ['billing', 'tool-library']) {
    const own = fs.readFileSync(path.join(here, `../src/examples/frontline/${name}.tokens.json`), 'utf8');
    assert.equal(own, fs.readFileSync(path.join(here, `../../../../specs/068-frontline/mocks/models/${name}.tokens.json`), 'utf8'));
    assert.equal(setBy(readTokens(own)), 'tokens.json sets 18 of 29 names.');
  }
  assert.equal(setBy(readTokens(STARTER)), 'tokens.json sets 29 of 29 names.');
  const pale = { color: { muted: { $value: '#eeeeee' }, danger: { $value: '#f9e9e9' }, brand: { $value: '#000000' } } };
  assert.equal(setBy(readTokens(JSON.stringify(pale))), 'tokens.json sets 2 of 29 names, 1 not used, 3 colors changed for contrast.');
});

test('the page opens at the largest size that is drawn at about half or more, else at the phone\'s (spec 083 FR-017)', () => {
  assert.deepEqual([343, 446, 687, 2000].map(startSize), ['phone', 'tablet', 'desktop', 'desktop']);
  assert.deepEqual([410, 411, 617, 618].map(startSize), ['phone', 'tablet', 'tablet', 'desktop']);
});

for (const file of fs.readdirSync(fixtures).filter((f) => f.endsWith('.dsl'))) {
  test(`${file}: placed() names the parts and row buttons in the order the full design draws them, in every state (spec 083 FR-003)`, () => {
    const { result, drawn } = runFrontline(read(file));
    const human = (name) => name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
    drawn.forEach((s, i) => {
      for (const { id } of statesOf(s)) {
        const sections = drawScreen(result, { screen: result.screens[i], state: id }).split('<section class="g-part').slice(1);
        const told = placed(s.parts);
        assert.deepEqual(sections.map((h) => /<h3>([^<]*)/.exec(h)[1].toLowerCase()), told.map(({ part }) => human(part.name)), `${s.name} ${id}`);
        sections.forEach((h, n) => {
          const row = h.split('<div class="g-acts">')[1] ?? '';
          const buttons = [...row.split('</div></td>')[0].matchAll(/class="g-btn">([^<]*)/g)].map((m) => m[1].toLowerCase());
          if (row || told[n].acts.length === 0) assert.deepEqual(buttons, told[n].acts.map((a) => human(a.name)), `${s.name} ${id}`);
          else assert.match(h, /g-empty|has no empty state/, `${s.name} ${id}`);
        });
      }
    });
  });
}

for (const file of fs.readdirSync(fixtures).filter((f) => f.endsWith('.dsl'))) {
  test(`${file}: the bar has the engine's checks, and the page plays the engine's stops (spec 085 FR-002, FR-010)`, () => {
    const got = runFrontline(read(file));
    assert.deepEqual([checksOf(got).length, checksOf(got).filter(Boolean).length], [got.counts.checks, got.counts.checks_passed]);
    const flows = flowsOf(got);
    const engine = stopsOf(got.result);
    assert.deepEqual(flows.map((f) => [f.name, f.steps, f.people, f.stops.map((s) => [s.screen, s.who, s.sees, s.press?.name ?? null, s.gaps])]), engine.map((f) => [f.name, f.steps, f.people.length, f.stops.map((s) => [s.screen, s.who, s.sees, s.press, s.gaps.map((g) => g.text)])]));
    for (const f of flows) {
      assert.equal(f.stops.at(-1).at, f.steps.length - 1, 'the last stop ends on the last step');
      for (const s of f.stops.filter((x) => x.press)) assert.equal(got.drawn.find((d) => idOf(got.drawn, d) === s.id).parts.some((p) => isPart(s.press, p)), true, 'the pressed part is on the open screen');
    }
  });
}

test('the bar is in the order of the lines (spec 085 FR-010)', () => {
  // Line 21 is a refusal with no message, line 24 a command no screen offers.
  assert.deepEqual(checksOf(runFrontline(read('billing.dsl'))), [true, false, false, false, false]);
});

test('the line at a stop, the screen that stays open, and the end of a flow (spec 085)', () => {
  const flows = new Map(flowsOf(runFrontline(read('flows.dsl'))).map((f) => [f.name, f]));
  const cue = (flow, stop, level) => cueOf(flows.get(flow).stops[stop], level);
  assert.deepEqual(cue('Handle', 0, 'design'), { says: 'You are the Agent on InboxPage.', press: 'Open ticket' });
  assert.deepEqual(cue('Handle', 0, 'wire'), { says: 'You are the Agent on InboxPage.', press: 'openTicket' });
  assert.deepEqual(cue('Keys', 1, 'wire'), { says: 'The model does not say who is on AuditPage. The screen shows Audit.', press: null });
  assert.deepEqual(cue('Passed', 1, 'wire'), { says: 'This stop has no screen.', press: null });
  assert.equal(cueOf({ ...flows.get('Handle').stops[0], who: ['Agent', 'Lead'] }, 'wire').says, 'You are the Agent or the Lead on InboxPage.');
  assert.equal(cueOf({ ...flows.get('Handle').stops[0], screen: '' }, 'wire').says, 'You are the Agent on a screen with no name.');
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((n) => screenAt(flows.get('Passed'), n)), ['InboxPage', 'InboxPage', 'ReplyPage', 'ReplyPage', 'MailPage', 'MailPage']);
  assert.equal(screenAt(flows.get('Unattended'), 5), null);
  assert.equal(doneWith(flows.get('Handle')), 'Handle is complete: 4 steps, 2 screens, 1 person.');
  assert.equal(doneWith(flows.get('Unattended')), 'Unattended is complete: 5 steps.');
});

test("spec 086 FR-015: a run takes the page's own parser and only reads the model that all sides share", () => {
  const text = read('tool-library.dsl');
  const model = cliEventline.parse(text);
  const before = structuredClone(model);
  const run = runFrontline(text, undefined, () => model);
  assert.equal(run.ok, true);
  assert.equal(run.model, model);
  assert.deepStrictEqual(structuredClone(model), before);
});
