'use strict';

/* The overview of a model for the command line and the npm package: counts, the system as text, and which context a name is in.
 * No page uses it, so scripts/build-site.js leaves it out of site/eventline.js (#631). What a diagram or a check needs goes in summary.js. */
const { scalar } = require('./output');
const Model = require('./model');
const scopes = require('./scopes');
const { OUTSIDE, contextNames, contextInfo, placeOf, contextTies } = require('./summary');

/* The overview shown by the home page and by `parse`. One place, so the counts agree. */
/**
 * Counts per statement kind.
 *
 * # Performance & Risk Budget
 * - Tier: P1 (< 300 ms)
 * - Complexity: O(1) (derived by reading the code)
 * - Cyclomatic Complexity (CC): 2 measured; target <= 12
 * - Branch Coverage: 100% measured; target >= 80%
 * - CRAP Score: 2.0 measured; threshold <= 15
 * - Caching: none
 */
function summarize(model) {
  return {
    system: model.system ? model.system.name : null,
    counts: {
      actors: model.actors.length,
      contexts: contextNames(model).length,
      services: (model.services || []).length,
      commands: model.commands.length,
      events: model.events.size,
      views: model.views.length,
      boundaries: model.boundaries.length,
      policies: model.policies.length
    }
  };
}

/**
 * The system block as text lines.
 *
 * # Performance & Risk Budget
 * - Tier: P1 (< 300 ms)
 * - Complexity: O(x + d + k) where x = externals, d = data classifications, k = constraints (derived by reading the code)
 * - Cyclomatic Complexity (CC): 5 derived by reading the code; target <= 12
 * - Branch Coverage: 75% measured; target >= 80%
 * - CRAP Score: 5.4 derived; threshold <= 15
 * - Caching: none
 */
function systemLines(model) {
  const s = model.system;
  if (!s) return [];
  const lines = ['system:', `  name: ${scalar(s.name)}`];
  if (s.externals.length) lines.push(`  external: ${scalar(s.externals.map((e) => (e.role ? `${e.name} (${e.role})` : e.name)).join(', '))}`);
  if (s.dataClassification.length) lines.push(`  data-classification: ${scalar(s.dataClassification.join(', '))}`);
  if (s.constraints.length) lines.push(`  constraints[${s.constraints.length}]:`, ...s.constraints.map((c) => `    - ${scalar(c)}`)); // a list: one key per constraint would repeat it
  return lines;
}

/**
 * The counts as text lines.
 *
 * # Performance & Risk Budget
 * - Tier: P1 (< 300 ms)
 * - Complexity: O(1) (derived by reading the code)
 * - Cyclomatic Complexity (CC): 1 measured; target <= 12
 * - Branch Coverage: 100% measured; target >= 80%
 * - CRAP Score: 1.0 measured; threshold <= 15
 * - Caching: none
 */
function countLines(model) {
  const { counts } = summarize(model);
  const rows = Object.entries(counts);
  return ['counts:', ...rows.map(([k, v]) => `  ${k}: ${v}`)];
}

/* A service's other attributes as one cell: key: value pairs in order, a bare attribute as key: true; team and kind have their own columns. */
function serviceAttributes(service) {
  return Object.entries(service.attributes).filter(([k]) => k !== 'team' && k !== 'kind').map(([k, v]) => `${k}: ${v}`).join(', ');
}

/**
 * Each recorded event's first recording statement, commands and policies alike, by line (a folder model numbers its lines
 * across its files in file order): event name -> { line, context }. emittedBy entries carry no line, so this reads the statements.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(c·β·m + p·r·m) where β = branches, m = events per branch or rule, r = rules per policy (derived by reading the code)
 * - Cyclomatic Complexity (CC): 7 measured; target <= 8
 * - Branch Coverage: 83.3% measured; target >= 90%, under target
 * - CRAP Score: 7.2 measured; threshold <= 10
 * - Caching: none; callers build it once per call
 */
function recordLines(model) {
  const out = new Map();
  const note = (event, x) => { const was = out.get(event); if (!was || x.line < was.line) out.set(event, { line: x.line, context: placeOf(x) }); };
  for (const cmd of model.commands) for (const br of Model.recordings(cmd)) for (const em of br.emits) note(em.event, cmd);
  for (const pol of model.policies) for (const rule of pol.rules) for (const em of rule.emits) note(em.event, pol);
  return out;
}

/**
 * An event's one context: where it is first recorded, else, while nothing records it, where it is declared; '' when neither.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(1) given recordLines (derived by reading the code)
 * - Cyclomatic Complexity (CC): 3 measured; target <= 8
 * - Branch Coverage: 75% measured; target >= 90%, under target
 * - CRAP Score: 3.1 measured; threshold <= 10
 * - Caching: none
 */
function eventContext(event, records) {
  const rec = records.get(event.name);
  if (rec) return rec.context;
  return event.declared ? placeOf(event.declared) : '';
}

/**
 * The context a worker belongs to: its declaring context, else that of the first policy by line that runs it; null when no statement names it.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(w + p·r) where w = workers, p·r = policy rules (derived by reading the code)
 * - Cyclomatic Complexity (CC): 3 measured; target <= 8
 * - Branch Coverage: 75% measured; target >= 90%, under target
 * - CRAP Score: 3.1 measured; threshold <= 10
 * - Caching: none
 */
function workerContext(model, name) {
  const declared = model.workers.find((w) => w.name === name);
  if (declared) return placeOf(declared);
  const runs = model.policies.filter((p) => p.rules.some((r) => r.worker === name)).sort((a, b) => a.line - b.line)[0];
  return runs ? placeOf(runs) : null;
}

/**
 * The context of a name, as deps resolves it (#072 FR-012): a read model, command, boundary or named policy (bare or
 * Context.Name) by its scope, an event by eventContext, a worker by workerContext; '' with no contexts, for an ambiguous
 * bare name, or for a name that means nothing.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(c·β·m + p·r·m + w) for an event or worker; O(k) for an element (derived by reading the code)
 * - Cyclomatic Complexity (CC): 7 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 7.0 measured; threshold <= 10
 * - Caching: none
 */
function contextOf(model, name) {
  if (!model.contexts.length) return '';
  const hit = scopes.find(model.scopes, new Set(contextNames(model)), ['view', 'command', 'boundary', 'policy'], name, null);
  if (hit.target || hit.matches) return hit.target ? placeOf(hit.target) : '';
  const event = model.events.get(name);
  if (event) return eventContext(event, recordLines(model));
  return workerContext(model, name) || '';
}

/**
 * The overview of a model's contexts (#072 FR-009): one row per context name in first-block order, and a last row for
 * what is in no context when there is some; each with its counts and the contexts it uses events from and that use its events.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(k·(c + v) + e + c·β·m + p·r·m + T·k) where k = context names, T = ties (derived by reading the code)
 * - Cyclomatic Complexity (CC): 5 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 5.0 measured; threshold <= 10
 * - Caching: none
 */
function contexts(model) {
  const names = contextNames(model);
  if ([...model.commands, ...model.views, ...model.policies].some((x) => !x.context) && names.length) names.push(OUTSIDE);
  const records = recordLines(model);
  const events = [...model.events.values()].map((e) => eventContext(e, records));
  const rows = names.map((name) => {
    const info = name === OUTSIDE ? { description: '', role: '' } : contextInfo(model, name);
    const own = (list) => list.filter((x) => placeOf(x) === name);
    return { name, role: info.role, description: info.description, commands: new Set(own(model.commands).map((c) => c.name)).size, readmodels: own(model.views).length, events: events.filter((c) => c === name).length, uses: [], usedBy: [] };
  });
  const row = new Map(rows.map((r) => [r.name, r]));
  for (const t of contextTies(model)) { row.get(t.to).uses.push(t.from); row.get(t.from).usedBy.push(t.to); }
  const order = (list) => [...new Set(list)].sort((a, b) => names.indexOf(a) - names.indexOf(b));
  for (const r of rows) { r.uses = order(r.uses); r.usedBy = order(r.usedBy); }
  return rows;
}

/**
 * A large model, which opens on its contexts (#072 FR-011): at least two context names and more than 60 names in all,
 * counting commands, read models, events, named policies and workers once each.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(c + v + e + p·r + w) (derived by reading the code)
 * - Cyclomatic Complexity (CC): 2 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 2.0 measured; threshold <= 10
 * - Caching: none
 */
function largeModel(model) {
  const names = new Set([
    ...model.commands.map((c) => `command:${Model.box(model, 'command', c)}`),
    ...model.views.map((v) => `view:${Model.box(model, 'view', v)}`),
    ...[...model.events.keys()].map((e) => `event:${e}`),
    ...model.policies.filter((p) => p.name).map((p) => `policy:${Model.box(model, 'policy', p)}`),
    ...[...model.workers.map((w) => w.name), ...Model.runWorkers(model)].map((w) => `worker:${w}`),
  ]);
  return contextNames(model).length >= 2 && names.size > 60;
}

module.exports = { summarize, systemLines, countLines, serviceAttributes, contextOf, contexts, largeModel };
