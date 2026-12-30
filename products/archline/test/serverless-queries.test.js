// #543: a service on functions has one function for the queries it answers, and a command's function has only its own reads.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { api, parse, view } from './support/archline.js';
import { archReferences, decodeDocument, encodeDocument, parseArch } from '../src/index.js';

const ACCOUNT = `actor user
boundary Account(userId)
readmodel Limits(userId) = [limit-set*(userId)] => { userId, max }
user -> setLimit(userId, max) in Account(userId)
  from [Limits(userId) as limits]
  --[default]--> [limit-set { userId, max }]
user -> closeAccount(userId) in Account(userId)
  --[default]--> [account-closed { userId }]
`;
// Orders reads through Account, which owns Limits.
const ORDERS = `boundary Order(orderId)
user -> placeOrder(orderId, userId) in Order(orderId)
  from [Limits(userId) as limits]
  --[default]--> [order-placed { orderId }]
user -> cancelOrder(orderId) in Order(orderId)
  --[default]--> [order-cancelled { orderId }]
`;
const design = (text, topology = 'serverless', ...lines) => api.lines(api.importInto(api.style(api.baseline(), 'eda', 'event-sourced', topology), text, 'x'), ...lines);
const label = (v, id) => v.nodes.find((n) => n.id === id).label;
const reads = (v) => v.edges.filter((e) => /\b(read|query)\b/.test(e.label) && !e.label.includes('append')).map((e) => `${label(v, e.from)} > ${label(v, e.to)}: ${e.label}`).sort();
const box = (v, name) => v.nodes.find((n) => n.label === name);
const said = (doc) => parseArch(doc.arch, archReferences(doc.draft)).diagnostics.map((d) => `${d.severity} ${d.rule}: ${d.message}`);

test('a command function reads only what its command reads, and the queries function answers', () => {
  assert.deepEqual(reads(view(design(ACCOUNT))), ['API Gateway > Account queries: query', 'Account queries > Limits: query', 'setLimit > Limits: read']);
});

test('a read through another service leaves one command and arrives at the queries function', () => {
  assert.deepEqual(reads(view(design(ACCOUNT + ORDERS))), [
    'API Gateway > Account queries: query', 'Account queries > Limits: read, query', 'placeOrder > Account queries: read', 'setLimit > Limits: read',
  ]);
});

test('containers and functions together: each side keeps its own arrows', () => {
  assert.deepEqual(reads(view(design(ACCOUNT + ORDERS, 'serverless', 'run Account on containers'))), [
    'API Gateway > Account Service: query', 'Account Service > Account Event Store: query', 'Account Service > Limits: query', 'Account Service > Limits: read', 'placeOrder > Account Service: read',
  ]);
  assert.deepEqual(reads(view(design(ACCOUNT + ORDERS, 'microservices', 'run Account on functions'))), [
    'API Gateway > Account queries: query', 'Account queries > Limits: read, query', 'Order Service > Account queries: read', 'Order Service > Order Event Store: query', 'setLimit > Limits: read',
  ]);
});

test('it stands for its read models and its service, and a service without them has no such function', () => {
  const v = view(design(ACCOUNT + ORDERS));
  assert.deepEqual(box(v, 'Account queries').sourceRefs, ['Limits', 'Account']);
  assert.deepEqual(box(v, 'Account queries').answers, ['Limits']);
  assert.equal(box(v, 'Order queries'), undefined);
});

test('its load is that of the queries, and the limit of its service is on it too', () => {
  const doc = design(ACCOUNT, 'serverless', 'run Account on functions { max: 50 }', 'Q: Limits (100 rps)', 'C: setLimit (10 rps)');
  assert.equal(box(view(doc), 'Account queries').detail, 'Account function ≤50 · 100 rps');
  assert.equal(box(view(doc), 'setLimit').detail, 'Account function ≤50 · 10 rps');
});

test('the failure setting of a query is drawn on the arrow to it', () => {
  const v = view(design(ACCOUNT, 'serverless', 'Q: Limits (100 rps) timeout(200ms) fail-open'));
  const marked = v.edges.filter((e) => e.guards).map((e) => [label(v, e.to), e.label, e.guards]);
  assert.deepEqual(marked, [['Account queries', 'query · breaker 200ms', ['Limits fails open after 200ms']]]);
});

test('with a cache it queries the cache, and reads for a decision stay direct', () => {
  assert.deepEqual(reads(view(design(ACCOUNT + ORDERS, 'serverless', 'cache Limits redis ttl 5m'))), [
    'API Gateway > Account queries: query', 'Account queries > Limits: read', 'Account queries > Redis: query', 'placeOrder > Account queries: read', 'setLimit > Limits: read',
  ]);
});

test('the function of a command called query keeps its arrow', () => {
  const v = view(design(ACCOUNT.replaceAll('closeAccount', 'query')));
  const taken = v.edges.filter((e) => label(v, e.from) === 'API Gateway').map((e) => label(v, e.to)).sort();
  assert.deepEqual(taken, ['Account queries', 'query', 'setLimit']);
});

test('a line cannot name it: its service has the settings', () => {
  for (const line of ['run "Account queries" on containers', 'scale "Account queries" fixed 2']) {
    const doc = design(ACCOUNT, 'serverless', line);
    assert(said(doc).some((m) => m.includes('Account queries') && m.includes('unknown-reference')), `${line}: ${said(doc)}`);
  }
  assert.throws(() => design(ACCOUNT, 'serverless', 'Q: "Account queries" (5 rps)'), /A Q line names a read model/);
});

test('an architecture saved before it opens as it was, and the box can be moved', () => {
  // Saved by archline before the queries function existed.
  const text = fs.readFileSync(new URL('./fixtures/saved-serverless.json', import.meta.url), 'utf8');
  const saved = JSON.parse(text);
  const opened = decodeDocument(text, { parse }).value;
  assert.deepEqual(Object.keys(saved.positions), ['el:microservice:account/fn/setLimit', 'el:read-model:limits']);
  assert.deepEqual([opened.positions, opened.arch], [saved.positions, saved.arch]);
  assert.deepEqual(said(opened).filter((m) => !m.startsWith('info')), []);
  assert.equal(box(view(opened), 'Account queries').detail, 'Account function ≤50 · 100 rps');
  const id = 'el:microservice:account/fn/@queries';
  assert.deepEqual(decodeDocument(encodeDocument(api.move(opened, id, { x: 1, y: 2 })), { parse }).value.positions[id], { x: 1, y: 2 });
});
