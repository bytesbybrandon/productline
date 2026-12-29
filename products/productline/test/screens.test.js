import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addScreens, checkProject, createHistory, createProjectStore, hideScreens, setTokens, projectFile, readLink, screensOn, shareLink, turnOn, writeBurst } from '../src/index.js';
import { billing, fakeDeps, fakeStorage } from './helpers.js';

const withTokens = (r, tokens) => ({ ...r, project: { ...r.project, screens: { ...r.project.screens, tokens } } });
function setup() {
  const deps = fakeDeps();
  const store = createProjectStore(fakeStorage(), deps);
  const r = store.create({ text: billing }).record;
  return { deps, store, r, on: store.write(r, addScreens(r)).record };
}

test('spec 086 FR-001: adding saves only that Screens is on; hiding keeps its tokens file', () => {
  const { store, r, on } = setup();
  assert.equal(screensOn(r), false);
  assert.deepStrictEqual(on.project, { v: 1, screens: { on: true } });
  assert.equal(on.rev, r.rev);
  const set = store.write(on, withTokens(on, '{}')).record;
  const hidden = store.write(set, hideScreens(set)).record;
  assert.deepStrictEqual(hidden.project.screens, { on: false, tokens: '{}' });
  assert.deepStrictEqual(store.write(hidden, addScreens(hidden)).record.project.screens, { on: true, tokens: '{}' });
  assert.equal(hideScreens(r), r);
});

test('spec 086 FR-003: the store checks the shape and the size, and does not read the file', () => {
  const ok = (screens) => checkProject({ v: 1, screens }).ok;
  assert.ok(ok({ on: true }));
  assert.ok(ok({ on: false, tokens: 'not json' }));
  assert.ok(ok({ on: true, tokens: 'x'.repeat(400_000) }));
  for (const bad of [null, [], {}, { on: 1 }, { on: true, tokens: null }, { on: true, tokens: 'x'.repeat(400_001) }]) assert.equal(ok(bad), false);
});

test('spec 086 FR-001: two tabs keep each other\'s Screens, Architecture and model text', () => {
  const { store, on } = setup();
  store.write(on, withTokens(on, 'theirs'));
  const typed = store.write(on, { ...on, text: `${billing}\n// typed` }).record;
  assert.deepStrictEqual(typed.project.screens, { on: true, tokens: 'theirs' });
  const both = store.write(on, turnOn(on)).record;
  assert.equal(both.project.architecture.on, true);
  assert.deepStrictEqual(both.project.screens, { on: true, tokens: 'theirs' });
  assert.deepStrictEqual(store.write(on, hideScreens(on)).record.project.screens, { on: false, tokens: 'theirs' });
});

test('spec 086 FR-002: add and hide are one step each in the one undo list, beside typing', () => {
  const { store, deps, r } = setup();
  const start = store.create({ text: billing }).record;
  const history = createHistory({ schedule: () => () => {}, onEnd: writeBurst(store, deps) });
  const step = (from, to) => { history.change(from, to); return store.write(from, to).record; };
  const added = step(start, addScreens(start));
  const hidden = step(added, hideScreens(added));
  history.edit(hidden, { ...hidden, text: `${billing}\n// typed` });
  assert.equal(store.apply(...history.undo()).record.text, billing);
  assert.equal(store.apply(...history.undo()).record.project.screens.on, true);
  assert.equal(store.apply(...history.undo()).record.project.screens, undefined);
  assert.equal(store.apply(...history.redo()).record.project.screens.on, true);
  assert.equal(r.project, undefined);
});

test('issue 472: typing the tokens file is one step beside typing the model, and typing it back to what it was is none', () => {
  const { store, deps, on } = setup();
  const history = createHistory({ schedule: deps.schedule, onEnd: writeBurst(store, deps) });
  history.edit(on, setTokens(on, '{'));
  history.edit(setTokens(on, '{'), setTokens(on, '{}'));
  deps.fire();
  assert.equal(history.size(), 1);
  const saved = store.get(on.id);
  assert.equal(saved.project.screens.tokens, '{}');
  history.edit(saved, setTokens(saved, '{ }'));
  history.edit(setTokens(saved, '{ }'), saved);
  assert.equal(history.flush(), null);
  assert.equal(history.size(), 1);
  assert.deepStrictEqual(store.apply(...history.undo()).record.project.screens, { on: true });
});

test('spec 086 User Story 3: setting a tokens file and removing it change nothing else', () => {
  const on = addScreens({ id: 'a', name: 'Shop', text: 'system S {}\n', project: { v: 1, architecture: { on: true } } });
  const set = setTokens(on, '{}');
  assert.deepStrictEqual(set, { ...on, project: { ...on.project, screens: { on: true, tokens: '{}' } } });
  assert.deepStrictEqual(setTokens(set, null), on);
});

test('spec 086 FR-001: undoing "Add Screens" keeps a tokens file that another tab set since, hidden', () => {
  const { store, r, on } = setup();
  store.write(on, withTokens(on, 'theirs'));
  assert.deepStrictEqual(store.apply(on, r).record.project.screens, { on: false, tokens: 'theirs' });
  // A tab that never knew Screens changes nothing in it.
  assert.deepStrictEqual(store.write(r, { ...r, name: 'New' }).record.project.screens, { on: false, tokens: 'theirs' });
});

test('spec 086 FR-005: a duplicate and a project file hold Screens and its tokens file', () => {
  const { store, on } = setup();
  const set = store.write(on, withTokens(on, '{"a":1}')).record;
  assert.deepStrictEqual(store.duplicate(set.id).record.project, set.project);
  assert.deepStrictEqual(JSON.parse(projectFile(set).text).project, set.project);
});

const parseOf = { parse: fakeDeps().parse };
const project = (fields) => ({ name: 'Billing', text: billing, project: { v: 1, ...fields } });

test('spec 086 FR-019: while Screens is on the link is #share= and says so; hidden, it says nothing', () => {
  const text = 'system Billing {}\n';
  const plain = { name: 'Billing', text };
  assert.match(shareLink(plain, parseOf).hash, /^#play=/);
  const { hash } = shareLink({ ...plain, project: { v: 1, screens: { on: true } } }, { ...parseOf, view: '&side=screens' });
  assert.match(hash, /^#share=.*&side=screens$/);
  assert.deepStrictEqual(readLink(hash, parseOf).record.project, { v: 1, screens: { on: true } });
  assert.match(shareLink({ ...plain, project: { v: 1, screens: { on: false, tokens: 'secret' } } }, parseOf).hash, /^#play=/);
});

test('spec 086 FR-005: a link carries the tokens file, beside Architecture, and refuses a damaged one', () => {
  const both = project({ architecture: { on: true, rev: 4, text: 'arch 1\n' }, screens: { on: true, tokens: '{"a":1}' } });
  assert.deepStrictEqual(readLink(shareLink(both, parseOf).hash, parseOf).record.project, {
    v: 1, architecture: { on: true, rev: 1, text: 'arch 1\n', positions: {} }, screens: { on: true, tokens: '{"a":1}' },
  });
  const link = (screens) => `#share=${Buffer.from(JSON.stringify({ v: 1, name: 'x', text: 'y', screens })).toString('base64url')}`;
  for (const bad of [null, 'on', { tokens: 1 }, { tokens: 'x'.repeat(400_001) }]) assert.equal(readLink(link(bad), parseOf).kind, 'invalid');
});

test('spec 086 FR-019: a link that carries Screens opens a saved project only when its Screens is the same', () => {
  const { store, on } = setup();
  const link = (screens) => ({ name: on.name, text: on.text, project: { v: 1, screens } });
  assert.equal(store.findSame(link({ on: true })).id, on.id);
  assert.equal(store.findSame(link({ on: true, tokens: '{}' })), null);
  assert.equal(store.findSame({ name: on.name, text: on.text }).id, on.id);
  store.write(on, hideScreens(on));
  assert.equal(store.findSame(link({ on: true })), null);
});

test('spec 086 edge case: two tabs that both changed the tokens file get the notice for two versions, and neither file is lost', () => {
  const { store, on } = setup();
  store.write(on, withTokens(on, 'theirs'));
  const mine = withTokens(on, 'mine');
  const r = store.write(on, mine);
  assert.deepStrictEqual([r.ok, r.reason, r.parts, r.current.project.screens.tokens], [false, 'conflict', ['screens'], 'theirs']);
  assert.equal(store.write(on, withTokens(on, 'theirs')).ok, true); // the same file twice is no conflict
  store.keepMine(mine);
  assert.deepStrictEqual(store.records().map((m) => m.project.screens.tokens).sort(), ['mine', 'theirs']);
});
