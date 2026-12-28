'use strict';

/* Issue #395, spec 090: a boundary's box holds only what is the boundary's. It is drawn in parts where something else stands
 * between its cards, and its cards stay together where time allows. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parse, render } = require('../lib');
const { load } = require('../lib/folder');
const { buildBoard } = require('../lib/diagram/board');
const { boardGeometry } = require('../lib/diagram/geometry');
const { PROFILES } = require('../lib/rules/catalogue');

const repo = path.join(__dirname, '..', '..', '..');
const SKIP = new Set(['node_modules', 'dist', '.git']);
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (SKIP.has(e.name) ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const board = (text) => buildBoard(parse(text));
const col = (b, id) => b.nodes.find((n) => n.id === id).col;
const partsOf = (b, id) => boardGeometry(b).brackets.filter((r) => r.id === id);

const holds = (r, b) => b.x < r.x + r.w && r.x < b.x + b.w && b.y < r.y + r.h && r.y < b.y + b.h;
const within = (r, b) => b.x >= r.x && b.x + b.w <= r.x + r.w && b.y >= r.y && b.y + b.h <= r.y + r.h;

/* What is wrong with the boundary boxes of a board: a box inside that is not the boundary's, or a card of its own outside every part. */
function wrong(b) {
  const geo = boardGeometry(b);
  const found = [];
  for (const group of b.groups) {
    const own = new Set(group.members);
    const recorded = new Set(b.edges.filter((e) => own.has(e.from) && e.kind === 'emits').map((e) => e.to)); // another's event that its own command records too stands under that command, as a repeat
    const parts = geo.brackets.filter((r) => r.id === group.id);
    for (const n of b.nodes) {
      const box = geo.boxes.get(n.id);
      if (own.has(n.id)) { if (!parts.some((r) => within(r, box))) found.push(`${n.id} is outside ${group.id}`); } else if (!own.has(n.repeatOf) && !recorded.has(n.id) && parts.some((r) => holds(r, box))) found.push(`${n.id} is in ${group.id}`);
    }
  }
  return found;
}

test('no boundary box holds what is not its own: every model in the repository, each rule set, whole and by context', () => {
  const files = walk(repo).filter((f) => f.endsWith('.dsl'));
  const folders = [...new Set(files.map((f) => path.dirname(f)))];
  const models = [];
  for (const target of [...files, ...folders]) {
    let model;
    try { ({ model } = load(target)); } catch { continue; } // a folder of separate models, which is no model
    models.push([path.relative(repo, target), model]);
  }
  assert.ok(models.length > files.length, 'every file and at least one folder is a model');
  assert.ok(models.some(([name]) => name.endsWith(path.join('fixtures', 'flows'))), 'the folder fixture is one of them');
  const found = [];
  let split = 0;
  for (const [name, model] of models) {
    for (const context of [undefined, ...model.contexts.map((c) => c.name)]) {
      for (const profile of PROFILES) {
        const b = buildBoard(model, { profile, context });
        split += boardGeometry(b).brackets.length > b.groups.length ? 1 : 0;
        found.push(...wrong(b).map((w) => `${name} ${context || ''} ${profile}: ${w}`));
      }
    }
  }
  assert.deepEqual(found, []);
  assert.ok(split > 0, 'some boxes are drawn in parts');
});

const LIBRARY = `Reader -> requestBook(requestId) in Request(requestId)
  -[default]-> [book-requested { requestId }]
Supplier -> registerSupplier(supplierId)
  -[default]-> [supplier-registered { supplierId }]
readmodel Suppliers(supplierId) = [supplier-registered*(supplierId)] => { supplierId }
Librarian -> reviewRequest(requestId) in Request(requestId)
  on [book-requested*(requestId)]
  -[default]-> [request-reviewed { requestId }]
`;

test('a card moves up to its boundary when nothing between them comes from it (the example of #395)', () => {
  const b = board(LIBRARY);
  assert.deepEqual(['cmd:requestBook', 'cmd:reviewRequest', 'cmd:registerSupplier', 'view:Suppliers'].map((id) => col(b, id)), [0, 1, 2, 3]);
  const [part, ...more] = partsOf(b, 'bnd:Request');
  assert.equal(more.length, 0);
  assert.equal(part.text, 'Request(requestId)');
});

test('what a command causes keeps its place beside it, so the box is drawn in numbered parts', () => {
  const b = board(`${LIBRARY}readmodel Requests(requestId) = [book-requested*(requestId)] => { requestId }\n`);
  assert.equal(col(b, 'view:Requests'), col(b, 'cmd:requestBook') + 1);
  assert.deepEqual(partsOf(b, 'bnd:Request').map((r) => r.text), ['Request(requestId) · 1 of 2', 'Request(requestId) · 2 of 2']);
});

test('a card does not move past one that decides from the cards before it', () => {
  const command = (name, from) => `user -> ${name}(id)${name < 'c' ? ' in A(id)' : ''}\n${from ? `  on [${from}-done*(id)]\n` : ''}  -[default]-> [${name}-done { id }]\n`;
  const b = board([command('a'), command('x', 'a'), command('b', 'x')].join(''));
  assert.deepEqual(['a', 'x', 'b'].map((c) => col(b, `cmd:${c}`)), [0, 1, 2]);
  assert.equal(partsOf(b, 'bnd:A').length, 2);
});

test('a card does not move up when that splits another boundary instead', () => {
  const command = (name, boundary, from) => `user -> ${name}(id) in ${boundary}(id)\n${from ? `  on [${from}-done*(id)]\n` : ''}  -[default]-> [${name}-done { id }]\n`;
  const b = board([command('a', 'A'), command('one', 'B'), command('two', 'B'), command('three', 'B'), command('z', 'A', 'two')].join(''));
  assert.deepEqual(['a', 'one', 'two', 'three', 'z'].map((c) => col(b, `cmd:${c}`)), [0, 1, 2, 3, 4]);
});

test('a card does not move up when that puts an effect further from its cause', () => {
  const b = board(`user -> a(id) in A(id)\n  -[default]-> [a-done { id }]\nuser -> x(id)\n  -[default]-> [x-done { id }]\nuser -> b(id) in A(id)\n  on [x-done*(id)]\n  -[default]-> [b-done { id }]\nreadmodel X(id) = [x-done*(id)] => { id }\n`);
  assert.equal(col(b, 'view:X'), col(b, 'cmd:x') + 1);
  assert.equal(partsOf(b, 'bnd:A').length, 2);
});

test('an event that a policy records is not drawn under a command that only refuses', () => {
  const b = board('user -> open(id)\n  -[default]-> [x-opened { id }]\nuser -> check(id) in A(id)\n  -[default]-> reject NOPE\npolicy P = x-opened { id }\n  -> worker -> [p-done { id }]\nuser -> close(id) in A(id)\n  -[default]-> [x-closed { id }]\n');
  const at = col(b, 'evt:p-done');
  assert.ok(!b.nodes.some((n) => n.col === at && n.kind === 'command'));
  assert.deepEqual(wrong(b), []);
});

test('the parts share the data-id; the id and the link badge are on the first only', () => {
  const text = `boundary Request(requestId) @link(url="https://example.com/rules")\n${LIBRARY}readmodel Requests(requestId) = [book-requested*(requestId)] => { requestId }\n`;
  const svg = render(parse(text), 'eventmodel', 'svg', 'light', { links: true });
  const parts = svg.split('<g class="gp"').slice(1).map((g) => g.slice(0, g.indexOf('</g><g class="gp"') + 1 || g.indexOf('<g class="ed"')));
  assert.equal(parts.length, 2);
  for (const g of parts) assert.match(g, /^[^>]* data-id="bnd:Request"/);
  assert.deepEqual(parts.map((g) => / id="/.test(g.slice(0, g.indexOf('>')))), [true, false]);
  assert.deepEqual(parts.map((g) => g.includes('https://example.com/rules')), [true, false]);
});
