// Spec 015: every box says where it comes from. Part A (#514): a command that only policies name. Part B (#513): the
// reason of a box without names. Part C (#515): how many shards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { api, app, must, serviceKey, view } from './support/archline.js';
import { engine, fixture, parse } from './support/dyad-engine.js';
import { dyadApi } from './support/new-api.js';
import { scenarios } from './support/scenarios.js';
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

test('A15: the command that keywords.dsl and service-worker.dsl leave out is not modeled', () => {
  for (const [name, command] of [['keywords', 'recount'], ['service-worker', 'SendWelcome']]) {
    const at = (topology) => view(api.importInto(api.style(api.baseline(), 'eda', 'state', topology), fixture(name), name));
    const f = box(at('serverless'), command);
    assert.deepEqual([f.detail, f.unwritten], ['not modeled', [command]], name);
    // The Core Service has a written command too, so only Trace names the other one.
    const core = box(at('microservices'), 'Core Service');
    assert.deepEqual([core.detail, core.unwritten], [undefined, [command]], name);
  }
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

const SHOP = `context Shop {
  customer -> placeOrder(orderId)
    --[default]--> [orderPlaced { orderId }]
  readmodel OrderMap(orderId: id) = [orderPlaced(orderId)] => { state: text }
  readmodel Totals(day: id) = [orderPlaced(orderId)] => { count: int }
}
`;
const shop = (style, ...lines) => api.editArch(api.importInto(api.baseline(), HEAD + SHOP, 'x'), ['arch 1', '', style, ...lines].filter((l) => l !== null).join('\n'));
// A reason as Trace writes it.
const sentence = ({ why, statement, line, more, note }) => [why, statement && ` \`${statement}\``, line && `, line ${line}`, more && `, and ${more} more`, note && `: ${note}`].filter(Boolean).join('');
const why = (doc, label) => view(doc).nodes.find((n) => n.label.startsWith(label)).reasons.map(sentence);
const EDA = 'style eda state microservices';

test('B1, B6: in every recorded design a box has names or reasons, and a reason names a line that says it', () => {
  for (const [name, doc] of Object.entries(scenarios(dyadApi(engine, parse), fixture)).filter(([, d]) => !d.failed)) {
    const lines = doc.arch.split('\n');
    const v = view(doc);
    assert.equal(v.causes, undefined, name);
    for (const n of v.nodes) {
      assert.equal(Boolean(n.reasons?.length), !n.sourceRefs.length, `${name}: ${n.label}`);
      for (const r of n.reasons ?? []) {
        assert.equal(Boolean(r.statement), Boolean(r.line), `${name}: ${n.label}`);
        if (r.line) assert(lines[r.line - 1].includes(r.statement.split(' ')[0]), `${name}: ${n.label}: ${lines[r.line - 1]}`);
      }
    }
  }
});

test('B2: a load names its largest line and how many more, and a target beside it is a second reason', () => {
  const doc = shop('style eda event-sourced monolith', 'C: placeOrder (5k rps, burst x3)', 'Q: OrderMap (2k rps)', 'default (10 rps)', 'zones 3');
  assert.deepEqual(why(doc, 'Load Balancer'), [
    'Because the API Server runs up to 25 times, for `placeOrder (5k rps, burst x3)`, line 4, and 2 more',
    'Because the API Server runs at least 3 times, for `zones 3`, line 7',
  ]);
});

test('B3: the default load names its line, and what no line says is archline\'s default', () => {
  assert.deepEqual(why(shop('style eda event-sourced monolith', 'default (3k rps)'), 'Load Balancer'), ['Because the API Server runs up to 13 times, for `default (3k rps)`, line 4']);
  const bare = shop(null, 'Q: OrderMap (3k rps)');
  assert.deepEqual(why(bare, 'Load Balancer'), ['Because the API Server runs up to 5 times, for `OrderMap (3k rps)`, line 3']);
  const many = Array.from({ length: 40 }, (_, i) => `customer -> do${i}(id)\n  --[default]--> [done${i} { id }]\n`).join('');
  assert.deepEqual(why(api.lines(design(many, 'eda', 'monolith'), 'C: do1 (1 rps)'), 'Load Balancer'), ["Because the API Server runs up to 2 times, for archline's default load, and 1 more"]);
  assert.deepEqual(why(api.editArch(api.baseline(), 'arch 1\n'), 'Client'), ["From the baseline, in archline's default style"]);
});

test('B: replicas of reads and stores name the load, the store, the primary or the zones that asked for them', () => {
  const load = 'Q: OrderMap (50k rps) | PA/EL';
  assert.deepEqual(why(shop(EDA, load, 'zones 2'), 'OrderMap Replica'), ['5 nodes share the reads of `OrderMap (50k rps)`, line 4', 'A copy in another zone, from `zones 2`, line 5']);
  const placed = shop(EDA, 'store Map { readmodels: OrderMap; replicas: 2 }', 'primary Shop { replicas: 1; relay: cdc }', 'target 99.999%');
  assert.deepEqual(why(placed, 'Map Replica'), ['From `store Map`, line 4', 'A copy in another zone, from `target 99.999%`, line 6']);
  assert.deepEqual(why(placed, 'Shop DB Replica'), ['From `primary Shop`, line 5']);
  assert.deepEqual(why(placed, 'Shop Outbox Relay'), ['From `primary Shop`, line 5']);
  assert.deepEqual(why(placed, 'Totals Replica'), ['A copy in another zone, from `target 99.999%`, line 6']);
  assert.deepEqual(why(placed, 'Health Checks'), ['From `target 99.999%`, line 6']);
});

test('B: a monolith\'s primary, a unit\'s primary, the tenancy, the burst worker and the dead letters name their lines', () => {
  assert.deepEqual(why(shop('style eda state monolith', 'primary { replicas: 1 }'), 'DB Replica'), ['From `primary`, line 4']);
  const unit = api.lines(design(PAY + WRITTEN), 'unit Back { services: Payments, Receipts }', 'primary Back { replicas: 1 }');
  assert.match(why(unit, 'Payments DB Replica')[0], /^From `primary Back`, line \d+$/);
  const doc = shop(EDA, 'C: placeOrder (2k rps, burst x3) | PA/EL', 'tenancy hybrid by orderId { dedicated: acme }', 'primary Shop { replicas: 1 }', 'dead-letter after 5');
  assert.deepEqual(view(doc).nodes.find((n) => n.role === 'burst-worker').reasons.map(sentence), ['It takes the writes from the queue, for `placeOrder (2k rps, burst x3)`, line 4']);
  assert.deepEqual(why(doc, 'Tenant Catalog'), ['From `tenancy hybrid by orderId`, line 5']);
  assert.deepEqual(why(doc, 'Dedicated Shop DB Replica'), ['From `tenancy hybrid by orderId`, line 5']);
  assert.deepEqual(why(doc, 'Dead Letter Queue'), ['From `dead-letter after 5`, line 7']);
});

test('B: a line that moves changes no entry of the timeline, and the reason follows it', () => {
  const doc = shop(EDA, 'zones 3');
  const moved = api.editArch(doc, doc.arch.replace('style', '// why\nstyle'));
  const lineOf = (d) => view(d).nodes.find((n) => n.role === 'lb').reasons[0].line;
  assert.deepEqual([lineOf(doc), lineOf(moved)], [4, 5]);
  const { nodesAdded, nodesRemoved, nodesChanged } = moved.history.at(-1).changes;
  assert.deepEqual([nodesAdded, nodesRemoved, nodesChanged], [[], [], []]);
});


const MAP = 'store Map { readmodels: OrderMap; shard: orderId; kind: key-value }';
const mapOf = (doc) => { const v = view(doc); return { ...v.nodes.find((n) => n.role === 'read-store'), metric: engine.metrics(doc, v).shards }; };

test('C1 to C4: the box, Trace and the metrics say about how many shards the reads need', () => {
  const map = mapOf(shop(EDA, 'Q: OrderMap (50k rps) | PC/EC', MAP));
  assert.equal(map.detail, 'key-value · by orderId, about 5 shards');
  assert.equal(map.metric, 5);
  assert.equal(sentence(map.shards.reason), 'About 5 shards, for `OrderMap (50k rps)`, line 4');
  assert.equal(map.shards.assumes, 'This counts on reads that spread evenly over orderId, and on 10,000 reads a second for each shard. Writes are not in the number.');
  // One shard is not on the box.
  const one = mapOf(shop(EDA, 'Q: OrderMap (2k rps)', MAP));
  assert.deepEqual([one.detail, one.metric, one.shards.reason.why], ['key-value · by orderId', 1, 'About 1 shard, for']);
});

test('C1: reads that may lag use the replicas, a cache or a CDN takes its share, and stores add up', () => {
  const lag = mapOf(shop(EDA, 'Q: OrderMap (50k rps) | PA/EL', 'store Map { readmodels: OrderMap; shard: orderId; replicas: 1 }'));
  assert.equal(lag.metric, 3);
  assert.match(lag.shards.assumes, /for each shard and each of its replicas/);
  // Strict reads stay on the shards themselves.
  assert.equal(mapOf(shop(EDA, 'Q: OrderMap (50k rps) | PC/EC', 'store Map { readmodels: OrderMap; shard: orderId; replicas: 1 }')).metric, 5);
  assert.equal(mapOf(shop(EDA, 'Q: OrderMap (50k rps) | PA/EL', MAP, 'cache OrderMap redis')).metric, null);
  assert.equal(mapOf(shop(EDA, 'Q: OrderMap (500k rps) | PA/EL', MAP, 'cdn OrderMap')).metric, 5);
  assert.equal(mapOf(shop(EDA, 'Q: OrderMap (50k rps)', 'Q: Totals (30k rps)', MAP, 'store Sums { readmodels: Totals; shard: day }')).metric, 8);
});

test('C5: no number where it would be wrong, and none without a load, a shard or a store', () => {
  const load = 'Q: OrderMap (50k rps)';
  for (const [name, doc] of Object.entries({
    'a read by another field': shop(EDA, load, 'store Map { readmodels: OrderMap, Totals; shard: orderId }'),
    'a store for each tenant': shop(EDA, load, MAP, 'tenancy per-tenant by orderId'),
    'no load': shop(EDA, MAP),
    'no shard': shop(EDA, load, 'store Map { readmodels: OrderMap }'),
    'shard none under a tenancy': shop(EDA, load, 'store Map { readmodels: OrderMap; shard: none }', 'tenancy shared by orderId'),
  })) assert.deepEqual([mapOf(doc).shards, mapOf(doc).metric], [undefined, null], name);
  // The tenant key shards the store when no line does; a dedicated copy has no number of its own.
  const hybrid = shop(EDA, load, 'store Map { readmodels: OrderMap }', 'tenancy hybrid by orderId { dedicated: acme }');
  assert.equal(mapOf(hybrid).metric, 5);
  assert.equal(view(hybrid).nodes.find((n) => n.label === 'Dedicated Map').shards, undefined);
});

test('C6: the read check counts a shard only when it helps', () => {
  const capacity = (...lines) => said(shop(EDA, ...lines), 'read-capacity');
  const strict = 'Q: OrderMap (50k rps) | PC/EC';
  const shard = "OrderMap needs about 5 nodes for its reads, and replicas can't serve the latest data. Shard its store";
  assert.deepEqual(capacity(strict), [shard]);
  assert.deepEqual(capacity(strict, MAP), []);
  assert.deepEqual(capacity(strict, 'store Map { readmodels: OrderMap; shard: none }'), [shard]);
  assert.deepEqual(capacity(strict, 'store Map { readmodels: OrderMap }', 'tenancy shared by orderId'), []);
  assert.deepEqual(capacity('Q: Totals (50k rps) | PC/EC', 'store Map { readmodels: Totals; shard: orderId }'),
    ['Totals needs about 5 nodes for its reads, and Map is sharded by orderId, which Totals is not looked up by, so each read goes to every shard']);
  assert.deepEqual(capacity('Q: OrderMap (50k rps) | PA/EL', MAP), []);
  assert.deepEqual(capacity('Q: OrderMap (50k rps) | PA/EL', 'store Map { readmodels: OrderMap }'), ['OrderMap needs about 5 nodes for its reads, and Map has 1. Set replicas: 4 on the store']);
});
