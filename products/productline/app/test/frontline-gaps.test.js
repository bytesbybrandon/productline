// Spec 076 FR-005 to FR-011: the landing page's model and decisions, on the real engine through the page's own adapter.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runFrontline } from '../src/lib/frontline.ts';
import { gapsByScreen } from '../src/lib/frontline-fix.ts';
import { EXAMPLE_ANSWERS, answerWith, answered, fixText, inWords, leftWords, linesIn, openGaps, partOf, stateFor, wordsFor } from '../src/lib/frontline-gaps.ts';

const text = fs.readFileSync(new URL('../src/examples/frontline/tool-library.dsl', import.meta.url), 'utf8');
const lines = text.split('\n');
const base = runFrontline(text);
const LIMIT = 'unmessaged-refusal:LOAN_LIMIT';
const lineOf = (words) => lines.findIndex((l) => l.includes(words)) + 1;
const messageOf = (r, code) => r.drawn.flatMap((s) => s.parts).flatMap((p) => p.refusals ?? []).find((x) => x.code === code).message;

test('the tool library leaves one gap per check and nothing else (FR-005)', () => {
  assert.deepEqual(openGaps(base).map((g) => [g.rule, g.name, g.element, g.line]), [
    ['unoffered-command', 'reportDamage', 'reportDamage', lineOf('-> reportDamage(')],
    ['unshown-read-model', 'MemberStanding', 'MemberStanding', lineOf('readmodel MemberStanding(')],
    ['unmessaged-refusal', 'LOAN_LIMIT', 'reserveTool', lineOf('reject LOAN_LIMIT')],
    ['list-without-empty', 'RepairQueue', 'RepairQueue', lineOf('readmodel RepairQueue(')],
    ['stale-front-fact', 'TOOL_BOOKED', 'extendLoan', lineOf('TOOL_BOOKED=')],
  ]);
  const { coverage, gaps, errors, warnings } = base.counts;
  assert.deepEqual({ coverage, gaps, errors, warnings }, { coverage: 5, gaps: 0, errors: 0, warnings: 0 });
});

test('the five example answers leave no gap anywhere, by the engine (FR-005)', () => {
  assert.deepEqual(Object.keys(EXAMPLE_ANSWERS).sort(), openGaps(base).map((g) => g.key).sort());
  const r = runFrontline(answered(text, base, EXAMPLE_ANSWERS));
  assert.deepEqual(openGaps(r), []);
  const { coverage, gaps, errors, warnings, suggested_screens } = r.counts;
  assert.deepEqual({ coverage, gaps, errors, warnings, suggested_screens }, { coverage: 0, gaps: 0, errors: 0, warnings: 0, suggested_screens: 0 });
  assert.ok([...gapsByScreen(r).values()].every((n) => n === 0));
});

test('each answer closes its own gap and no other (FR-007)', () => {
  for (const [key, value] of Object.entries(EXAMPLE_ANSWERS)) {
    const left = openGaps(runFrontline(answered(text, base, { [key]: value }))).map((g) => g.key);
    assert.deepEqual(left, openGaps(base).map((g) => g.key).filter((k) => k !== key));
  }
});

test('any words come back from the engine as typed (FR-011)', () => {
  const same = ['say "hi"', 'back\\slash', 'ends in \\', 'paren ) x', '( open', '// comment', '/* block', '*/ x', '{ b', '} b', '[ x', ']', '--[a]-->', '@trigger(type=ui)', 'a, B="c"', '# x', "it's", 'é 漢 🙂', '"', '\\"', 'reject X', '$&', '$1 $$', '=> {'];
  for (const words of same) {
    const r = runFrontline(answered(text, base, { [LIMIT]: words }));
    assert.equal(r.ok, true, words);
    assert.equal(messageOf(r, 'LOAN_LIMIT'), words);
    assert.equal(messageOf(r, 'TOOL_TAKEN'), messageOf(base, 'TOOL_TAKEN'));
    assert.equal(r.counts.coverage, 4, words);
  }
  assert.equal(messageOf(runFrontline(answered(text, base, { [LIMIT]: ' a\r\nb\n c ' })), 'LOAN_LIMIT'), 'a b c');
});

test('an answer taken back, or blank, leaves the text as it was (FR-010)', () => {
  const gap = openGaps(base).find((g) => g.key === LIMIT);
  const given = answerWith({}, gap, 'words');
  assert.deepEqual(given, { [LIMIT]: 'words' });
  assert.deepEqual(answerWith(given, gap, '  '), {});
  assert.deepEqual(answerWith(given, gap, null), {});
  assert.equal(answered(text, base, {}), text);
  const stale = openGaps(base).find((g) => g.rule === 'stale-front-fact');
  assert.deepEqual(answerWith({}, stale, ''), { [stale.key]: '' });
});

test('a command with no message gets a line of its own, and an emptied annotation goes', () => {
  const small = (note) => `system A {\n}\nactor P { auth: session }\ncontext C {\n  P -> go(x: text)\n    @trigger(type=ui, name="S")${note}\n    --[bad]--> reject NO\n    --[default]--> [went { x }]\n}\n`;
  const bare = small('');
  const seen = runFrontline(bare);
  const gap = openGaps(seen).find((g) => g.name === 'NO');
  const now = answered(bare, seen, { [gap.key]: 'No.' });
  assert.match(now, /go\(x: text\)\n {4}@front\.message\(NO="No\."\)\n/);
  assert.equal(messageOf(runFrontline(now), 'NO'), 'No.');
  const old = small('\n    @front.message(OLD="x")');
  const was = runFrontline(old);
  const cleared = answered(old, was, { 'stale-front-fact:OLD': '' });
  assert.doesNotMatch(cleared, /@front/);
  assert.deepEqual(openGaps(runFrontline(cleared)).map((g) => g.name), ['NO']);
});

test('a new line is indented as its element is, or by the step of its file (#534)', () => {
  const head = (i) => `system A {\n${i}event-naming: kebab\n}\nactor P { auth: session }\n`;
  const added = (src, key, words) => {
    const seen = runFrontline(src);
    assert.ok(seen.ok, seen.message);
    const now = answered(src, seen, { [key]: words });
    return now.split('\n').find((l) => !src.split('\n').includes(l));
  };
  const go = (at, i) => `${at}P -> go(x: text)\n${at}${i}--[bad]--> reject NO\n${at}${i}--[default]--> [went { x }]\n`;
  for (const i of ['  ', '    ', '\t']) {
    assert.equal(added(head(i) + go('', i), 'unoffered-command:go', '@trigger(type=ui, name="S")'), `${i}@trigger(type=ui, name="S")`);
    assert.equal(added(`${head(i)}context C {\n${go(i, i)}}\n`, 'unoffered-command:go', '@trigger(type=ui, name="S")'), `${i}${i}@trigger(type=ui, name="S")`);
  }
  // A read model on one line has nothing beside it: one step of the file's.
  const one = (i) => `${head(i)}context C {\n${go(i, i)}${i}readmodel Rows(x: text) = [went(x)] => { x: text }\n}\n`;
  for (const i of ['  ', '    ']) assert.equal(added(one(i), 'unshown-read-model:Rows', '@projection'), `${i}${i}@projection`);
});

test('every gap has words, a fix and a finished part to show', () => {
  const done = runFrontline(answered(text, base, EXAMPLE_ANSWERS));
  const shown = openGaps(base).map((g) => {
    const { title, why, how } = wordsFor(g);
    assert.ok(title.includes(g.name) && why && how);
    return [g.rule, fixText(text, g, EXAMPLE_ANSWERS[g.key]), stateFor(g, partOf(done.drawn, g.kind, g.element))];
  });
  assert.deepEqual(shown, [
    ['unoffered-command', '@trigger(type=ui, name="FrontDeskPage", part="Damage form")', 'normal'],
    ['unshown-read-model', '@trigger(type=ui, name="MyLoansPage", part="Standing")', 'normal'],
    ['unmessaged-refusal', 'LOAN_LIMIT="You already have three tools. Bring one back to reserve another."', 'reject:LOAN_LIMIT'],
    ['list-without-empty', '@front.empty("Nothing is waiting for a repair.")', 'empty:RepairQueue'],
    ['stale-front-fact', 'TOOL_BOOKED="Someone has booked this tool."', 'reject:TOOL_WANTED'],
  ]);
  assert.deepEqual([inWords(4), inWords(12), linesIn('a\nb\n'), leftWords(1), leftWords(2)], ['four', '12', 2, '1 gap left', '2 gaps left']);
});
