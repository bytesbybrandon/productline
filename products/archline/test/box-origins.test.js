// Spec 015: every box says where it comes from. Part A (#514): a command that only policies name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { api, app, must, serviceKey, view } from './support/archline.js';
import { archReferences, movePosition, parseArch } from '../src/index.js';

const HEAD = 'actor customer { auth: session }\n';
const PAY = 'context Payments {\n  customer -> pay(orderId)\n    --[default]--> [paid { orderId }]\n}\n';
const RECEIPTS = 'context Receipts {\n  paid { orderId } -> mailer -> sendReceipt(orderId)\n}\n';
const WRITTEN = 'context Receipts {\n  paid { orderId } -> mailer -> sendReceipt(orderId)\n  mailer -> sendReceipt(orderId)\n    --[default]--> [receiptSent { orderId }]\n}\n';
const design = (text, mode = 'request-response', topology = 'microservices', persistence = 'state') => api.importInto(api.style(api.baseline(), mode, persistence, topology), HEAD + text, 'x');
const arrows = (v) => v.edges.map((e) => `${v.nodes.find((n) => n.id === e.from).label} > ${v.nodes.find((n) => n.id === e.to).label}: ${e.label}`);
const box = (v, label) => v.nodes.find((n) => n.label === label);
const stores = (v) => v.nodes.filter((n) => n.role === 'store').map((n) => n.label);
const findings = (doc) => parseArch(doc.arch, archReferences(doc.draft)).diagnostics;
const said = (doc, rule = 'unknown-reference') => findings(doc).filter((d) => d.rule === rule).map((d) => d.message);

test('A1, A5, A9, A15: a command only a policy names belongs to the policy\'s context, without a store, in both modes', () => {
  for (const mode of ['eda', 'request-response']) {
    const v = view(design(PAY + RECEIPTS, mode));
    assert.equal(box(v, 'Receipts Service').detail, 'not modeled', mode);
    assert.deepEqual(box(v, 'Receipts Service').unwritten, ['sendReceipt'], mode);
    assert(arrows(v).includes('mailer > Receipts Service: sendReceipt'), mode);
    assert.equal(box(v, 'Core Service'), undefined, mode);
    assert.deepEqual(stores(v), ['Payments Database'], mode);
  }
  // Written out, it is the same service with its store, and the box says nothing more.
  const v = view(design(PAY + WRITTEN));
  assert.deepEqual([box(v, 'Receipts Service').detail, box(v, 'Receipts Service').unwritten], [undefined, undefined]);
  assert.deepEqual(stores(v), ['Payments Database', 'Receipts Database']);
});

test('A2: two contexts that name the same command mean one each', () => {
  const v = view(design(`${PAY}context Receipts {\n  paid { orderId } -> mailer -> notify(orderId)\n}\ncontext Fraud {\n  paid { orderId } -> scorer -> notify(orderId)\n}\n`));
  assert(arrows(v).includes('mailer > Receipts Service: Receipts.notify'));
  assert(arrows(v).includes('scorer > Fraud Service: Fraud.notify'));
});

test('A3, A18: from a policy outside every context it goes to the Core Service, which starts no workflow', () => {
  const doc = design(`${PAY}paid { orderId } -> mailer -> sendReceipt(orderId)\n`);
  const v = view(doc);
  assert(arrows(v).includes('mailer > Core Service: sendReceipt'));
  assert.equal(box(v, 'Core Service').detail, 'not modeled');
  assert(box(v, 'Core Service').sourceRefs.includes('sendReceipt'));
  assert.deepEqual(said(doc, 'undo-missing'), []);
});

test('A4: a name that is written out anywhere is that command', () => {
  const v = view(design(`${PAY}context Receipts {\n  paid { orderId } -> mailer -> pay(orderId)\n}\n`));
  assert(arrows(v).includes('mailer > Payments Service: pay'));
  assert.equal(box(v, 'Receipts Service'), undefined);
});

test('A6: group, unit, scale, run and primary lines name the new service', () => {
  const doc = api.lines(design(PAY + RECEIPTS), 'unit Back { services: Payments, Receipts }', 'scale Receipts fixed 3', 'run Payments on functions');
  assert.deepEqual(said(doc), []);
  assert(view(doc).nodes.some((n) => n.label === 'Receipts Service ×3'));
});

test('A7: in serverless it is a function without an arrow to a store or from the gateway', () => {
  const v = view(design(`${PAY}context Receipts {\n  customer -> ask(orderId)\n    --[default]--> [asked { orderId }]\n  paid { orderId } -> mailer -> sendReceipt(orderId)\n}\n`, 'eda', 'serverless'));
  assert.equal(box(v, 'sendReceipt').detail, 'not modeled');
  assert.deepEqual(arrows(v).filter((a) => a.includes('sendReceipt')), ['mailer > sendReceipt: sendReceipt']);
  assert(arrows(v).includes('API Gateway > ask: ask'));
  assert(arrows(v).some((a) => a.startsWith('ask > Receipts Database')));
});

test('A8: a policy that sends two commands has an arrow for each, in every topology', () => {
  const two = `${PAY}context Receipts {\n  paid { orderId }\n    -> mailer -> sendReceipt(orderId)\n    -> mailer -> archive(orderId)\n}\n`;
  assert.deepEqual(arrows(view(design(two))).filter((a) => a.startsWith('mailer')), ['mailer > Receipts Service: sendReceipt', 'mailer > Receipts Service: archive']);
  assert.deepEqual(arrows(view(design(two, 'request-response', 'monolith'))).filter((a) => a.startsWith('mailer')), ['mailer > API Server: sendReceipt', 'mailer > API Server: archive']);
});

test('A9: a position given to a store comes back with the store', () => {
  const store = `${serviceKey('Receipts')}/store`;
  const update = (doc, text) => must(app.updateModel(doc, api.draftOf(HEAD + text, 'x')));
  const placed = movePosition(design(PAY + WRITTEN), store, { x: 7, y: 9 });
  assert(view(placed).nodes.some((n) => n.id === store));
  const gone = update(placed, PAY + RECEIPTS);
  assert(!view(gone).nodes.some((n) => n.id === store));
  const back = update(gone, PAY + WRITTEN);
  assert(view(back).nodes.some((n) => n.id === store));
  assert.deepEqual(back.positions[store], { x: 7, y: 9 });
});

test('A9: a written command that records nothing has no store, nor does a Core Service without one', () => {
  assert.deepEqual(stores(view(design('context Orders {\n  customer -> place(orderId)\n    --[default]--> reject CLOSED\n}\n'))), []);
  assert.deepEqual(stores(view(design('customer -> place(orderId)\n  --[default]--> reject CLOSED\n'))), []);
  assert.deepEqual(stores(view(design('customer -> place(orderId)\n  --[default]--> [placed { orderId }]\n'))), ['Core Database']);
});

test('A10: a shared store is there when one member records, and only that one uses it', () => {
  const v = view(api.lines(design(PAY + RECEIPTS), 'group Money { services: Payments, Receipts }'));
  assert.deepEqual(stores(v), ['Money Database']);
  assert.deepEqual(arrows(v).filter((a) => a.includes('> Money Database')), ['Payments Service > Money Database: query', 'Payments Service > Money Database: write']);
});

test('A11: the baseline keeps its Core Service and store', () => {
  assert.deepEqual(stores(view(api.style(api.baseline(), 'eda', 'state', 'microservices'))), ['Core Database']);
});

test('A12: a line for a store or a Core Service the design does not have says why it does nothing', () => {
  const doc = api.lines(design(PAY + RECEIPTS), 'primary Receipts { replicas: 1 }', 'primary Core { replicas: 1 }', 'run Core on functions', 'primary Payments { replicas: 1 }');
  const core = "every command stands in a service, so there is no Core Service, and this line isn't used";
  assert.deepEqual(said(doc), ["Receipts records no events, so it has no store, and this line isn't used", core, core]);
  const idle = design(`${PAY}${RECEIPTS}context Fraud {\n  paid { orderId } -> scorer -> score(orderId)\n}\n`);
  assert.deepEqual(said(api.lines(idle, 'group Quiet { services: Receipts, Fraud }', 'primary Quiet { replicas: 1 }')), ["no service of Quiet records events, so it has no store, and this line isn't used"]);
  assert.deepEqual(said(api.lines(idle, 'group Quiet { services: Receipts, Fraud }', 'primary Fraud { replicas: 1 }')), ['Fraud uses the store of Quiet; write primary Quiet instead']);
  // A monolith has neither, whatever the model says, so these reasons would be wrong there.
  assert.deepEqual(said(api.lines(design(PAY + RECEIPTS, 'eda', 'monolith'), 'run Core on functions')), []);
});

test('A13: the gateway routes only what somebody outside can send', () => {
  const toGateway = (v) => arrows(v).filter((a) => a.startsWith('API Gateway'));
  assert.deepEqual(toGateway(view(design(PAY + WRITTEN))), ['API Gateway > Payments Service: pay']);
  // The customer sends it too.
  assert.deepEqual(toGateway(view(design(`${PAY}${WRITTEN.slice(0, -2)}  customer -> sendReceipt(orderId)\n    --[default]--> [receiptSent { orderId }]\n}\n`))), ['API Gateway > Payments Service: pay', 'API Gateway > Receipts Service: sendReceipt']);
  // The Core Service follows the same rule, with and without other services.
  const outside = 'customer -> pay(orderId)\n  --[default]--> [paid { orderId }]\npaid { orderId } -> mailer -> sendReceipt(orderId)\n';
  assert.deepEqual(toGateway(view(design(outside))), ['API Gateway > Core Service: pay']);
});

test('A14: a timeout of a command only a worker sends is on the worker\'s arrow', () => {
  for (const topology of ['microservices', 'serverless']) {
    const doc = api.lines(design(PAY + WRITTEN, 'eda', topology), 'C: sendReceipt (20 rps) timeout(2s)', 'C: pay (20 rps) timeout(1s)');
    const marked = view(doc).edges.filter((e) => e.guards).map((e) => e.label);
    assert.deepEqual(marked.sort(), ['pay · timeout 1s', 'sendReceipt · timeout 2s'], topology);
  }
});

test('A15: "not modeled" stays when the design has loads', () => {
  const v = view(api.lines(design(PAY + RECEIPTS), 'C: pay (2k rps)'));
  assert.equal(box(v, 'Receipts Service').detail, 'not modeled');
  assert.match(v.nodes.find((n) => n.label.startsWith('Payments Service')).detail, /^service · 2k rps/);
});

test('A17, A18: no finding of its own, the command before it needs an undo, and a load for it has no command', () => {
  const doc = design(PAY + RECEIPTS);
  assert.deepEqual(findings(doc).filter((d) => d.rule !== 'undo-missing'), []);
  const [message, ...more] = said(doc, 'undo-missing');
  assert.deepEqual(more, []);
  assert.match(message, /nothing takes back pay when a later step fails/);
  assert.match(said(api.lines(doc, 'C: sendReceipt (20 rps)'))[0], /^sendReceipt is not a command of the imported model/);
  // What is not written out records nothing a policy could hear, so no step comes after it and it never needs an undo.
  assert.doesNotMatch(message, /undo sendReceipt/);
});

test('A9: a service without a store asks the tenant catalog for none', () => {
  const v = view(api.lines(design(PAY + RECEIPTS), 'tenancy per-tenant by orderId'));
  assert.deepEqual(arrows(v).filter((a) => a.includes('Tenant Catalog')), ['Payments Service > Tenant Catalog: find store']);
});
