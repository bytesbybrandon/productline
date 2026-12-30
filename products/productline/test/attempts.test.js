// Practice attempts in the store (spec 099, practice PR-002 to PR-005 and PR-011), beside eventline's own store and rules on one storage.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createProjectStore, exportFiles, turnOn } from '../src/index.js';
import evStore from '../../eventline/site/app/store.js';
import P from '../../eventline/site/app/practice.js';
import { fakeStorage, fakeDeps, billing } from './helpers.js';

const prompts = JSON.parse(fs.readFileSync(new URL('../../eventline/site/app/prompts.json', import.meta.url), 'utf8'));
const REFUSED = { ok: false, reason: 'practice' };
const T = Date.parse('2026-12-28T10:00:00Z');
function setup() {
  const storage = fakeStorage();
  const deps = fakeDeps();
  const app = createProjectStore(storage, deps, { attempts: true });
  const other = createProjectStore(storage, deps);
  const today = evStore.createStore(storage, { now: deps.now, uuid: deps.uuid });
  const start = () => app.create({ name: 'Billing practice', text: '', practice: P.startAttempt('billing', T) }).record;
  return { app, other, today, start };
}

test('an attempt goes on in either app: running, paused and finished, with nothing lost', () => {
  const { app, today, start } = setup();
  const { id } = start();
  app.practise(id, (p) => P.tick(p, T + 5000));
  assert.deepStrictEqual(today.activeAttempt(), app.get(id));
  today.update(id, { practice: P.pause(today.get(id).practice, T + 9000) });
  const opened = app.open(id);
  assert.equal(opened.ok && !opened.readOnly, true);
  assert.equal(opened.record.practice.elapsedSeconds, 9);
  const typed = app.write(opened.record, { ...opened.record, text: billing }).record;
  assert.deepStrictEqual(typed.practice, opened.record.practice);
  app.practise(id, (p) => P.finish(p, T + 20000));
  assert.equal(app.open(id).readOnly, true);
  assert.deepStrictEqual(today.get(id), app.get(id));
  assert.equal(today.get(id).text, billing);
});

test('of a finished attempt only the name, the ticks and the notes change, and it can be deleted', () => {
  const { app, start } = setup();
  const { id } = start();
  app.practise(id, (p) => P.finish(p, T));
  const r = app.get(id);
  assert.deepStrictEqual(app.write(r, { ...r, text: billing }), REFUSED);
  assert.deepStrictEqual(app.practise(id, () => null), REFUSED);
  assert.deepStrictEqual(app.practise(id, (p) => ({ ...p, status: 'running' })), REFUSED);
  assert.deepStrictEqual(app.practise(id, (p) => ({ ...p, elapsedSeconds: 1 })), REFUSED);
  assert.deepStrictEqual(app.get(id), r);
  assert.equal(app.write(r, { ...r, name: 'Mine' }).record.name, 'Mine');
  assert.deepStrictEqual(app.practise(id, (p) => ({ ...p, covered: ['open'], notes: 'n' })).record.practice, { ...r.practice, covered: ['open'], notes: 'n' });
  assert.equal(app.remove(id).ok, true);
});

test('two tabs: a tab\'s text and another tab\'s clock are both kept, and what one ended the other cannot change', () => {
  const { app, start } = setup();
  const held = start();
  app.practise(held.id, (p) => P.pause(p, T + 4000));
  const typed = app.write(held, { ...held, text: billing }).record;
  assert.equal(typed.practice.status, 'paused');
  assert.equal(typed.practice.elapsedSeconds, 4);
  app.practise(held.id, () => null);
  assert.equal('practice' in app.get(held.id), false);
  assert.deepStrictEqual(app.practise(held.id, (p) => P.finish(p, T)), REFUSED);
  app.remove(held.id);
  assert.deepStrictEqual(app.practise(held.id, (p) => p), { ok: false, reason: 'deleted' });
});

test('at most one attempt is unfinished, also when a deleted one is brought back', () => {
  const { app, start } = setup();
  const first = start();
  assert.deepStrictEqual(app.create({ text: '', practice: P.startAttempt('billing', T) }), REFUSED);
  const gone = app.remove(first.id);
  const second = start();
  assert.deepStrictEqual(gone.restore(), REFUSED);
  app.practise(second.id, (p) => P.finish(p, T));
  assert.deepStrictEqual(gone.restore().record, first);
});

test('an app that does not ask for attempts cannot open or overwrite one', () => {
  const { app, other, start } = setup();
  const { id } = start();
  const r = app.get(id);
  assert.deepStrictEqual(other.open(id), REFUSED);
  for (const next of [{ ...r, text: billing }, { ...r, name: 'x' }, turnOn(r)]) assert.deepStrictEqual(other.write(r, next), REFUSED);
  assert.deepStrictEqual(other.apply(r, { ...r, text: billing }), REFUSED);
  assert.deepStrictEqual(other.practise(id, () => null), REFUSED);
  assert.deepStrictEqual(other.create({ text: '', practice: r.practice }), REFUSED);
  assert.deepStrictEqual(app.write(r, turnOn(r)), REFUSED);
  assert.deepStrictEqual(app.get(id), r);
});

test('export all says in words what a finished attempt\'s model does not', () => {
  const practice = { ...P.startAttempt('billing', new Date(2026, 11, 28, 12).getTime()), status: 'finished', elapsedSeconds: 2310, covered: [prompts.find((p) => p.id === 'billing').requirements[0].id], notes: 'Read model first.' };
  const text = (p) => exportFiles([{ name: 'My try', text: billing, practice: p }], 'models', prompts).files.find((f) => f.name === 'text/My try.txt')?.text;
  assert.equal(text(practice), `Practice: Billing\nDate: Mon Dec 28 2026\nTime used: 38 of 45 minutes\n\nRequirements covered: 1 of 8\n- ${prompts.find((p) => p.id === 'billing').requirements[0].text}\n\nNotes:\nRead model first.\n`);
  assert.match(text({ ...practice, promptId: 'gone' }), /^Practice: My try\n[^]*Time used: 38 minutes\n\nThe prompt for this attempt is no longer available\./);
  for (const p of [{ ...practice, status: 'paused' }, { status: 'finished' }]) assert.equal(text(p), undefined);
});
