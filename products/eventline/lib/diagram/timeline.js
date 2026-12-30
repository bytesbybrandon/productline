'use strict';

const Model = require('../model');
const { OUTSIDE } = require('../summary');

/*
 * The timeline (#478): one column for each step, its slice's name on top, and one straight line down.
 * A step is a command, a read model, or a policy that records events itself. Steps with one @slice stand
 * side by side, where the first of them is written. Everything drawn is stated by the model.
 */

const nameOf = (a) => { const s = [].concat((a && a.slice) || [])[0]; return s ? (typeof s === 'string' ? s : (s._ || [])[0]) || null : null; };
const when = (p) => (p.trigger.schedule || 'processor').replace(/^every 1 (\w+?)s?$/, 'every $1');
const events = (list) => [...new Set(list.map((e) => e.event))];
const uiOf = (x) => x.triggers.find((t) => t.type === 'ui');
const placeOf = (context) => (context && context !== OUTSIDE ? `in ${context}` : 'outside any context');
const issuerKey = (actor, command) => `${actor.toLowerCase()}\u0000${command}`;

/* The processor of the policy rules that send one command, or of one rule that records events itself. */
const processor = (model, uses) => {
  const [{ p, i }] = uses, pols = uses.map((u) => u.p);
  return { id: Model.ruleBoxId(model, p, i), kind: 'processor', name: p.rules[i].worker || Model.policyLabel(p), sub: when(p), views: [...new Set(pols.flatMap((q) => q.from.map((f) => Model.refBox(f) || f.name)))], after: pols.map((q) => q.trigger.event).filter(Boolean) };
};

/* Who starts a command no policy sends: a screen, or a person or system without one. */
function starter(model, cmd) {
  const ui = uiOf(cmd), kind = model.actorKind(cmd.actor), id = Model.senderBoxId(model, cmd);
  if (ui || (kind === 'actor' && !cmd.triggers.length)) return { id, kind: 'screen', name: cmd.actor, screen: ui && ui.name, part: ui && ui.part, fields: cmd.paramDefs.map((p) => p.name) };
  const [t] = cmd.triggers;
  return { id, kind: 'system', name: cmd.actor, sub: kind === 'external' ? 'outside system' : kind === 'service' ? 'service' : t ? t.name || t.route || t.type : '' };
}

/* What a processor's command says under its name when its own statement is not in this picture, or has another issuer. */
function statedElsewhere({ command }, context) {
  const els = (command.target && command.target.els) || [];
  if (!els.length) return { note: command.matches && command.matches.length ? 'stated in several contexts' : 'not modeled', dashed: true };
  const here = els.find((c) => !context || c.context === context);
  return here ? { note: `also started by ${here.actor}` } : { note: placeOf(els[0].context), dashed: true };
}

/* The steps of the model, or of one context, in the order they are written. */
function stepsOf(model, context) {
  const here = (x) => !context || x.context === context;
  const box = (kind, x) => Model.box(model, kind, x);
  const sent = new Map(), steps = [];
  for (const p of model.policies) {
    p.rules.forEach((r, i) => {
      if (r.command) { const key = issuerKey(r.worker || '', Model.refBox(r.command) || r.command.name); sent.set(key, [...(sent.get(key) || []), { p, i }]); }
      else if (here(p)) steps.push({ kind: 'policy', name: null, el: p, who: processor(model, [{ p, i }]), events: events(r.emits) });
    });
  }
  for (const c of model.commands.filter(here)) {
    const name = box('command', c), key = issuerKey(c.actor, name), uses = sent.get(key);
    steps.push({ kind: 'command', id: `cmd:${name}`, name, el: c, who: uses ? processor(model, uses) : starter(model, c), events: events(Model.recordings(c).flatMap((b) => b.emits)), ...('planned' in c.annotations ? { note: 'planned', dashed: true } : {}) });
    if (uses) uses.drawn = true;
  }
  for (const uses of sent.values()) {
    const own = uses.filter((u) => here(u.p));
    if (uses.drawn || !own.length) continue;
    const { p, i } = own[0], ref = p.rules[i].command, name = Model.refBox(ref) || ref.name;
    steps.push({ kind: 'command', id: `cmd:${name}`, name, el: p, who: processor(model, own), events: [], ...statedElsewhere(p.rules[i], context) });
  }
  for (const v of model.views.filter(here)) {
    const ui = uiOf(v), name = box('view', v);
    steps.push({ kind: 'view', id: `view:${name}`, name, el: v, who: ui ? { id: `screen:${name}`, kind: 'screen', name: '', screen: ui.name } : null, events: [], sources: [...new Set(v.sources.map((s) => s.name))], ...('planned' in v.annotations ? { note: 'planned', dashed: true } : {}) });
  }
  return steps.sort((a, b) => a.el.line - b.el.line);
}

/* Steps that name one slice stand together, where the first of them is written; any other step stands alone. */
function slicesOf(steps) {
  const slices = [], named = new Map();
  for (const s of steps) {
    const slice = nameOf(s.el.annotations);
    if (slice && named.has(slice)) { named.get(slice).steps.push(s); continue; }
    const g = { named: !!slice, name: slice || s.name || s.who.name, steps: [s] };
    if (slice) named.set(slice, g);
    slices.push(g);
  }
  return slices;
}

/* An event the picture reads and does not record stands under the first step that reads it, below what that step records. */
function placeOutside(model, steps) {
  const known = new Set(steps.flatMap((s) => s.events));
  for (const s of steps) {
    s.outside = [];
    for (const name of [...(s.sources || []), ...((s.who && s.who.after) || [])]) {
      if (known.has(name)) continue;
      known.add(name);
      const by = [...new Set(((model.events.get(name) || {}).emittedBy || []).map((x) => placeOf(x.context)))];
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

/* The model as steps, grouped by slice; with opts.context, that context's steps. nodes lists the boxes, for the links. */
function buildTimeline(model, opts = {}) {
  const slices = slicesOf(stepsOf(model, opts.context));
  const steps = slices.flatMap((g) => g.steps);
  placeOutside(model, steps);
  nameMissingReads(model, steps);
  const event = (name) => ({ id: `evt:${name}`, label: name, kind: 'event' });
  const nodes = steps.flatMap((s) => [
    ...(s.who ? [{ id: s.who.id, label: s.who.name || s.who.screen || '', kind: s.who.kind === 'processor' ? 'policy' : 'actor' }] : []),
    ...(s.name ? [{ id: s.id, label: s.name, kind: s.kind }] : []), ...s.events.map(event), ...s.outside.map((e) => event(e.name))]);
  return { title: model.system ? model.system.name : 'Model', context: opts.context || null, slices, steps, nodes };
}

module.exports = { buildTimeline };
