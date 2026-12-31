'use strict';

// Open rule catalogue with tiers and namespaces, and composable profiles (#160, specs/049-open-catalogue).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { defineExtension } = require('@productline/kernel');
const example = require('@productline/kernel/example');
const { parse, check, render, RULES } = require('../lib');
const { PROFILES } = require('../lib/rules');
const { listOf, resolve, todo } = require('../lib/rules/profiles');
const { buildBoard } = require('../lib/diagram/board');

const root = path.join(__dirname, '..');
const EXAMPLES = fs.readdirSync(path.join(root, 'examples')).filter((f) => f.endsWith('.dsl')).map((f) => fs.readFileSync(path.join(root, 'examples', f), 'utf8'));
const without = (o, ...keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

const SHOP = `actor user
user -> place(id) @example.owner(team-a)
  --[default]--> [order-placed { id }, order-noted { id }, order-logged { id }]
user -> cancel(id)
  --[default]--> [order-cancelled { id }]
`;
const at = (findings, rule) => findings.filter((f) => f.rule === rule).map((f) => f.severity);

// ---- catalogue ----

test('every catalogue entry is eventline core', () => {
  for (const r of RULES) {
    assert.equal(r.namespace, 'eventline', r.id);
    assert.equal(r.tier, 'core', r.id);
  }
});

test('RULES equals 1.22 apart from namespace, tier, the set and level of the rules that spec 098 moved, and policy-guard, which it removed, plus exactly always-repeated (#185), flow-step and flow-gap (#34) and scenario-unknown-field (#394) and translation-many-systems (#479) and unwritten-command (#507) and read-unknown-field (#370) and repeated-attribute (#581) and unread-event (#582) and read-unknown-event (#596) and external-kind-conflict (#597) and unsourced-boundary-key (#598) and boundary-left-out (#540) and read-unused-parameter (#669), with why and fix texts reworded (#185, #51, #198), key order included', () => {
  const main = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'rules-1.22.json'), 'utf8'));
  // #185: always-repeated is new, and these four keep everything but their why and fix text.
  const reworded = new Set(['missing-default', 'no-events', 'unknown-return', 'unknown-await', 'boundary-arity', 'id-conflict', 'split-guard', 'unknown-actor', 'unpublished-event', 'event-naming', 'unsourced-event-field', 'unsourced-view-field', 'dependency-cycle', 'automation-reads-event', 'scenario-steps', 'scenario-unknown-event', 'scenario-then-mismatch', 'unsourced-return-field', 'lagging-guard', 'command-signature-mismatch', 'event-contract-mismatch', 'worker-unused', 'schedule-invalid', 'unchecked-namespace', 'unknown-append-item']); // #51 rewords boundary-arity and id-conflict, #198 split-guard's fix, #479 the eleven before the last seven, #334 those seven
  // #479: the new set or level of each rule that changed one; undefined takes the key away. The list's order follows the sets, so ids are compared sorted.
  const opinion = { profile: 'opinionated' };
  const moved = {
    'no-events': { profile: 'eventmodeling', severity: 'info' }, 'view-sources': { profile: 'eventmodeling', severity: 'info' }, 'assumed-events': { profile: 'eventmodeling' },
    'unsourced-event-field': { severity: 'info' }, 'unsourced-view-field': { severity: 'info' }, 'slice-multiple-commands': { severity: 'info' },
    'event-contract-mismatch': { profile: 'core', slicerm: undefined }, 'dependency-cycle': { profile: 'core', severity: 'info' },
    'rejection-as-event': opinion, 'command-inputs': opinion, 'command-boundary': opinion, boundaries: opinion, freshness: opinion, 'command-trigger': opinion, 'hotspot-open': opinion, 'slice-no-scenario': opinion,
    'id-coverage': opinion, 'translation-no-dedupe': opinion, 'many-events': opinion, 'event-declared-unused': opinion, 'worker-undeclared': opinion, 'view-many-sources': opinion,
  };
  // The to-do list in this rule's example got an end after 2.0.0.
  const keep = (r) => without(r, ...(reworded.has(r.id) ? ['why', 'fix'] : []), ...(r.id === 'automation-reads-event' ? ['example'] : []));
  const byId = (a, b) => (a.id < b.id ? -1 : 1);
  assert.equal(JSON.stringify(RULES.filter((r) => !['always-repeated', 'flow-step', 'flow-gap', 'ambiguous-name', 'unknown-context', 'cross-context-read', 'scenario-unknown-field', 'translation-many-systems', 'unwritten-command', 'read-unknown-field', 'repeated-attribute', 'unread-event', 'read-unknown-event', 'external-kind-conflict', 'unsourced-boundary-key', 'boundary-left-out', 'read-unused-parameter'].includes(r.id)).map((r) => keep(without(r, 'namespace', 'tier'))).sort(byId)), JSON.stringify(main.filter((r) => r.id !== 'policy-guard').map((r) => keep({ ...r, ...moved[r.id] })).sort(byId)));
  assert.deepEqual(without(RULES.find((r) => r.id === 'always-repeated'), 'why', 'fix', 'title'), { id: 'always-repeated', namespace: 'eventline', tier: 'core', profile: 'core', severity: 'warn', category: 'structure' });
  assert.deepEqual(without(RULES.find((r) => r.id === 'flow-step'), 'why', 'fix', 'title', 'example'), { id: 'flow-step', namespace: 'eventline', tier: 'core', profile: 'core', severity: 'error', category: 'references' });
  assert.deepEqual(without(RULES.find((r) => r.id === 'flow-gap'), 'why', 'fix', 'title', 'example'), { id: 'flow-gap', namespace: 'eventline', tier: 'core', profile: 'core', severity: 'warn', category: 'triggers' });
  assert.deepEqual(without(RULES.find((r) => r.id === 'scenario-unknown-field'), 'why', 'fix', 'title', 'example'), { id: 'scenario-unknown-field', namespace: 'eventline', tier: 'core', profile: 'core', severity: 'warn', category: 'scenarios' });
  assert.deepEqual(without(RULES.find((r) => r.id === 'read-unknown-field'), 'why', 'fix', 'title', 'example'), { id: 'read-unknown-field', namespace: 'eventline', tier: 'core', profile: 'core', severity: 'warn', category: 'fields' });
  assert.deepEqual(without(RULES.find((r) => r.id === 'repeated-attribute'), 'why', 'fix', 'title', 'example'), { id: 'repeated-attribute', namespace: 'eventline', tier: 'core', profile: 'core', severity: 'warn', category: 'attributes' });
  assert.deepEqual(without(RULES.find((r) => r.id === 'unread-event'), 'why', 'fix', 'title', 'example'), { id: 'unread-event', namespace: 'eventline', tier: 'core', profile: 'core', severity: 'warn', category: 'references' });
  for (const [id, profile, severity, category] of [['read-unknown-event', 'core', 'warn', 'references'], ['external-kind-conflict', 'core', 'warn', 'references'], ['unsourced-boundary-key', 'eventmodeling', 'info', 'fields'], ['boundary-left-out', 'core', 'info', 'boundary'], ['read-unused-parameter', 'core', 'info', 'fields']]) assert.deepEqual(without(RULES.find((r) => r.id === id), 'why', 'fix', 'title', 'example'), { id, namespace: 'eventline', tier: 'core', profile, severity, category });
  assert.deepEqual(RULES.filter((r) => r.slicerm).map((r) => [r.id, r.slicerm]), [['slice-multiple-views', 'warn'], ['automation-reads-event', 'warn']]);
});

// ---- resolving ----

test('profile and profiles become one list', () => {
  assert.deepEqual(listOf({}), ['core']);
  assert.deepEqual(listOf({ profiles: [] }), ['core']);
  assert.deepEqual(listOf({ profile: 'slicerm' }), ['slicerm']);
  assert.deepEqual(listOf({ profiles: ['eventmodeling', 'example:strict'] }), ['eventmodeling', 'example:strict']);
  assert.throws(() => listOf({ profile: 'core', profiles: ['core'] }), { message: 'Pass profile or profiles, not both' });
  assert.throws(() => check(parse(SHOP), { profile: 'core', profiles: ['core'] }), { message: 'Pass profile or profiles, not both' });
});

test('eventline profiles resolve without a registry, bare names meaning eventline, and the result is cached', () => {
  const r = resolve(['slicerm']);
  assert.deepEqual(r.names, ['eventline:eventmodeling', 'eventline:opinionated', 'eventline:slicerm']);
  assert.equal(r, resolve(['slicerm']), 'one result per list');
  assert.equal(r.severity('eventline', 'slice-multiple-views'), 'warn');
  assert.ok(todo(resolve(['eventmodeling'])) && todo(resolve(['opinionated'])) && todo(resolve(['eventline:slicerm'])) && !todo(resolve(['core'])));
  assert.throws(() => resolve(['nope']), { message: 'Unknown profile "nope". Loaded profiles: eventline:core, eventline:eventmodeling, eventline:opinionated, eventline:slicerm' });
});

// ---- User Story 2: as on 1.22 ----

test('for every example, profile and the one-element profiles list give identical findings, each with namespace eventline and tier core', () => {
  for (const text of EXAMPLES) {
    const model = parse(text);
    for (const p of PROFILES) {
      const one = check(model, { profile: p });
      assert.deepEqual(check(model, { profiles: [`eventline:${p}`] }), one, p);
      for (const f of one) assert.ok(f.namespace === 'eventline' && f.tier === 'core' && !('source' in f), `${p} ${f.rule}`);
    }
  }
});

// ---- User Story 1: mixing with an extension ----

test('a later profile wins: example:strict raises many-events after opinionated, and a profile with demote lowers it again', () => {
  const model = parse(SHOP);
  const quiet = defineExtension({ namespace: 'quiet', version: '1.0.0', requires: { eventline: require('../package.json').version }, profiles: { hints: { includes: ['eventline:opinionated'], demote: 'info' } } });
  const mixed = check(model, { profiles: ['eventline:opinionated', 'example:strict'], extensions: [example] });
  assert.deepEqual(at(mixed, 'many-events'), ['warn']);
  assert.deepEqual(at(mixed, 'unowned-command'), ['warn']);
  const demoted = check(model, { profiles: ['example:strict', 'quiet:hints'], extensions: [example, quiet] });
  assert.deepEqual(at(demoted, 'many-events'), ['info']);
  assert.deepEqual(at(check(model, { profile: 'eventmodeling', extensions: [example] }), 'unowned-command'), ['info'], 'a rule with no profile always runs');
});

test('an extension rule finding has eventline\'s shape, its own namespace and tier, and no docs', () => {
  const [f] = check(parse(SHOP), { extensions: [example] }).filter((x) => x.rule === 'unowned-command');
  assert.deepEqual(f, {
    severity: 'info', rule: 'unowned-command', category: 'ownership', profile: 'core', message: 'Command cancel has no owner',
    line: 4, endLine: 5, subject: { kind: 'command', name: 'cancel', line: 4, endLine: 5 }, slice: null, namespace: 'example', tier: 'extension',
  });
});

test('a rule with a profile runs only under it', () => {
  const ext = defineExtension({ ...example, rules: [{ ...example.rules[0], profile: 'strict' }] });
  assert.deepEqual(at(check(parse(SHOP), { extensions: [ext] }), 'unowned-command'), []);
  assert.deepEqual(at(check(parse(SHOP), { profiles: ['example:strict'], extensions: [ext] }), 'unowned-command'), ['warn']);
  const [f] = check(parse(SHOP), { profiles: ['example:strict'], extensions: [ext] }).filter((x) => x.rule === 'unowned-command');
  assert.equal(f.profile, 'strict');
});

test('a failing extension rule is one rule-failed finding and the others still run', () => {
  const broken = defineExtension({ ...example, rules: [{ ...example.rules[0], check: () => { throw new Error('no owners today'); } }, { ...example.rules[0], id: 'second', check: () => [{ message: 'from second', line: 2 }] }] });
  const out = check(parse(SHOP), { extensions: [broken] });
  assert.deepEqual(out.filter((f) => f.rule === 'rule-failed'), [{ severity: 'error', rule: 'rule-failed', namespace: 'kernel', tier: 'invariant', message: 'Rule example.unowned-command failed: no owners today', line: null, endLine: null, subject: null, category: null, cause: 'thrown' }]);
  assert.deepEqual(out.filter((f) => f.rule === 'second').map((f) => f.message), ['from second']);
});

test('an unknown profile names every loaded profile', () => {
  assert.throws(() => check(parse(SHOP), { profiles: ['arch:desgin'], extensions: [example] }), { message: 'Unknown profile "arch:desgin". Loaded profiles: eventline:core, eventline:eventmodeling, eventline:opinionated, eventline:slicerm, example:strict' });
});

// ---- User Story 3: @accept by namespace ----

const ACCEPT = (rule, reason = 'decided') => `actor user
user -> place(id) @accept(rule="${rule}", reason="${reason}")
  --[default]--> [order-placed { id }, order-noted { id }, order-logged { id }]
`;
const messages = (out, rule) => out.filter((f) => f.rule === rule).map((f) => f.message);

test('@accept takes many-events and eventline.many-events alike', () => {
  for (const r of ['many-events', 'eventline.many-events']) {
    const out = check(parse(ACCEPT(r)), { profile: 'opinionated' });
    assert.deepEqual(out.filter((f) => f.rule === 'many-events').map((f) => f.accepted), [{ reason: 'decided' }], r);
    assert.deepEqual(messages(out, 'accept-invalid'), [], r);
  }
});

test('@accept of a loaded extension rule marks its finding, and an unused one is accept-unused naming ns.rule', () => {
  const out = check(parse(ACCEPT('example.unowned-command')), { extensions: [example] });
  assert.deepEqual(out.filter((f) => f.rule === 'unowned-command').map((f) => f.accepted), [{ reason: 'decided' }]);
  const owned = ACCEPT('example.unowned-command').replace('place(id)', 'place(id) @example.owner(team-a)');
  assert.deepEqual(messages(check(parse(owned), { extensions: [example] }), 'accept-unused'), ['The @accept of example.unowned-command on "place" accepts nothing: that rule reports nothing there']);
});

test('@accept of a namespace that is not loaded is counted, not invalid', () => {
  const out = check(parse(ACCEPT('example.unowned-command')));
  assert.deepEqual(messages(out, 'accept-invalid'), []);
  assert.deepEqual(messages(out, 'unchecked-namespace'), ['not checked: example (1 accept); load the example extension to check them']);
  const mixed = `actor user
user -> place(id) @arch.op(1) @accept(rule="arch.a", reason="x") @accept(rule="arch.b", reason="y")
  --[default]--> [order-placed { id }]
extension arch {
}
`;
  assert.deepEqual(messages(check(parse(mixed)), 'unchecked-namespace'), ['not checked: arch (1 annotation, 1 block, 2 accepts); run archline-axi check to check them']);
});

test('@accept that cannot be: unknown rule of a loaded namespace, kernel, an invariant, bad text, no reason', () => {
  const cases = [
    ['example.no-such-rule', [example], 'An @accept on "place" needs rule="..." naming a rule in the catalogue, and "example.no-such-rule" is not one'],
    ['no-such-rule', [], 'An @accept on "place" needs rule="..." naming a rule in the catalogue, and "no-such-rule" is not one'],
    ['kernel.annotation-unknown', [], 'An @accept on "place" names kernel.annotation-unknown, which cannot be accepted'],
    ['Arch.X', [], 'An @accept on "place" needs rule="..." naming a rule in the catalogue, and "Arch.X" is not one'],
  ];
  for (const [rule, extensions, message] of cases) assert.deepEqual(messages(check(parse(ACCEPT(rule)), { extensions }), 'accept-invalid'), [message], rule);
  assert.deepEqual(messages(check(parse(ACCEPT('example.unowned-command', ' ')), { extensions: [example] }), 'accept-invalid'), ['The @accept of example.unowned-command on "place" needs a reason="..."']);
});

test('@accept naming an invariant rule of a loaded namespace cannot accept it', () => {
  // Only a host may define invariant rules, and eventline's catalogue has none, so the rule lookup is stubbed.
  const { acceptIssues } = require('../lib/rules/profile');
  const out = acceptIssues(parse(ACCEPT('arch.fixed')), (ns, id) => (ns === 'arch' && id === 'fixed' ? { id, tier: 'invariant' } : undefined), new Set(['eventline', 'arch']));
  assert.deepEqual(out.map((f) => f.message), ['An @accept on "place" names arch.fixed, which cannot be accepted']);
});

// ---- User Story 5: the board ----

const AUTOMATION = 'user -> start(id)\n  --[default]--> [x-happened { id }]\nx-happened { id } -> w -> go(id)\n';
const implied = (opts) => buildBoard(parse(AUTOMATION), opts).nodes.some((n) => String(n.id).startsWith('implied:'));

test('the board draws the implied read model exactly when the resolved list includes eventline:eventmodeling', () => {
  assert.equal(implied({}), false);
  assert.equal(implied({ profiles: ['eventline:core'] }), false);
  for (const p of ['eventmodeling', 'opinionated', 'slicerm']) {
    assert.equal(implied({ profile: p }), true, p);
    assert.equal(implied({ profiles: [`eventline:${p}`] }), true, p);
  }
  assert.equal(implied({ profiles: ['example:strict'], extensions: [example] }), true, 'through the extension profile\'s includes');
});

test('profile and the one-element list share one board, and render takes profiles and extensions', () => {
  const model = parse(AUTOMATION);
  assert.equal(buildBoard(model, { profile: 'slicerm' }), buildBoard(model, { profiles: ['eventline:slicerm'] }));
  assert.equal(render(model, 'eventmodel', 'mermaid', 'light', { profiles: ['example:strict'], extensions: [example] }), render(model, 'eventmodel', 'mermaid', 'light', { profile: 'eventmodeling' }));
  assert.throws(() => render(model, 'eventmodel', 'svg', 'light', { profile: 'nope' }), { message: 'Unknown profile "nope". Loaded profiles: eventline:core, eventline:eventmodeling, eventline:opinionated, eventline:slicerm' });
});
