'use strict';

const { nearest } = require('@productline/kernel/nearest');

/* The team that owns a service, or '' when it has none; a bare `team` or an empty `team:` is none. */
function serviceTeam(service) {
  const t = service.attributes.team;
  return typeof t === 'string' ? t.trim() : '';
}

/* A service's kind as written, or '' when it is missing, bare or empty; whether it is allowed is the caller's question. */
function serviceKind(service) {
  const k = service.attributes.kind;
  return typeof k === 'string' ? k.trim() : '';
}

/* ---------- contexts (spec 072): the overview of a model by context, shared by both browser bundles ---------- */

/* The pseudo-context of statements written in no context, in a model that has contexts; no context can have this name. */
const OUTSIDE = '(outside any context)';

/**
 * Context names, each once, in the order of its first block (#072: a context written again is the same context).
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(k) where k = context blocks (derived by reading the code)
 * - Cyclomatic Complexity (CC): 1 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 1.0 measured; threshold <= 10
 * - Caching: none
 */
const contextNames = (model) => [...new Set(model.contexts.map((c) => c.name))];

/**
 * One context's attributes over all its blocks: the first description written, the first role that is not core
 * (the parser gives a block with no role core), and every block's publishes.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(k + P) where k = context blocks, P = publishes entries (derived by reading the code)
 * - Cyclomatic Complexity (CC): 3 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 3.0 measured; threshold <= 10
 * - Caching: none
 */
function contextInfo(model, name) {
  const blocks = model.contexts.filter((c) => c.name === name);
  const told = blocks.find((c) => c.description);
  const role = blocks.find((c) => c.role && c.role !== 'core');
  return { description: told ? told.description : '', role: role ? role.role : 'core', publishes: [...new Set(blocks.flatMap((c) => c.publishes))] };
}

/* Where a statement belongs: its context, OUTSIDE when it has none. */
const placeOf = (x) => x.context || OUTSIDE;

/**
 * The ties between contexts: for each event in index order, every context that records it to every context that uses it,
 * with OUTSIDE for a statement in no context; { from, to, events } per ordered pair, in the order first seen, which is the
 * context map's arrow order.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(e·u·w) where e = events, u and w = recording and using contexts per event (derived by reading the code)
 * - Cyclomatic Complexity (CC): 7 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 7.0 measured; threshold <= 10
 * - Caching: none
 */
function contextTies(model) {
  const ties = new Map();
  if (!model.contexts.length) return [];
  for (const ev of model.events.values()) {
    const users = new Set(ev.consumedBy.map(placeOf));
    for (const from of new Set(ev.emittedBy.map(placeOf))) {
      for (const to of users) {
        if (from === to) continue;
        const key = `${from}>${to}`;
        (ties.get(key) || ties.set(key, { from, to, events: [] }).get(key)).events.push(ev.name);
      }
    }
  }
  return [...ties.values()];
}

/* An Error with a code, as render throws for a diagram it cannot draw. */
const failure = (code, message) => Object.assign(new Error(message), { code });

/**
 * Stops a diagram of one context that cannot be drawn (#072 FR-005, FR-010): links with a context, a model without
 * contexts, or a name that is not one of its contexts, matched exactly, with the nearest name as a suggestion.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(k·n²) for nearest over k context names of length n, only when the name is unknown; O(k) otherwise (derived by reading the code)
 * - Cyclomatic Complexity (CC): 7 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 7.0 measured; threshold <= 10
 * - Caching: none
 */
function checkContext(model, opts = {}) {
  const name = opts.context;
  if (!name) return;
  if (opts.links) throw failure('CONTEXT_LINKS', '--links cannot be used with --context yet');
  const names = contextNames(model);
  if (!names.length) throw failure('NO_CONTEXTS', 'this model has no contexts; wrap statements in context Name { ... } to draw one');
  if (names.includes(name)) return;
  const near = nearest(name, names);
  throw failure('UNKNOWN_CONTEXT', `${name} is not a context of this model; ${near ? `did you mean ${near}? Its` : 'its'} contexts are ${names.join(', ')}`);
}

module.exports = { serviceTeam, serviceKind, OUTSIDE, contextNames, contextInfo, placeOf, contextTies, checkContext };
