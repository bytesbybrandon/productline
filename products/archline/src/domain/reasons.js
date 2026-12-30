// Why each box that no name of the model stands behind is there (spec 015 B): a sentence, and the .arch statement with its
// line when there is one. The lines come from the overlay the document keeps beside its text, so nothing is parsed again.
import { apis, isMicro, nodeOf } from './graph.js';
import { READ_NODE_RPS, mayLag, sumLoad } from './load.js';
import { primaryTarget } from './arch/modules/data.js';

/**
 * A reason: why, the statement with its line, how many more lines add to it, and what follows them.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop < 50 ms at 10x)
 * - Complexity: O(1)
 * - Cyclomatic Complexity (CC): 2 measured (npm run measure); target <= 8
 * - Branch Coverage: 100% measured (npm run measure, from lcov); target >= 90%
 * - CRAP Score: 2.0 measured (npm run measure); threshold <= 10
 * - Caching: none
 */
const because = (why, statement, at, more = {}) => ({ why, statement, line: at.line, ...more });

/**
 * The reason a style gives. Without a style line it is archline's default (B3).
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop < 50 ms at 10x)
 * - Complexity: O(1)
 * - Cyclomatic Complexity (CC): 3 measured (npm run measure); target <= 8
 * - Branch Coverage: 100% measured (npm run measure, from lcov); target >= 90%
 * - CRAP Score: 3.0 measured (npm run measure); threshold <= 10
 * - Caching: none
 */
function byStyle(doc, why, note) {
  const at = doc.archOverlay.style.style;
  const more = note ? { note } : {};
  if (!at) return { why: `${why} archline's default style`, ...more };
  return because(why, ['style', at.mode, at.persistence, at.topology].filter(Boolean).join(' '), at, more);
}

/**
 * The reason of a box that a promise of the whole system adds: the zones line, else the target line.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop < 50 ms at 10x)
 * - Complexity: O(1)
 * - Cyclomatic Complexity (CC): 2 measured (npm run measure); target <= 8
 * - Branch Coverage: 100% measured (npm run measure, from lcov); target >= 90%
 * - CRAP Score: 2.0 measured (npm run measure); threshold <= 10
 * - Caching: none
 */
function byPromise({ archOverlay: { deploy } }, why) {
  return deploy.zones ? because(why, `zones ${deploy.zones.count}`, deploy.zones) : because(why, `target ${deploy.target.percent}%`, deploy.target);
}

/**
 * The reason a load gives: the line with the most requests at its peak, and how many more lines add to it (B2, B3).
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop < 50 ms at 10x)
 * - Complexity: O(o · l) where o = the operations, l = load lines
 * - Cyclomatic Complexity (CC): 4 measured (npm run measure), its callbacks at most 2; target <= 8
 * - Branch Coverage: 100% measured (npm run measure, from lcov); target >= 90%
 * - CRAP Score: 4.0 measured (npm run measure); threshold <= 10
 * - Caching: none
 */
function byLoad({ archOverlay: { ops } }, why, operations) {
  const peak = (o) => { const { peakRps, peakConcurrent } = sumLoad([o]); return peakRps + peakConcurrent; };
  const largest = operations.reduce((a, b) => (peak(b) > peak(a) ? b : a));
  // The line that gives the operation its load, or none for archline's own default.
  const lineOf = (o) => (o.source === 'line' ? ops.lines.find((l) => l.kind === o.kind && l.name.toLowerCase() === o.name.toLowerCase()) : ops.fallback?.scale && ops.fallback);
  const at = lineOf(largest);
  const more = new Set(operations.map(lineOf).filter((l) => l && l !== at)).size;
  const others = more ? { more } : {};
  if (!at) return { why: `${why} archline's default load`, ...others };
  return because(why, `${at.name ?? 'default'} (${at.scale.text})`, at, others);
}

/**
 * The reason of a box a primary line asks for: the line that names the store's service, group or unit, or the monolith's.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop < 50 ms at 10x)
 * - Complexity: O(P · (G + i)) where P = primary lines, G = groupings, i = ids
 * - Cyclomatic Complexity (CC): 2 measured (npm run measure); target <= 8
 * - Branch Coverage: 100% measured (npm run measure, from lcov); target >= 90%
 * - CRAP Score: 2.0 measured (npm run measure); threshold <= 10
 * - Caching: none
 */
function byPrimary(doc, store, why) {
  const keyed = (key) => doc.archOverlay.data.primaries.find((p) => primaryTarget(doc.groupings, p.target, doc.draft?.ids) === key);
  const at = keyed(store.primary) ?? keyed(store.unit);
  return because(why, ['primary', at.target].filter(Boolean).join(' '), at);
}

/**
 * The reasons of a read model's or read store's replicas: the load that needs them, the store line that asks for them,
 * the zones they stand in, or more than one of these.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop < 50 ms at 10x)
 * - Complexity: O(S + l) where S = store lines, l = load lines
 * - Cyclomatic Complexity (CC): 5 measured (npm run measure); target <= 8
 * - Branch Coverage: 100% measured (npm run measure, from lcov); target >= 90%
 * - CRAP Score: 5.0 measured (npm run measure); threshold <= 10
 * - Caching: none
 */
function ofReadReplica(doc, node, holder, causes) {
  const load = causes.find((c) => c.operations);
  const line = holder.replicas ? doc.archOverlay.data.stores.find((s) => `ds:${s.id}` === holder.id) : null;
  return [
    ...(load ? [byLoad(doc, `${load.nodes} nodes share the reads of`, load.operations)] : []),
    ...(line ? [because('From', `store ${line.label}`, line)] : []),
    ...(causes.some((c) => c.zones) ? [byPromise(doc, 'A copy in another zone, from')] : []),
  ];
}

// The reasons of a box without names, by its role. Each gets the document, the node, the graph, the node its first arrow
// comes from, and what the steps that added it noted (noteCause in graph.js).
const REASONS = {
  client: ({ doc }) => [doc.draft ? { why: 'The model names nobody outside who sends a command, so this stands for them.' } : byStyle(doc, 'From the baseline, in')],
  api: ({ doc, g }) => [doc.draft ? byStyle(doc, 'From', isMicro(g) ? 'the one way in to the services' : 'it runs the commands') : byStyle(doc, 'From the baseline, in')],
  store: ({ doc }) => [doc.draft ? byStyle(doc, 'From', 'it keeps what the commands write') : byStyle(doc, 'From the baseline, in')],
  microservice: ({ doc }) => [doc.draft ? { why: 'It has the commands that stand in no context, boundary or service.' } : byStyle(doc, 'From the baseline, in')],
  bus: ({ doc }) => [byStyle(doc, 'From')],
  'outbox-relay': ({ doc, from }) => [from.relay ? byPrimary(doc, from, 'From') : byStyle(doc, 'From')],
  lb: ({ doc, g, causes }) => causes.map((c) => (c.operations
    ? byLoad(doc, `Because the ${apis(g)[0].baseLabel} runs up to ${c.nodes} times, for`, c.operations)
    : byPromise(doc, `Because the ${apis(g)[0].baseLabel} runs at least ${c.nodes} times, for`))),
  health: ({ doc }) => [because('From', `target ${doc.target}%`, doc.archOverlay.deploy.target)],
  'read-store-replica': ({ doc, node, from, causes }) => ofReadReplica(doc, node, from, causes),
  'db-replica': ({ doc, from }) => [from.replicas ? byPrimary(doc, from, 'From') : byPromise(doc, 'A copy in another zone, from')],
  'burst-worker': ({ doc, g, from }) => [byLoad(doc, 'It takes the writes from the queue, for', g.operations.filter((o) => o.kind === 'C' && from.sourceRefs.includes(o.name)))],
  'dead-letter': ({ doc }) => [because('From', `dead-letter after ${doc.deadLetter.after}`, doc.archOverlay.flow.deadLetter)],
  tenancy: ({ doc }) => [because('From', `tenancy ${doc.tenancy.model} by ${doc.tenancy.field}`, doc.archOverlay.data.tenancy)],
};

/**
 * The role a box without names is explained by. A dedicated copy is there for the tenancy, whatever it copies.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop < 50 ms at 10x)
 * - Complexity: O(1)
 * - Cyclomatic Complexity (CC): 3 measured (npm run measure); target <= 8
 * - Branch Coverage: 100% measured (npm run measure, from lcov); target >= 90%
 * - CRAP Score: 3.0 measured (npm run measure); threshold <= 10
 * - Caching: none
 */
const roleOf = (node) => (node.role === 'tenant-catalog' || node.id.endsWith('/dedicated') ? 'tenancy' : node.role);

/**
 * How many shards a read store needs, for which loads, and what the number counts on (spec 015 C4).
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop < 50 ms at 10x)
 * - Complexity: O(o · l) where o = the store's reads, l = load lines
 * - Cyclomatic Complexity (CC): 4 measured (npm run measure); target <= 8
 * - Branch Coverage: 100% measured (npm run measure, from lcov); target >= 90%
 * - CRAP Score: 4.0 measured (npm run measure); threshold <= 10
 * - Caching: none
 */
function shardsOf(doc, store, { operations, nodes }) {
  const each = store.replicas && operations.some(mayLag) ? 'each shard and each of its replicas' : 'each shard';
  return {
    count: nodes,
    reason: byLoad(doc, `About ${nodes} ${nodes === 1 ? 'shard' : 'shards'}, for`, operations),
    assumes: `This counts on reads that spread evenly over ${store.shard}, and on ${READ_NODE_RPS.toLocaleString('en-US')} reads a second for ${each}. Writes are not in the number.`,
  };
}

/**
 * Gives every box without names its reasons (spec 015 B1), and each sharded read store its number of shards (C4). A dedicated copy is there for the tenancy, whatever it copies.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop < 50 ms at 10x)
 * - Complexity: O(N + E + b · l) where b = boxes without names, l = .arch lines of the kind that explains them
 * - Cyclomatic Complexity (CC): 9 measured (npm run measure); target <= 8, over target
 * - Branch Coverage: 100% measured (npm run measure, from lcov); target >= 90%
 * - CRAP Score: 9.0 measured (npm run measure); threshold <= 10
 * - Caching: none
 */
export function applyReasons(g, doc) {
  const source = new Map();
  for (const e of g.edges) if (!source.has(e.to)) source.set(e.to, e.from);
  for (const node of g.nodes) {
    const causes = g.causes?.get(node.id) ?? [];
    if (node.role === 'read-store' && causes.length) node.shards = shardsOf(doc, node, causes[0]);
    if (!node.sourceRefs.length) node.reasons = REASONS[roleOf(node)]({ doc, g, node, from: nodeOf(g, source.get(node.id)), causes });
  }
}
