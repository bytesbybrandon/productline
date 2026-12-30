// What runs each piece: containers (instances you count) or functions (they scale from zero on their own). The
// topology sets the default, functions for serverless, and the document's `run` lines make exceptions.
import { NOT_MODELED, apis, byRole, isMicro, nodeOf, replaceGraph } from './graph.js';

const STORE_ROLES = ['store', 'dedicated-store'];

export const RUNTIMES = ['containers', 'functions'];
export const MAX_CONCURRENCY = 10000;
/**
 * The runtime a topology implies: functions for serverless, containers otherwise.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop < 50 ms at 10x)
 * - Complexity: O(1)
 * - Cyclomatic Complexity (CC): 2 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 2.0 measured; threshold <= 10
 * - Caching: none
 */
export const defaultRuntime = (topology) => (topology === 'serverless' ? 'functions' : 'containers');

const CORE = 'b:svc-core';
/**
 * How `run` lines name a node: the API, the Core Service, a unit (og:<id>), or a service or worker by name.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop < 50 ms at 10x)
 * - Complexity: O(1)
 * - Cyclomatic Complexity (CC): 3 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 3.0 measured; threshold <= 10
 * - Caching: none
 */
export const computeKey = (id) => (id === CORE ? 'core' : id.startsWith('b:api') ? 'api' : id.replace(/^el:(microservice|worker):/, ''));

/**
 * The nodes whose runtime can be chosen: each microservice or the first API, then the workers.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop < 50 ms at 10x)
 * - Complexity: O(N), filters over the nodes
 * - Cyclomatic Complexity (CC): 2 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 2.0 measured; threshold <= 10
 * - Caching: none
 */
const runnable = (g) => [...(isMicro(g) ? byRole(g, 'microservice') : apis(g).slice(0, 1)), ...byRole(g, 'worker')];

/**
 * Marks what runs on functions, before anything is sized, so scaling rules leave those nodes alone.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop < 50 ms at 10x)
 * - Complexity: O(N), one pass over runnable(g)
 * - Cyclomatic Complexity (CC): 10 measured; target <= 8, over target
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 10.0 measured; threshold <= 10
 * - Caching: none
 */
export function applyCompute(g, compute) {
  for (const n of runnable(g)) {
    // A unit's run line applies to each member without one of its own (spec 009 B3).
    const run = compute[computeKey(n.id)] ?? (n.unit && compute[n.unit]);
    n.compute = run?.on ?? defaultRuntime(g.topology);
    if (n.compute !== 'functions') continue;
    n.max = run?.max ?? null;
    if (n.baseLabel) { n.label = n.baseLabel; n.instances = 1; }
  }
}

/**
 * Everything whose runtime can be chosen, for the Services tab.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop < 50 ms at 10x)
 * - Complexity: O(N), one pass over runnable(g)
 * - Cyclomatic Complexity (CC): 1 measured, its callbacks at most 10; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 1.0 measured; threshold <= 10
 * - Caching: none
 */
export const computeList = (g) => runnable(g).map((n) => ({
  id: n.id,
  key: computeKey(n.id),
  name: n.role === 'api' ? 'API' : n.short ?? n.label,
  type: n.role === 'microservice' ? 'service' : n.role,
  on: n.compute,
  max: n.max ?? null,
  instances: n.instances ?? 1,
  fixed: Boolean(n.fixed),
  scalable: n.role === 'microservice' && n.id !== CORE,
  ceiling: n.ceiling ?? n.instances ?? 1,
  load: n.load ?? null,
}));

/**
 * The concurrency ceiling of a function as label text, empty without one.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop < 50 ms at 10x)
 * - Complexity: O(1)
 * - Cyclomatic Complexity (CC): 2 measured; target <= 8
 * - Branch Coverage: 50% measured; target >= 90%, below target
 * - CRAP Score: 2.5 measured; threshold <= 10
 * - Caching: none
 */
const limit = (n) => (n.max ? ` ≤${n.max}` : '');
/**
 * A load as label text after a separator, empty without one.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop < 50 ms at 10x)
 * - Complexity: O(1)
 * - Cyclomatic Complexity (CC): 2 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 2.0 measured; threshold <= 10
 * - Caching: none
 */
const loadOf = (text) => (text ? ` · ${text}` : '');

/**
 * The function that answers the queries of a service. It stands for its read models and, as the other functions do, for
 * the service.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop < 50 ms at 10x)
 * - Complexity: O(q + r) where q = its read models, r = refs of the service
 * - Cyclomatic Complexity (CC): 1 measured (npm run measure); target <= 8
 * - Branch Coverage: 100% measured (npm run measure, from lcov); target >= 90%
 * - CRAP Score: 1.0 measured (npm run measure); threshold <= 10
 * - Caching: nodeOf reads the graph's node index
 */
function queriesFunction(g, n, shared) {
  const answers = g.answers.get(n.id);
  const names = answers.keys.map((k) => nodeOf(g, k).label);
  return {
    id: `${n.id}/fn/@queries`, role: 'function', kind: 'function', label: `${n.short} queries`, service: n.short, detail: `${n.short} function${limit(n)}${loadOf(answers.load)}`,
    sourceRefs: [...new Set([...names, ...shared])], answers: names,
  };
}

/**
 * Who sends and who takes a `read` or `query` arrow of split services (#543): a command's function sends only its own
 * reads, and the queries function sends and takes the rest.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop < 50 ms at 10x)
 * - Complexity: O(E + R) to group, R = reads of commands; then O(f · r) per read, f = functions of the service, r = read models behind it
 * - Cyclomatic Complexity (CC): 1 measured (npm run measure), its callbacks at most 9; target <= 8, senders over target
 * - Branch Coverage: 100% measured (npm run measure, from lcov); target >= 90%
 * - CRAP Score: 9.0 measured at most (npm run measure); threshold <= 10
 * - Caching: none
 */
function readingSides(g, split, queries, commandReads) {
  const group = (pairs) => pairs.reduce((m, [k, v]) => m.set(k, (m.get(k) ?? new Set()).add(v)), new Map());
  const readers = group(commandReads.flatMap((r) => r.keys.map((k) => [k, r.command])));
  // The read models each service reads, for itself or for another service.
  const through = group(g.edges.filter((e) => e.label === 'read').map((e) => [e.from, e.to]));
  const senders = (e) => {
    const fns = split.get(e.from);
    const own = queries.get(e.from);
    if (e.label === 'query') return own && !STORE_ROLES.includes(nodeOf(g, e.to).role) ? [own] : [];
    if (e.label !== 'read') return [];
    const reading = [...(through.get(e.to) ?? [e.to])].map((k) => readers.get(k) ?? new Set());
    const mine = fns.filter((f) => reading.some((commands) => commands.has(f.label)));
    // A command of another service reads through this one, so more commands read it than this service has.
    return own && readers.get(e.to)?.size > mine.length ? [...mine, own] : mine;
  };
  const takers = (e) => (['read', 'query'].includes(e.label) && queries.has(e.to) ? [queries.get(e.to)] : []);
  return { senders, takers };
}

/**
 * Draws functions: a service becomes one function per command and one for its queries; a worker, the API or a service
 * without commands becomes a single function. Last step, so every rule before it still sees one node per service.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop < 50 ms at 10x)
 * - Complexity: O(N · r · c + E · f²) where r = refs per node, c = commands per service, f = functions per split service
 * - Cyclomatic Complexity (CC): 25 measured (npm run measure), its callbacks at most 10; target <= 8, over target
 * - Branch Coverage: 97% measured (npm run measure, from lcov); target >= 90%
 * - CRAP Score: 25.0 measured (npm run measure); threshold <= 10, over threshold
 * - Caching: none
 */
export function expandFunctions(g, commandEvents = {}, commandReads = []) {
  const split = new Map();
  const queries = new Map();
  const nodes = g.nodes.flatMap((n) => {
    if (n.role === 'burst-worker' && g.topology === 'serverless') return [{ ...n, kind: 'function' }];
    if (n.compute !== 'functions') return [n];
    const commands = n.role === 'microservice' ? n.commands || [] : [];
    if (!commands.length) return [{ ...n, kind: 'function', label: n.role === 'api' ? 'API Function' : n.label.replace(/ Service$/, ' Function'), detail: `function${limit(n)}${loadOf(n.load)}` }];
    // Each function also stands for its service, so tracing the service finds all of them.
    const shared = n.sourceRefs.filter((r) => !commands.includes(r));
    const fns = commands.map((c) => ({
      id: `${n.id}/fn/${c}`, role: 'function', kind: 'function', label: c, service: n.short, detail: n.unwritten?.includes(c) ? NOT_MODELED : `${n.short} function${limit(n)}${loadOf(n.commandLoads?.[c])}`, sourceRefs: [c, ...shared],
      ...(n.unwritten?.includes(c) ? { unwritten: [c] } : {}),
    }));
    split.set(n.id, fns);
    if (!g.answers?.has(n.id)) return fns;
    queries.set(n.id, queriesFunction(g, n, shared));
    return [...fns, queries.get(n.id)];
  });
  if (!split.size) { replaceGraph(g, nodes, g.edges); return g; }

  // from>to -> labels, so a function has one edge to each neighbour. It is a pull only when everything it carries is.
  const edges = new Map();
  const add = (from, to, label, pull) => {
    const ex = edges.get(`${from}>${to}`);
    edges.set(`${from}>${to}`, { from, to, labels: new Set([...(ex?.labels ?? []), label]), pull: (ex?.pull ?? true) && Boolean(pull) });
  };
  const kept = [];
  const entry = new Set(apis(g).map((a) => a.id));
  // The commands the gateway sends each service, so the function of a command nobody outside sends gets no arrow (spec 015 A13).
  const routes = new Map();
  for (const e of g.edges) if (split.has(e.to) && entry.has(e.from) && !e.calls) routes.set(e.to, [...(routes.get(e.to) ?? []), ...e.label.split(', ')]);
  const data = new Set(nodes.filter((n) => STORE_ROLES.includes(n.role)).map((n) => n.id));
  const { senders, takers } = readingSides(g, split, queries, commandReads);
  for (const e of g.edges) {
    const from = split.get(e.from);
    const to = split.get(e.to);
    if (!from && !to) { kept.push(e); continue; }
    // An event leaves only from the functions that record it, and a queue is filled only by the commands it buffers.
    // A store is used only by the functions of commands that record events (spec 015 A7).
    const recorders = (from ?? []).filter((f) => (data.has(e.to) ? commandEvents[f.label]?.length : e.calls?.includes(f.label) || commandEvents[f.label]?.includes(e.label)));
    // Anything else leaves from every function of a command the model writes out, or from all when it writes none.
    const written = (from ?? []).filter((f) => !f.unwritten);
    const sources = !from ? [e.from] : [senders(e), recorders, written, from].find((fs) => fs.length).map((f) => f.id);
    if (!to) { for (const s of sources) add(s, e.to, e.label, e.pull); continue; }
    // The gateway routes each command to its function; a worker or an event reaches the function of its command.
    const routed = entry.has(e.from) && !e.calls;
    const called = to.filter((f) => (routed ? ['route', f.label].some((r) => routes.get(e.to).includes(r)) : f.label === e.label || e.calls?.includes(f.label)));
    const answering = takers(e);
    for (const f of answering) for (const s of sources) add(s, f.id, e.label, e.pull);
    for (const f of [called, answering].some((fs) => fs.length) ? called : to) for (const s of sources) add(s, f.id, routed && called.length ? f.label : e.label, e.pull);
  }
  replaceGraph(g, nodes, [...kept, ...[...edges.values()].map(({ from, to, labels, pull }) => {
    const label = [...labels].join(', ');
    return { id: `${from}>${to}:${label}`, from, to, label, ...(pull ? { pull: true } : {}) };
  })]);
  return g;
}
