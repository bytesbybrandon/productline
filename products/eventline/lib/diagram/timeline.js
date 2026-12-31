'use strict';

const Model = require('../model');
const { OUTSIDE } = require('../summary');
const { systemName } = require('./kinds');

/*
 * The timeline (#478): one column for each step, its slice's name on top, and one straight line down.
 * A step is a command, a read model, or a policy that records events itself. Steps with one @slice stand
 * side by side, where the first of them is written. Everything drawn is stated by the model.
 */

const when = (p) => (p.trigger.schedule || 'processor').replace(/^every 1 (\w+?)s?$/, 'every $1');
const events = (list) => [...new Set(list.map((e) => e.event))];
const uiOf = (x) => x.triggers.find((t) => t.type === 'ui');
const placeOf = (context) => (context && context !== OUTSIDE ? `in ${context}` : 'outside any context');
const boxOf = (ref) => Model.refBox(ref) || ref.name;
const issuerKey = (actor, command) => `${actor.toLowerCase()}\u0000${command}`;

/* Who is above a step: kind says how it is drawn, box what its box is, in the words of the event model; a read model's screen has no person (#635). */
/* The processor of the policy rules that send one command, or of one rule that records events itself. */
const processor = (model, uses) => {
  const [{ p, i }] = uses, pols = uses.map((u) => u.p);
  return { id: Model.ruleBoxId(model, p, i), kind: 'processor', box: 'policy', name: p.rules[i].worker || Model.policyLabel(p), sub: when(p), views: [...new Set(pols.flatMap((q) => q.from.map(boxOf)))], after: pols.map((q) => q.trigger.event).filter(Boolean) };
};

const reachedBy = (t) => (t ? t.name || t.route || t.type || '' : '');

/**
 * Who starts a command no policy sends: a screen, or a person or system without one.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(t + a) where t = triggers of one command, a = declared actors (derived by reading the code)
 * - Cyclomatic Complexity (CC): 8 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 8.0 measured; threshold <= 10
 * - Caching: none
 */
function starter(model, cmd) {
  const ui = uiOf(cmd), kind = model.actorKind(cmd.actor), id = Model.senderBoxId(model, cmd), box = kind === 'external' ? 'external' : 'actor';
  if (ui || (kind === 'actor' && !cmd.triggers.length)) return { id, kind: 'screen', box, name: cmd.actor, screen: ui && ui.name, part: ui && ui.part, fields: cmd.paramDefs.map((p) => p.name) };
  return { id, kind: 'system', box, name: cmd.actor, sub: { external: 'outside system', service: 'service' }[kind] || reachedBy(cmd.triggers[0]) };
}

/**
 * What a processor's command says under its name when its own statement is not in this picture, or has another issuer.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(k) where k = statements of one command (derived by reading the code)
 * - Cyclomatic Complexity (CC): 7 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 7.0 measured; threshold <= 10
 * - Caching: none
 */
function statedElsewhere({ command }, context) {
  const els = (command.target && command.target.els) || [];
  if (!els.length) return { note: command.matches && command.matches.length ? 'stated in several contexts' : 'not modeled', dashed: true };
  const here = els.find((c) => !context || c.context === context);
  return here ? { note: `also started by ${here.actor}` } : { note: placeOf(els[0].context), dashed: true };
}

const planned = (x) => ('planned' in x.annotations ? { note: 'planned', dashed: true } : {});

/* The policy rules that send a command, by sender and command, and the steps of the rules that record events themselves. */
function ruleSteps(model, here) {
  const sent = new Map(), steps = [];
  for (const p of model.policies) {
    p.rules.forEach((r, i) => {
      if (r.command) { const key = issuerKey(r.worker, boxOf(r.command)); sent.set(key, [...(sent.get(key) || []), { p, i }]); }
      else if (here(p)) steps.push({ kind: 'policy', name: null, el: p, who: processor(model, [{ p, i }]), events: events(r.emits) });
    });
  }
  return { sent, steps };
}

/* A command's step. Its issuer is a processor when a policy sends it in that name. */
function commandStep(model, c, sent) {
  const name = Model.box(model, 'command', c), key = issuerKey(c.actor, name), uses = sent.get(key);
  return { key, step: { kind: 'command', id: `cmd:${name}`, name, label: Model.signature(name, c), el: c, who: uses ? processor(model, uses) : starter(model, c), events: events(Model.recordings(c).flatMap((b) => b.emits)), ...planned(c) } };
}

function viewStep(model, v) {
  const ui = uiOf(v), name = Model.box(model, 'view', v);
  return { kind: 'view', id: `view:${name}`, name, label: Model.signature(name, v), el: v, who: ui ? { id: `screen:${name}`, kind: 'screen', box: 'screen', name: '', screen: ui.name } : null, events: [], sources: [...new Set(v.sources.map((s) => s.name))], ...planned(v) };
}

/* The step of a processor that sends a command stated for another issuer, in another context, or nowhere. */
function sentStep(model, uses, context) {
  const [{ p, i }] = uses, { command } = p.rules[i], name = boxOf(command), stated = command.target && command.target.els[0];
  return { kind: 'command', id: `cmd:${name}`, name, label: stated ? Model.signature(name, stated) : name, el: p, who: processor(model, uses), events: [], ...statedElsewhere(p.rules[i], context) };
}

/**
 * The steps of the model, or of one context, in the order they are written.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(c + v + p·r + s log s) where c = commands, v = read models, p·r = policy rules, s = steps (derived by reading the code)
 * - Cyclomatic Complexity (CC): 4 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 4.0 measured; threshold <= 10
 * - Caching: none
 */
function stepsOf(model, context) {
  const here = (x) => !context || x.context === context;
  const { sent, steps } = ruleSteps(model, here);
  const commands = model.commands.filter(here).map((c) => commandStep(model, c, sent));
  for (const { key, step } of commands) { sent.delete(key); steps.push(step); }
  for (const uses of sent.values()) {
    const own = uses.filter((u) => here(u.p));
    if (own.length) steps.push(sentStep(model, own, context));
  }
  steps.push(...model.views.filter(here).map((v) => viewStep(model, v)));
  return steps.sort((a, b) => a.el.line - b.el.line);
}

/**
 * Steps that name one slice stand together, where the first of them is written; any other step stands alone.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(s) where s = steps (derived by reading the code)
 * - Cyclomatic Complexity (CC): 7 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 7.0 measured; threshold <= 10
 * - Caching: none
 */
function slicesOf(steps) {
  const slices = [], named = new Map();
  for (const s of steps) {
    const slice = Model.sliceOf(s.el.annotations);
    if (slice && named.has(slice)) { named.get(slice).steps.push(s); continue; }
    const g = { named: !!slice, name: slice || s.name || s.who.name, steps: [s] };
    if (slice) named.set(slice, g);
    slices.push(g);
  }
  return slices;
}

const readBy = (s) => [...(s.sources || []), ...((s.who && s.who.after) || [])];

/* An event the picture reads and does not record stands under the first step that reads it, below what that step records. */
function placeOutside(model, steps) {
  const known = new Set(steps.flatMap((s) => s.events));
  for (const s of steps) {
    s.outside = [];
    for (const name of readBy(s)) {
      if (known.has(name)) continue;
      known.add(name);
      const by = [...new Set(model.events.get(name).emittedBy.map((x) => placeOf(x.context)))];
      s.outside.push({ name, note: by.length ? `recorded ${by.join(', ')}` : 'nothing here records it' });
    }
  }
}

/* A read model a processor reads and the picture does not draw is named under the processor. */
function nameMissingReads(model, steps) {
  const drawn = new Set(steps.filter((s) => s.kind === 'view').map((s) => s.name));
  const contextOf = new Map(model.views.map((v) => [Model.box(model, 'view', v), v.context]));
  for (const { who } of steps) {
    const missing = ((who && who.views) || []).filter((v) => !drawn.has(v));
    if (missing.length) who.sub = `reads ${missing.map((v) => `${v} ${contextOf.has(v) ? placeOf(contextOf.get(v)) : '(not modeled)'}`).join(', ')}`;
  }
}

/* The boxes of a step, as the links between diagrams see them. */
const eventNode = (name) => ({ id: `evt:${name}`, label: name, kind: 'event' });
const nodesOf = ({ who, name, id, kind, events: recorded, outside }) => [
  ...(who ? [{ id: who.id, label: who.name || who.screen || '', kind: who.box }] : []),
  ...(name ? [{ id, label: name, kind }] : []), ...recorded.map(eventNode), ...outside.map((e) => eventNode(e.name)),
];

/**
 * The model as steps, grouped by slice; with opts.context, that context's steps. nodes lists the boxes, for the links.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(m + s log s) where m = model size, s = steps (derived by reading the code)
 * - Cyclomatic Complexity (CC): 4 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 4.0 measured; threshold <= 10
 * - Caching: none
 */
function buildTimeline(model, opts = {}) {
  const slices = slicesOf(stepsOf(model, opts.context));
  const steps = slices.flatMap((g) => g.steps);
  placeOutside(model, steps);
  nameMissingReads(model, steps);
  return { title: systemName(model, opts), context: opts.context || null, slices, steps, nodes: steps.flatMap(nodesOf) };
}

module.exports = { buildTimeline };
