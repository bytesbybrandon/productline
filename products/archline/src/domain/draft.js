// The draft holds facts about the imported model (spec 002 T002, spec 009 T046a): its nodes, the commands each actor sends
// and the store writes, the events of each read model, the policies and the read models each command reads. The edges a
// projection lays out are derived here, in the order the translation used to draw them, once per draft.
const derived = new WeakMap();

/**
 * The draft's edges: reads, sends, each read model's projection and query, each policy's trigger, call and writes, and the
 * entry's write to the store.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (inside every projection)
 * - Complexity: O(model) once per draft, then O(1) from the cache
 * - Cyclomatic Complexity (CC): 3 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 3.0 measured; threshold <= 10
 * - Caching: a WeakMap by draft, which is never changed once made
 */
export function edgesOf(draft) {
  if (!draft) return [];
  if (!derived.has(draft)) derived.set(draft, derive(draft));
  return derived.get(draft);
}

/**
 * The edges of one policy: its trigger, a call for each command it sends (spec 015 A8), and its append when it records events.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop < 50 ms at 10x)
 * - Complexity: O(k) where k = the commands it sends
 * - Cyclomatic Complexity (CC): 5 measured (npm run measure); target <= 8
 * - Branch Coverage: 100% measured (npm run measure, from lcov); target >= 90%
 * - CRAP Score: 5.0 measured (npm run measure); threshold <= 10
 * - Caching: none
 */
const policyEdges = ({ runner, trigger, calls, emits }) => [
  { from: '@store', to: runner, rel: 'trigger', label: trigger ?? 'schedule', ...(calls.length ? { calls } : {}) },
  ...calls.map((label) => ({ from: runner, to: '@api', rel: 'call', label })),
  ...(emits.length ? [{ from: runner, to: '@store', rel: 'append', label: 'append', events: emits, ...(trigger ? { trigger } : {}) }] : []),
];

/**
 * Derives the draft's edges in drawing order: reads, commands, projections and queries, policy edges, then other facts.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop < 50 ms at 10x)
 * - Complexity: O(model + F) where F = the draft's edge facts, one pass over each list
 * - Cyclomatic Complexity (CC): 5 measured; target <= 8
 * - Branch Coverage: 20% measured; target >= 90%, below target
 * - CRAP Score: 17.8 measured; threshold <= 10, over threshold
 * - Caching: none
 */
function derive(draft) {
  const facts = draft.edges || [];
  return [
    ...(draft.commandReads || []).flatMap(({ command, keys }) => keys.map((to) => ({ from: '@api', to, rel: 'read', label: 'read', command }))),
    ...facts.filter((e) => e.rel === 'command'),
    ...(draft.readModels || []).flatMap((r) => [
      { from: '@store', to: r.key, rel: 'project', label: 'project', events: r.events },
      { from: '@api', to: r.key, rel: 'query', label: 'query' },
    ]),
    ...(draft.policies || []).flatMap(policyEdges),
    ...facts.filter((e) => e.rel !== 'command'),
  ];
}
