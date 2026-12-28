import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ARCH, DOC_VERSION, decodeDocument, encodeDocument, importEventlineDsl } from 'archline-axi';
import { createProjectStore, projectFile, cliFiles, readFiles, exportFiles, archlineOffer, bringIn, turnOn, hide, fnv1a } from '../src/index.js';
import { MAX_PROJECT_FILE } from '../src/project/files.js';
import { MAX_TOKENS } from '../src/project/screens.js';
import { burstEntry } from '../src/project/architecture.js';
import { billing, eventlineSession, fakeDeps, fakeStorage, parse, saveInArchline } from './helpers.js';

const OVERDUE = 'el:read-model:billing.overdueinvoices';
const CACHE = `${DEFAULT_ARCH}cache OverdueInvoices redis ttl 5m\n`;
function setup() {
  const storage = fakeStorage();
  const deps = fakeDeps();
  return { storage, deps, store: createProjectStore(storage, deps) };
}
// A document as archline exports it, with a moved box; saveInArchline puts it in the storage as archline's app does.
function archlineDoc(text = billing, arch = CACHE, history = []) {
  const source = text == null ? null : importEventlineDsl(text, { parse, name: 'billing.dsl' }).value.source;
  const doc = decodeDocument(JSON.stringify({ version: DOC_VERSION, arch, source, positions: text == null ? {} : { [OVERDUE]: { x: 640, y: 220 } }, history }), { parse }).value;
  return encodeDocument(doc);
}
const project = (r) => ({ ...turnOn(r), project: { v: 1, architecture: { on: false, rev: 2, text: CACHE, positions: { a: { x: 1, y: 2 } }, timeline: [] } } });

test('US5.4 and FR-033: the project file brings back every part, hidden aspects included, as a new project', () => {
  const { store } = setup();
  const r = store.create({ text: billing }).record;
  const saved = store.write(r, project(r)).record;
  const file = projectFile(saved);
  assert.equal(file.name, 'BillingPlatform.productline.json');
  assert.deepStrictEqual(JSON.parse(file.text), { productline: 1, name: saved.name, text: billing, project: saved.project });
  const read = readFiles([file], { parse });
  assert.deepStrictEqual(read, { opened: [{ file: file.name, record: { name: saved.name, text: billing, project: saved.project } }], refused: [], tokens: [] });
  const opened = store.create(read.opened[0].record).record;
  assert.notEqual(opened.id, saved.id);
  assert.deepStrictEqual(opened.project, saved.project);
});

// localStorage as browsers limit it: 5 MiB of characters for a site, keys included.
const QUOTA = 5 * 1024 * 1024;
const used = (s) => Array.from({ length: s.length }, (_, i) => s.key(i).length + s.getItem(s.key(i)).length).reduce((a, b) => a + b, 0);
function limitedStore() {
  const storage = fakeStorage();
  const { setItem } = storage;
  storage.setItem = function (k, v) {
    if (used(this) - (this.getItem(k)?.length ?? -k.length) + v.length > QUOTA) throw new Error('QuotaExceededError');
    setItem.call(this, k, v);
  };
  return { storage, store: createProjectStore(storage, fakeDeps()) };
}

test('S7: the largest project a browser can save opens again from its project file and from the export', () => {
  const { acceptImport } = eventlineSession();
  for (const line of ['// "a" \\ "b"\n', '// "注文"\n', '注'.repeat(100)]) {
    const tokens = line.repeat(Math.floor(MAX_TOKENS / line.length));
    const made = (n) => ({ name: 'Large', text: line.repeat(n), project: { v: 1, architecture: { on: true, rev: 1, text: CACHE + line.repeat(n), positions: { a: { x: 1, y: 2 } }, timeline: [] }, screens: { on: true, tokens } } });
    const empty = limitedStore();
    empty.store.create(made(0));
    let most = Math.floor((QUOTA - used(empty.storage)) / (2 * (JSON.stringify(line).length - 2)));
    // The store saves a project whose index entry no longer fits, so a few lines more can go in.
    while (limitedStore().store.create(made(most + 1)).ok) most++;
    const { record } = limitedStore().store.create(made(most));
    const exported = exportFiles([record]).files.find((f) => f.name.endsWith('.json'));
    for (const file of [projectFile(record), exported]) {
      const got = acceptImport(file.name, new TextEncoder().encode(file.text), MAX_PROJECT_FILE);
      assert.equal(got.ok, true);
      const { opened, refused } = readFiles([{ name: file.name, text: got.text }], { parse });
      assert.deepEqual(refused, []);
      assert.ok(JSON.stringify(opened[0].record) === JSON.stringify(made(most)));
    }
  }
});

test('FR-034: files for the command line are shop.dsl, and shop.arch while Architecture is on', () => {
  const r = { id: '1', name: 'Shop', text: 'system Shop {}', rev: 1 };
  assert.deepStrictEqual(cliFiles(r), [{ name: 'Shop.dsl', text: 'system Shop {}' }]);
  const on = turnOn(r);
  assert.deepStrictEqual(cliFiles(on), [{ name: 'Shop.dsl', text: 'system Shop {}' }, { name: 'Shop.arch', text: DEFAULT_ARCH }]);
  assert.deepStrictEqual(cliFiles(hide(on)), [{ name: 'Shop.dsl', text: 'system Shop {}' }]);
  assert.equal(cliFiles({ ...r, name: 'My shop / v2' })[0].name, 'My shop - v2.dsl');
  for (const [name, file] of [['Über Straße', 'Über Straße'], ['注文', '注文'], ['..', 'project'], ['con', 'con_']]) assert.equal(projectFile({ ...r, name }).name, `${file}.productline.json`);
});

test('US5.5 and FR-035: shop.dsl and shop.arch together are one project; a .arch alone is refused', () => {
  const read = readFiles([{ name: 'shop.arch', text: CACHE }, { name: 'shop.dsl', text: billing.replace(/\n/g, '\r\n') }], { parse });
  assert.deepStrictEqual(read, { opened: [{ file: 'shop.dsl', record: { name: 'shop', text: billing, project: { v: 1, architecture: { on: true, rev: 1, text: CACHE } } } }], refused: [], tokens: [] });
  const refused = (name, text) => readFiles([{ name, text }], { parse });
  for (const [name, text, reason] of [
    ['shop.arch', CACHE, 'arch-alone'],
    ['a.dsl', 'x'.repeat(1024 * 1024 + 1), 'too-large'],
    ['a.json', ' '.repeat(MAX_PROJECT_FILE + 1), 'too-large'],
    ['a.txt', '', 'unreadable'],
    ['dsl', '', 'unreadable'],
    ['a.json', '{', 'unreadable'],
    ['a.json', JSON.stringify({ productline: 2, name: 'a', text: '' }), 'unreadable'],
    ['a.json', JSON.stringify({ productline: 1, name: 'a', text: '', project: { v: 2 } }), 'newer'],
    ['a.json', JSON.stringify({ productline: 1, name: 'a', text: '', project: { v: 1, architecture: 1 } }), 'damaged'],
  ]) assert.deepStrictEqual(refused(name, text), { opened: [], refused: [{ file: name, reason }], tokens: [] });
});

test('FR-036: archline\'s exported JSON opens as a project through decodeDocument', () => {
  const read = readFiles([{ name: 'billing.json', text: archlineDoc() }], { parse });
  assert.equal(read.refused.length, 0);
  assert.deepStrictEqual(read.opened[0].record.project.architecture.positions, { [OVERDUE]: { x: 640, y: 220 } });
  const refused = readFiles([{ name: 'x.json', text: JSON.stringify({ version: 3 }) }], { parse });
  assert.equal(refused.opened.length, 0);
  assert.equal(refused.refused[0].reason, 'archline-refused');
  assert.ok(refused.refused[0].message);
});

test('spec 084 FR-023: any mix of files gives a result for each, in their order, and one bad file stops no other', () => {
  const files = [
    projectFile({ name: 'One', text: billing }), { name: 'notes.txt', text: 'x' }, { name: 'shop.arch', text: CACHE }, { name: 'archline.json', text: archlineDoc() },
    { name: 'lone.arch', text: CACHE }, { name: 'Shop.v2.DSL', text: billing }, { name: 'shop.dsl', text: billing }, projectFile({ name: 'Two', text: '' }),
  ];
  const read = readFiles(files, { parse });
  assert.deepStrictEqual(read.opened.map((o) => [o.file, o.record.name, Boolean(o.record.project)]), [
    ['One.productline.json', 'One', false], ['archline.json', 'BillingPlatform', true], ['Shop.v2.DSL', 'Shop.v2', false], ['shop.dsl', 'shop', true], ['Two.productline.json', 'Two', false],
  ]);
  assert.deepStrictEqual(read.refused, [{ file: 'notes.txt', reason: 'unreadable' }, { file: 'lone.arch', reason: 'arch-alone' }]);
});

test('spec 084 US4: export all holds every project under a name of its own, and its project files bring each one back', () => {
  const on = turnOn({ name: 'Shop', text: billing });
  const records = [
    on, { name: 'shop', text: 'system A {}\n' }, { name: 'shop-2', text: '' }, { name: 'Caf\u00e9', text: '' }, { name: 'Cafe\u0301', text: '' }, project({ name: 'Hidden', text: billing }),
    { name: 'Try', text: billing, practice: { status: 'finished', history: [1] }, project: { v: 1 } },
    { name: 'Newer', text: billing, project: { v: 2, architecture: { on: true, text: 'later' } } }, { name: 'Bad', text: billing, project: 'x' },
  ];
  const { files, unreadable } = exportFiles(records);
  assert.deepStrictEqual(files.map((f) => f.name), [
    'projects/Shop.productline.json', 'text/Shop.dsl', 'text/Shop.arch', 'projects/shop-2.productline.json', 'text/shop-2.dsl', 'projects/shop-2-2.productline.json', 'text/shop-2-2.dsl',
    'projects/Caf\u00e9.productline.json', 'text/Caf\u00e9.dsl', 'projects/Cafe\u0301-2.productline.json', 'text/Cafe\u0301-2.dsl', 'projects/Hidden.productline.json', 'text/Hidden.dsl',
    'projects/Try.productline.json', 'text/Try.dsl', 'projects/Newer.productline.json', 'text/Newer.dsl', 'projects/Bad.productline.json', 'text/Bad.dsl',
  ]);
  assert.deepStrictEqual(unreadable, ['Newer', 'Bad']);
  assert.deepStrictEqual(JSON.parse(files.find((f) => f.name.startsWith('projects/Newer')).text).project, records[7].project);
  const back = readFiles(files.filter((f) => f.name.startsWith('projects/')).map((f) => ({ ...f, name: f.name.slice(9) })), { parse });
  assert.deepStrictEqual(back.opened.map((o) => o.record), JSON.parse(JSON.stringify([...records.slice(0, 6).map(({ name, text, project: p }) => ({ name, text, project: p })), { name: 'Try', text: billing }])));
  assert.deepStrictEqual(back.refused.map((r) => r.reason), ['newer', 'damaged']);
});

test('spec 086 FR-005, FR-020: a tokens file is told from every other .json, and is one of the text files while Screens is on', () => {
  const tokens = '{ "color": { "accent": { "$value" : "#123456" } } }';
  const read = readFiles([
    { name: 'brand.json', text: tokens },
    { name: 'shop.productline.json', text: projectFile({ name: 'Shop', text: 'system Shop {}', project: { v: 1, screens: { on: true, tokens } } }).text },
    { name: 'text.json', text: JSON.stringify({ note: '"$value": 1' }) },
    { name: 'broken.json', text: '{ "$value": ' },
  ], { parse });
  assert.deepStrictEqual(read.tokens, ['brand.json']);
  assert.deepStrictEqual(read.opened.map((o) => [o.file, o.record.project.screens.tokens]), [['shop.productline.json', tokens]]);
  assert.deepStrictEqual(read.refused.map((r) => [r.file, r.reason]), [['text.json', 'archline-refused'], ['broken.json', 'unreadable']]);

  const r = { name: 'Shop', text: 'system Shop {}', project: { v: 1, screens: { on: true, tokens } } };
  const hidden = { ...r, project: { v: 1, screens: { on: false, tokens } } };
  assert.deepStrictEqual(cliFiles(r).map((f) => f.name), ['Shop.dsl', 'Shop.tokens.json']);
  assert.equal(cliFiles(r)[1].text, tokens);
  assert.deepStrictEqual(cliFiles(hidden).map((f) => f.name), ['Shop.dsl']);
  assert.deepStrictEqual(exportFiles([r, r]).files.map((f) => f.name), [
    'projects/Shop.productline.json', 'text/Shop.dsl', 'text/Shop.tokens.json',
    'projects/Shop-2.productline.json', 'text/Shop-2.dsl', 'text/Shop-2.tokens.json',
  ]);
});

test('US3.1, US3.2: the offer, then a project with every part, and archline.document unchanged', () => {
  const { storage, store } = setup();
  const raw = saveInArchline(storage, archlineDoc(), 12);
  assert.match(raw, /^\{"rev":12,/);
  assert.deepStrictEqual(archlineOffer(store, { parse }), { name: 'BillingPlatform', fingerprint: fnv1a(archlineDoc()) });
  const r = bringIn(store, { parse });
  assert.equal(r.ok, true);
  assert.equal(r.added, false);
  const a = r.record.project.architecture;
  assert.deepStrictEqual(a, { on: true, rev: 1, text: CACHE, positions: { [OVERDUE]: { x: 640, y: 220 } }, timeline: [] });
  assert.equal(r.record.text, billing);
  assert.equal(storage.getItem('archline.document'), raw);
});

test('FR-039: the timeline comes with the design, entry for entry, to a new project and to a matching one', () => {
  const { deps, storage, store } = setup();
  const before = turnOn({ text: billing.replace('InvoiceStatus', 'InvoiceState') });
  const history = [burstEntry(before, turnOn({ text: billing }), deps)];
  assert.ok(history[0].id);
  const raw = saveInArchline(storage, archlineDoc(billing, CACHE, history));
  const made = bringIn(store, { parse });
  assert.deepStrictEqual(made.record.project.architecture.timeline, history);
  store.remove(made.record.id);
  store.create({ text: billing });
  const added = bringIn(store, { parse });
  assert.equal(added.added, true);
  assert.deepStrictEqual(added.record.project.architecture.timeline, history);
  assert.equal(storage.getItem('archline.document'), raw);
});

for (const [what, refuses] of [
  ['nothing', () => true],
  ['the project but not the mark', (k) => k === 'productline.v1.meta'],
  ['the mark but not the project', (k) => k.startsWith('eventline.app.v1.model.')],
]) {
  for (const match of [false, true]) {
    test(`with a storage that takes ${what}, pressing twice ${match ? 'leaves the matching project as it was' : 'makes no copy'}, and once there is room makes one`, () => {
      const { storage, store } = setup();
      const raw = saveInArchline(storage, archlineDoc());
      store.setMeta({ last: 'a', archline: '00000000' });
      if (match) store.create({ text: billing });
      const records = store.records();
      const set = storage.setItem;
      storage.setItem = function (k, v) {
        if (refuses(k)) throw new Error('QuotaExceededError');
        set.call(this, k, v);
      };
      for (let press = 0; press < 2; press++) {
        assert.deepStrictEqual(bringIn(store, { parse }), { ok: false, reason: 'storage' });
        assert.deepStrictEqual(store.records(), records);
        assert.deepStrictEqual(store.meta(), { last: 'a', archline: '00000000' });
        assert.notEqual(archlineOffer(store), null);
        assert.equal(storage.getItem('archline.document'), raw);
      }
      storage.setItem = set;
      assert.equal(bringIn(store, { parse }).added, match);
      assert.equal(store.records().length, 1);
      assert.equal(archlineOffer(store), null);
      assert.equal(storage.getItem('archline.document'), raw);
    });
  }
}

test('US3.3 and FR-040: the same text without Architecture gets it added; practice never; most recent wins; hidden counts', () => {
  const { storage, store } = setup();
  saveInArchline(storage, archlineDoc());
  const older = store.create({ text: billing }).record;
  const newer = store.create({ text: billing.replace(/\n/g, '\r\n') }).record;
  const done = store.create({ text: billing }).record;
  storage.setItem(`eventline.app.v1.model.${done.id}`, JSON.stringify({ ...done, practice: { status: 'finished' } }));
  const r = bringIn(store, { parse });
  assert.equal(r.added, true);
  assert.equal(r.record.id, newer.id);
  assert.equal(store.get(older.id).project, undefined);
  assert.equal(store.records().length, 3);
  const hidden = store.write(store.get(older.id), hide(turnOn(store.get(older.id)))).record;
  saveInArchline(storage, archlineDoc(billing, DEFAULT_ARCH));
  const again = bringIn(store, { parse });
  assert.equal(again.added, false);
  assert.notEqual(again.record.id, hidden.id);
});

test('US3.4: the same name with a different text is a separate project', () => {
  const { storage, store } = setup();
  saveInArchline(storage, archlineDoc());
  store.create({ text: billing + '\n// different' });
  assert.equal(bringIn(store, { parse }).added, false);
  assert.equal(store.records().length, 2);
});

test('US3.5: once brought in the offer is gone, also after a save in archline that changes nothing; a change brings it back', () => {
  const { storage, store } = setup();
  const first = saveInArchline(storage, archlineDoc());
  bringIn(store, { parse });
  assert.equal(archlineOffer(store, { parse }), null);
  assert.notEqual(saveInArchline(storage, archlineDoc(), 2), first);
  assert.equal(archlineOffer(store, { parse }), null);
  saveInArchline(storage, archlineDoc(billing, DEFAULT_ARCH), 3);
  assert.notEqual(archlineOffer(store, { parse }), null);
});

test('an untouched baseline or no document is not offered', () => {
  const { storage, store } = setup();
  assert.equal(archlineOffer(store, { parse }), null);
  saveInArchline(storage, archlineDoc(null, DEFAULT_ARCH));
  assert.equal(archlineOffer(store, { parse }), null);
});

test('US3.6: a document archline cannot open is refused with the reason, nothing is created, and its text is returned', () => {
  const { storage, store } = setup();
  // From a later archline: everything in it is good but the version.
  const raw = archlineDoc().replace(`"version":${DOC_VERSION}`, '"version":99');
  storage.setItem('archline.document', `{"rev":4,${raw.slice(1)}`);
  assert.notEqual(archlineOffer(store, { parse }), null);
  const r = bringIn(store, { parse });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'archline-refused');
  assert.match(r.message, /version/);
  // Without the revision, so that the archline it comes from opens it as a file.
  assert.equal(r.text, raw);
  assert.equal(decodeDocument(r.text.replace('"version":99', `"version":${DOC_VERSION}`), { parse }).ok, true);
  assert.equal(store.records().length, 0);
});

test('a document that opens in archline but fails the gate is brought in with the error shown', () => {
  const { storage, store } = setup();
  saveInArchline(storage, archlineDoc(billing, `${DEFAULT_ARCH}C: InvoiceStatus (10 rps)\n`));
  const r = bringIn(store, { parse });
  assert.equal(r.ok, true);
  assert.equal(r.architecture.ok, false);
  assert.match(r.architecture.diagnostics.find((d) => d.severity === 'error').message, /InvoiceStatus is a read model/);
});

test('FR-040: an untouched default Architecture counts as none and wins over a project without one; a changed one counts', () => {
  const { storage, store } = setup();
  saveInArchline(storage, archlineDoc());
  const plain = store.create({ text: billing }).record;
  const fresh = store.create({ text: billing }).record;
  const on = store.write(fresh, turnOn(fresh)).record;
  store.write(plain, { ...plain, name: 'touched last' });
  const r = bringIn(store, { parse });
  assert.equal(r.added, true);
  assert.equal(r.record.id, on.id);
  assert.equal(r.record.project.architecture.text, CACHE);
  const changed = store.create({ text: billing + '\n// c' }).record;
  const moved = store.write(changed, { ...turnOn(changed), project: { v: 1, architecture: { on: true, rev: 1, text: DEFAULT_ARCH, positions: { a: { x: 1, y: 1 } } } } }).record;
  saveInArchline(storage, archlineDoc(billing + '\n// c', DEFAULT_ARCH));
  const again = bringIn(store, { parse });
  assert.equal(again.added, false);
  assert.notEqual(again.record.id, moved.id);
});
