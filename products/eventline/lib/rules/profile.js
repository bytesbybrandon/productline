'use strict';

/*
 * The rules that come with a profile, plus the one core rule that needs real parsing (timers).
 * Each rule is a function from a model to [{ severity, rule, message, line }]. The catalogue says
 * what each one means; a test checks the two agree.
 */

const Model = require('../model');
const { splitTop } = require('../parser');
const { BY_ID } = require('./catalogue');
const { idCoverage } = require('./ids');
const { ANNOTATION_TABLE } = require('../keywords');
const { acceptRule, canAccept } = require('@productline/kernel/diagnostics');
const { nearest } = require('@productline/kernel/nearest');

const issue = (rule, message, line) => ({ severity: BY_ID.get(rule).severity, rule, message, line: line || '' });
const bare = (n) => String(n).replace(/\?$/, '');
/* The names bound in an argument list: "userId, window: 60s" gives userId and window. */
const names = (text) => String(text || '').split(',').map((p) => /^\s*([A-Za-z_]\w*)/.exec(p)).filter(Boolean).map((m) => m[1]);
/* @slice("Name") */
/* @dedupe(eventId) and @correlate(orderRef) name fields of the outside facts a statement consumes that its own payload does not carry:
   the key that tells a repeat delivery from a new one, and the key that ties the fact to something here. They count as supplied. */
const keys = (annotations) => ['dedupe', 'correlate'].flatMap((n) => [].concat((annotations && annotations[n]) || []).flatMap((a) => (a && typeof a === 'object' && a._ ? a._ : typeof a === 'string' ? [a] : [])));

/* A field written `name: type` is carried, not computed: the type sits where an expression would. */
const TYPE = /^(text|string|number|int|integer|float|id|uuid|datetime|date|time|yesno|bool|boolean)$|^list\[.+\]$|^[A-Z][A-Za-z0-9_]*$/;
const carried = (f) => !f.expr || TYPE.test(f.expr.trim());
const quote = (list) => list.map((x) => `"${x}"`).join(', ');

/* Every field name an event is recorded with, over all the places that record it. */
function eventFields(model) {
  const out = new Map();
  const add = (event, fields) => {
    if (!out.has(event)) out.set(event, new Set());
    for (const f of fields) out.get(event).add(f.name);
  };
  for (const c of model.commands) for (const b of Model.recordings(c)) for (const e of b.emits) add(e.event, e.fields);
  for (const p of model.policies) {
    if (p.trigger.event) add(p.trigger.event, p.trigger.fields || []);
    for (const r of p.rules) for (const e of r.emits) add(e.event, e.fields);
  }
  return out;
}

/* ------------------------------------------------------------------ core */

const FIELD_RANGES = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];
const FIELD_NAMES = ['minute', 'hour', 'day of month', 'month', 'day of week'];
function cronField(field, [low, high]) {
  return field.split(',').every((part) => {
    const m = /^(\*|\d+)(?:-(\d+))?(?:\/(\d+))?$/.exec(part);
    if (!m) return false;
    const inRange = (n) => Number(n) >= low && Number(n) <= high;
    if (m[1] !== '*' && !inRange(m[1])) return false;
    if (m[2] && (!inRange(m[2]) || Number(m[2]) < Number(m[1]))) return false; // no wraparound: 20-10 is not a range
    return !m[3] || Number(m[3]) > 0;
  });
}

/**
 * Checks every timer: intervals above zero, five valid cron fields.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(p) where p = policies (a cron string has at most five fields) (derived by reading the code)
 * - Cyclomatic Complexity (CC): 8 measured; target <= 8
 * - Branch Coverage: 93% measured; target >= 90%
 * - CRAP Score: 8.0 measured; threshold <= 10
 * - Caching: none
 */
function scheduleIssues(model) {
  const out = [];
  for (const p of model.policies) {
    const s = p.trigger.schedule;
    if (!s) continue;
    const interval = /^every (\d+) /.exec(s);
    if (interval) {
      if (Number(interval[1]) < 1) out.push(issue('schedule-invalid', `Timer "${s}" never fires: an interval needs a whole number above zero`, p.line));
      continue;
    }
    const cron = /^cron "(.*)"$/.exec(s);
    if (!cron) continue;
    const fields = cron[1].trim().split(/\s+/);
    if (fields.length !== 5) { out.push(issue('schedule-invalid', `Timer ${s} needs five parts: minute, hour, day of month, month and day of week`, p.line)); continue; }
    const bad = fields.findIndex((f, i) => !cronField(f, FIELD_RANGES[i]));
    if (bad >= 0) out.push(issue('schedule-invalid', `Timer ${s} has "${fields[bad]}" where a ${FIELD_NAMES[bad]} belongs, and that is not valid`, p.line));
  }
  return out;
}

/* A scenario under a read model: the events that are given, and what the read model then shows. */
function viewScenario(view, sc, out) {
  const { when, then } = sc.steps;
  const steps = (message, line = sc.line) => out.push(issue('scenario-steps', `Scenario "${sc.name}" ${message}`, line));
  const wrong = (what) => out.push(issue('scenario-then-mismatch', `Scenario "${sc.name}" expects ${what}, but it sits under read model "${view.name}"`, then.line));
  if (!/^\s*given\b/m.test(sc.text)) steps('has no given step');
  if (when) steps('has a when step, which a scenario under a read model does not take', when.line);
  if (!then) steps('has no then step');
  else if (then.reject) wrong(`rejection ${then.reject}`);
  else for (const e of then.events) if (e.event !== view.name) wrong(`"${e.event}"`);
}

/**
 * Checks scenarios written as steps against the command or read model they sit under.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(v + q·c + g) where v = read models, q = step scenarios, c = commands (each scenario of a command filters all commands), g = given and then steps; budget O(q + c + g) (derived by reading the code)
 * - Cyclomatic Complexity (CC): 4 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 4.0 measured; threshold <= 10
 * - Largest nested function: CC 13 measured (branch cov 100%, CRAP 13.0), `const check = (owner) =>`
 * - Caching: none
 */
function scenarioStepIssues(model) {
  const out = [];
  const known = (e) => model.events.has(e);
  const views = new Set(model.views.map((v) => v.name)); // a given step may name a read model; an event of that name comes first
  const stepped = (owner) => owner.scenarios.filter((sc) => sc.steps);
  const given = (sc) => {
    for (const g of sc.steps.given) if (!known(g.event) && !views.has(g.event)) out.push(issue('scenario-unknown-event', `Scenario "${sc.name}" gives "${g.event}", which no command or policy records or reads`, g.line));
  };
  const check = (owner) => {
    for (const sc of stepped(owner)) {
      const st = sc.steps;
      given(sc);
      if (!st.when) out.push(issue('scenario-steps', `Scenario "${sc.name}" has no when step`, sc.line));
      else if (st.when.name !== owner.name) out.push(issue('scenario-steps', `Scenario "${sc.name}" sits under "${owner.name}" but its when step runs "${st.when.name}"`, st.when.line));
      if (!st.then) out.push(issue('scenario-steps', `Scenario "${sc.name}" has no then step`, sc.line));
      if (st.then && st.when && st.when.name === owner.name) {
        const same = model.commands.filter((c) => c.name === owner.name && c.actor === owner.actor);
        const emits = new Set(same.flatMap((c) => Model.recordings(c).flatMap((b) => b.emits.map((e) => e.event))));
        const rejects = new Set(same.flatMap((c) => c.branches.map((b) => b.reject).filter(Boolean)));
        if (st.then.reject) { if (!rejects.has(st.then.reject)) out.push(issue('scenario-then-mismatch', `Scenario "${sc.name}" expects rejection ${st.then.reject}, which "${owner.name}" does not have`, st.then.line)); }
        else for (const e of st.then.events) {
          if (!known(e.event)) out.push(issue('scenario-unknown-event', `Scenario "${sc.name}" expects "${e.event}", which no command or policy records or reads`, st.then.line));
          else if (!emits.has(e.event)) out.push(issue('scenario-then-mismatch', `Scenario "${sc.name}" expects "${e.event}", which "${owner.name}" never records`, st.then.line));
        }
      }
    }
  };
  for (const c of model.commands) check(c);
  for (const v of model.views) for (const sc of stepped(v)) { given(sc); viewScenario(v, sc, out); }
  return out;
}

/* The field names the model states for each event, over its declarations, its recordings and the policies it starts. An event is absent when they are not all stated: nothing declares a list, and it is only read or some recording has none. */
function statedFields(model) {
  const fields = eventFields(model);
  const declared = new Set();
  for (const d of model.declarations) {
    if (!d.fields) continue;
    declared.add(d.name);
    fields.set(d.name, new Set([...d.fields.map((f) => f.name), ...(fields.get(d.name) || [])]));
  }
  const recorded = [...model.commands.flatMap((c) => Model.recordings(c)), ...model.policies.flatMap((p) => p.rules)].flatMap((r) => r.emits);
  const listed = new Set(recorded.map((e) => e.event));
  for (const e of recorded) if (e.payload === undefined) listed.delete(e.event);
  return new Map([...fields].filter(([event]) => declared.has(event) || listed.has(event)));
}

/* The names a read model shows: its keys and its shape. One without a shape is absent, because it does not state them. */
const viewFields = (model) => new Map(model.views.filter((v) => v.shape.length).map((v) => [v.name, new Set([...v.params.map(bare), ...v.shape.map((f) => f.name)])]));

/* Three dots in a list say "and more", so its names are not all stated. */
const MORE = /\.{3}|…/;

/* The names a command takes, per actor and over all its blocks: parameters, boundary arguments and delivery keys. */
const caller = (c) => `${c.actor} ${c.name}`;
function commandInputs(model) {
  const out = new Map();
  for (const c of model.commands) {
    if (!out.has(caller(c))) out.set(caller(c), new Set());
    const args = (c.boundary && c.boundary.args) || '';
    for (const n of [...c.params.map(bare), ...names(args), ...(MORE.exec(args) || []), ...keys(c.annotations)]) out.get(caller(c)).add(n);
  }
  return out;
}

/* "; did you mean ..." or, with no near name, the names there are. A short name is two edits from almost any other, so it gets the list. */
const SHOWN = 5;
function insteadOf(name, have) {
  const near = name.length > 3 && nearest(name, have);
  if (near) return `; did you mean "${near}"?`;
  const all = [...have];
  if (!all.length) return '';
  return `; it has ${quote(all.slice(0, SHOWN))}${all.length > SHOWN ? ` and ${all.length - SHOWN} more` : ''}`;
}

/* Whether a list of stated names lacks this one. A list that is absent, or that says "and more", lacks nothing. */
const lacks = (have, name) => Boolean(have) && /^[A-Za-z_]\w*$/.test(name) && !have.has(name) && ![...have].some((n) => MORE.test(n));

/**
 * Checks the names that scenarios written as steps give values to: the fields of the events and read models in given and then, and the arguments of when.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(m + s) where m = recordings, declarations and commands with their names, s = the names in all steps; nothing when no scenario has steps (derived by reading the code)
 * - Cyclomatic Complexity (CC): 8 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 8.0 measured; threshold <= 10
 * - Caching: statedFields and commandInputs build their maps once per call
 */
function scenarioFieldIssues(model) {
  const stepped = [...model.commands, ...model.views].flatMap((c) => c.scenarios.filter((sc) => sc.steps).map((sc) => [c, sc]));
  if (!stepped.length) return [];
  const out = [];
  const fields = statedFields(model);
  const inputs = commandInputs(model);
  const shapes = viewFields(model);
  const look = (sc, given, have, what, line) => {
    for (const { name } of given) {
      if (lacks(have, name)) out.push(issue('scenario-unknown-field', `Scenario "${sc.name}" names "${name}", which ${what} does not have${insteadOf(name, have)}`, line));
    }
  };
  for (const [c, sc] of stepped) {
    const { given, when, then } = sc.steps;
    const event = (e, line) => (model.events.has(e.event) ? look(sc, e.fields, fields.get(e.event), `event "${e.event}"`, line) : look(sc, e.fields, shapes.get(e.event), `read model "${e.event}"`, line));
    for (const g of given) event(g, g.line);
    if (when && when.name === c.name) look(sc, when.fields, inputs.get(caller(c)), `command "${c.name}"`, when.line);
    if (then) for (const e of then.events) event(e, then.line);
  }
  return out;
}

/* The names a read gives a value to, as status in paid*(id, status: "open"). window: is its time window, not a field. */
const valued = (args) => (args.includes(':') ? splitTop(args).map((p) => /^([A-Za-z_]\w*)\s*:/.exec(p)).filter((m) => m && m[1] !== 'window').map((m) => m[1]) : []);

/* The names a read is given alone, as id in paid*(id): a field of the event, or a value the statement already has. */
const WORD = /^\s*[A-Za-z_]\w*\s*$/;
const alone = (args) => (args.includes(',') ? splitTop(args) : [args]).filter((p) => WORD.test(p)).map((p) => p.trim());

/* count(...) and sum(...) over an event or an alias, and the field after the dot: count(paid*(id)), sum(paid*(id).amount), sum(mine.amount). */
const CALC = /\b(count|sum)\(\s*([A-Za-z_][\w-]*)\*?\s*(?:\([^()]*\))?\s*(?:\.\s*([A-Za-z_]\w*))?\s*\)/g;
const calcsIn = (text) => (/\b(?:count|sum)\(/.test(text || '') ? [...text.replace(/"(?:[^"\\]|\\.)*"/g, '""').matchAll(CALC)].map(([, fn, name, field]) => ({ says: fn === 'count' ? 'counts' : 'adds up', name, field })) : []);

/* Every count(...) and sum(...) in a read model's fields and in a guard, with the facts its statement reads, the read models among them, and how a message names it. A policy lists no facts. */
const calculations = (model) => [
  ...model.views.flatMap((v) => v.shape.flatMap((f) => calcsIn(f.expr)).map((c) => ({ ...c, facts: v.sources, from: v.sources, who: `Read model "${v.name}"`, where: 'in the brackets after "="', line: v.line }))),
  ...model.commands.flatMap((c) => c.branches.flatMap((b) => calcsIn(b.guard).map((x) => ({ ...x, facts: c.on, from: c.from, who: `Command "${c.actor} -> ${c.name}"`, where: 'in on [...]', line: b.line })))),
  ...model.policies.flatMap((p) => p.rules.flatMap((r) => calcsIn(r.guard).map((x) => ({ ...x, facts: null, who: `Policy ${policyWho(p)}`, line: p.line })))),
];

/* A statement that repeats a calculation is told once. */
const once = (issues) => [...new Map(issues.map((i) => [`${i.line} ${i.message}`, i])).values()];

/* Whether a read model in this list projects the event, itself or through another read model. */
const behind = (model, facts, event, seen = new Set()) => model.views.some((v) => facts.some((f) => f.name === v.name) && !seen.has(v) && seen.add(v)
  && (v.sources.some((s) => s.name === event) || behind(model, v.sources, event, seen)));

/* The event a calculation is about: that of the fact with this alias or name, else the event of this name. Any other name is plain words. */
function calculated(model, { facts, from, name }) {
  const fact = (facts || []).find((f) => f.alias === name) || (facts || []).find((f) => f.name === name);
  const event = fact ? fact.name : name;
  return model.events.has(event) ? { event, read: Boolean(fact) || !facts || behind(model, from, event) } : null;
}

/* A parameter the reader narrows a read model by, rather than the key that says which one: with ? or as a range, from and to. */
const isFilter = (p) => p.optional || p.type === 'range';

/**
 * read-unknown-field: a filter whose name is close to a field of the read model or its events. A name that is close to none, such as limit? or search?, is no typo.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(p + q·f·n²) where p = parameters of the read models, q = filters that are no field, f = fields a read model can show, n = the length of a name; statedFields only when there is a filter (derived by reading the code)
 * - Cyclomatic Complexity (CC): 2 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 2.0 measured; threshold <= 10
 * - Caching: none
 */
function filterTypos(model) {
  const views = model.views.filter((v) => v.sources.length && v.paramDefs.some(isFilter));
  if (!views.length) return [];
  const stated = statedFields(model);
  return views.filter((v) => v.sources.every((s) => stated.has(s.name))).flatMap((v) => {
    const have = new Set([...v.shape.map((f) => bare(f.name)), ...v.sources.flatMap((s) => [...stated.get(s.name)].map(bare))]);
    return v.paramDefs.filter((p) => isFilter(p) && p.name.length > 3 && lacks(have, p.name)).map((p) => [p.name, nearest(p.name, have)]).filter(([, near]) => near)
      .map(([name, near]) => issue('read-unknown-field', `Read model "${v.name}" is filtered by "${name}", a field neither it nor its events have; did you mean "${near}"?`, v.line));
  });
}

/**
 * read-unknown-field: a read model's source or a command's on [...] that gives a value to a field the event does not have (#370), or a name alone that is
 * neither such a field nor a value the statement has (#663), and a count(...) or
 * sum(...) of such a field (#582). unread-event: a count(...) or sum(...) over an event its read model or command does not read (#582).
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(a + c·(f + V) + m) where a = the text of all sources, on facts, read model fields and guards, c = calculations, f = facts of one statement, V = read models with their sources, looked through only for an event the statement does not list, m = recordings and declarations with their names, read only when a read gives a value or a calculation names a field (derived by reading the code)
 * - Cyclomatic Complexity (CC): 7 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 7.0 measured; threshold <= 10
 * - Caching: statedFields builds its map once per call
 */
function readFieldIssues(model) {
  const found = [...readsByField(model), ...filterTypos(model)];
  return [...found, ...unusedKeys(model, new Set(found.filter((i) => i.rule === 'read-unknown-field').map((i) => i.line)))];
}

/* The names whose value a text uses: not what stands in quotes, nor a field's name before its colon, as status in paid*(id, status: s). */
const usedIn = (text) => text.replace(/"(?:[^"\\]|\\.)*"|(^|[(,])\s*[A-Za-z_]\w*\s*:/g, '$1 ').match(/[A-Za-z_]\w*/g) || [];

/* What to do about a key nothing uses: the brackets to write when one event read has a field of that name, or a near name when none has. */
function insteadOfKey(v, name, used, fields) {
  const has = v.sources.filter((s) => fields.has(s.name) && fields.get(s.name).has(name));
  if (has.length === 1 && !valued(has[0].args).includes(name)) return `; to narrow it, write ${has[0].name}${has[0].wildcard ? '*' : ''}(${[has[0].args, name].filter(Boolean).join(', ')})`;
  const near = !has.length && name.length > 3 && nearest(name, new Set([...used, ...v.sources.flatMap((s) => [...(fields.get(s.name) || [])])]));
  return near ? `; did you mean "${near}"?` : '';
}

/**
 * read-unused-parameter: a key of a read model whose value nothing between the brackets after = and no expression of a field uses (#669).
 * A filter is left out, since the brackets do not repeat it, and so is a read model with a read-unknown-field, which may be the same slip.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(a + u·f·n²) where a = the text of all sources and read model fields, u = keys nothing uses, f = fields and names a read model can mean, n = the length of a name; statedFields only when there is such a key (derived by reading the code)
 * - Cyclomatic Complexity (CC): 3 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 3.0 measured; threshold <= 10
 * - Caching: statedFields builds its map once per call
 */
function unusedKeys(model, told) {
  let fields = null;
  return model.views.filter((v) => v.sources.length && !told.has(v.line)).flatMap((v) => {
    const used = new Set([...v.sources.map((s) => s.args), ...v.shape.map((f) => f.expr)].flatMap((text) => usedIn(text || '')));
    return v.paramDefs.filter((p) => !isFilter(p) && WORD.test(p.name) && !used.has(p.name)).map((p) => issue('read-unused-parameter',
      `Read model "${v.name}" shows the same for every ${p.name}, because nothing in it uses that parameter${insteadOfKey(v, p.name, used, fields = fields || statedFields(model))}`, v.line));
  });
}

/* Whether a from [...] fact can supply this name (#663): its read model shows it, or does not state what it shows. */
const supplies = (from, name) => !from.target || from.target.els.some((v) => !v.shape.length || !lacks(new Set([...v.params.map(bare), ...v.shape.map((f) => f.name)]), name));

/* The names alone in a fact that its statement does not have as a parameter, a boundary argument or a field of a read model it reads (#663), each with the other events read by that name, which may supply it. */
function unknownHere(el, f, facts, inputs) {
  return alone(f.args).filter((name) => !el.params.some((p) => bare(p) === name) && !inputs(el).has(name) && !(el.from || []).some((g) => supplies(g, name)))
    .map((name) => [name, facts.filter((g) => g !== f && alone(g.args).includes(name)).map((g) => g.name)]);
}

function readsByField(model) {
  const out = [];
  let takes = null; // built for the first name that is no parameter of its own statement
  const inputs = (el) => (takes = takes || commandInputs(model)).get(caller(el)) || new Set();
  const reads = [...model.commands.map((c) => [c, c.on, `Command "${c.actor} -> ${c.name}"`]), ...model.views.map((v) => [v, v.sources, `Read model "${v.name}"`])]
    .flatMap(([el, facts, who]) => facts.flatMap((f) => [...valued(f.args).map((name) => [name]), ...unknownHere(el, f, facts, inputs)].map(([name, joins]) => ({ event: f.name, name, joins, said: `${who} reads "${f.name}" by "${name}"`, line: el.line }))));
  for (const c of calculations(model)) {
    const of = calculated(model, c);
    if (of && !of.read) out.push(issue('unread-event', `${c.who} ${c.says} "${of.event}", an event it does not read; list it ${c.where}`, c.line));
    else if (of && c.field) reads.push({ event: of.event, name: c.field, said: `${c.who} ${c.says} "${c.field}" of "${of.event}"`, line: c.line });
  }
  if (!reads.length) return once(out);
  const fields = statedFields(model);
  return once([...out, ...reads.filter((r) => lacks(fields.get(r.event), r.name) && !(r.joins || []).some((e) => !lacks(fields.get(e), r.name)))
    .map((r) => issue('read-unknown-field', `${r.said}, a field the event does not have${insteadOf(r.name, fields.get(r.event))}`, r.line))]);
}

/* An event's known payload: a declared field list plus the fields its recordings compute (name: expression), else every field it is recorded with. */
function knownPayload(model) {
  const fieldsOf = eventFields(model);
  const computed = new Map();
  const add = (e) => { if (!computed.has(e.event)) computed.set(e.event, new Set()); e.fields.filter((f) => !carried(f)).forEach((f) => computed.get(e.event).add(f.name)); };
  for (const c of model.commands) for (const b of Model.recordings(c)) b.emits.forEach(add);
  for (const p of model.policies) for (const r of p.rules) r.emits.forEach(add);
  return (event) => {
    const e = model.events.get(event);
    const declared = e && e.declared && e.declared.fields;
    return declared ? [...declared, ...(computed.get(event) || [])] : [...(fieldsOf.get(event) || [])];
  };
}

/* ---------------------------------------------------------- the sets over core, and event-contract-mismatch of core */

/* The letters of a name as bits. One edit changes at most two of them, so names more than four apart are never within the two edits of nearest. */
const letters = (name) => { let bits = 0; for (let i = 0; i < name.length; i++) bits |= 1 << (name.charCodeAt(i) & 31); return bits; };
const alike = (a, b) => { let n = 0; for (let d = a ^ b; d; d &= d - 1) n++; return n <= 4; };

/* post-liked and post-unliked, invoice-sent and invoice-resent: the same words, but one has un, re, de or dis before it. An honest pair, not a typo. */
const wordsOf = (name) => name.replace(/([a-z\d])([A-Z])/g, '$1-$2').toLowerCase().split(/[-_]/);
const plain = (word) => word.replace(/^(un|re|de|dis)/, '');
const opposite = (a, b) => { const other = wordsOf(b), mine = wordsOf(a); return mine.length === other.length && mine.every((w, i) => w === other[i] || plain(w) === other[i] || w === plain(other[i])); };

/* An event that is read, that nothing records or declares, and whose name is close to one the model has: { typed: meant }. A short name is close to almost any other. */
function eventTypos(model) {
  const views = new Set(model.views.map((v) => v.name));
  const known = [...model.events.values()].filter((e) => e.emittedBy.length || e.declared).map((e) => [e.name, letters(e.name)]);
  const meant = (n) => {
    const bits = letters(n);
    const near = known.filter(([k, b]) => Math.abs(k.length - n.length) < 3 && alike(bits, b)).map(([k]) => k);
    return near.some((k) => opposite(k, n)) ? null : nearest(n, near);
  };
  return new Map(model.assumedEvents().filter((n) => n.length > 3 && !views.has(n)).map((n) => [n, meant(n)]).filter(([, near]) => near));
}

/**
 * read-unknown-event: a command, read model or policy that reads such an event (#596).
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(f + a·e + c·n²) where f = facts read, a = events nothing records or declares, e = the others, c = the pairs alike in length and letters, n = the length of a name (derived by reading the code)
 * - Cyclomatic Complexity (CC): 2 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 2.0 measured; threshold <= 10
 * - Caching: none
 */
function readEventIssues(model, typos) {
  if (!typos.size) return [];
  const reads = [
    ...model.commands.flatMap((c) => c.on.map((f) => [`Command "${c.actor} -> ${c.name}" reads`, f.name, c.line])),
    ...model.views.flatMap((v) => v.sources.map((s) => [`Read model "${v.name}" reads`, s.name, v.line])),
    ...model.policies.map((p) => ['A policy starts on', p.trigger.event, p.line]),
  ];
  return once(reads.filter(([, name]) => typos.has(name))
    .map(([said, name, line]) => issue('read-unknown-event', `${said} "${name}", which nothing records or declares; did you mean "${typos.get(name)}"?`, line)));
}

/* Adds the names that facts bring: their arguments, their alias and the fields of what they read. */
const supply = (supplied, facts, fieldsOf) => {
  for (const f of facts) for (const n of [...names(f.args), ...(f.alias ? [f.alias] : []), ...fieldsOf(f.name)]) supplied.add(n);
};

/* The name a parameter starts with: orders for orders.except(recent). */
const leading = (name) => /^\w*/.exec(name)[0];

/* Whether a parameter is a set of what this key names: orders, orderIds or a list[Order] for orderId, stories for storyId. */
function isSetOf(key, { name, type }) {
  const one = key.replace(/_?id$/i, '').toLowerCase();
  const of = /^list\[\s*(\w+)\s*\]$/i.exec(type || '');
  if (type && !of) return false;
  if (of && [one, key.toLowerCase()].includes(of[1].toLowerCase())) return true;
  return [`${one}s`, `${one}es`, `${one.replace(/y$/, '')}ies`, `${key}s`.toLowerCase()].includes(leading(name).toLowerCase());
}

/**
 * unsourced-boundary-key: a command that takes a set and decides in the boundary of one (#598). A missing key alone is honest: a command that creates
 * something may get the id from the server, and a user may come from the session.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(k·p) where k = keys of the binding, p = parameters of the command (derived by reading the code)
 * - Cyclomatic Complexity (CC): 5 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 5.0 measured; threshold <= 10
 * - Caching: none
 */
function boundaryKey(cmd, supplied, declaredKeys) {
  if (!cmd.boundary) return [];
  const { name, args } = cmd.boundary;
  for (const [i, arg] of splitTop(args || '').entries()) {
    const used = [...arg.replace(/"(?:\\.|[^"\\])*"/g, '').matchAll(/(?<![.\w])([A-Za-z_]\w*)(?!\w|\s*\()/g)].map((m) => m[1]);
    const declared = (declaredKeys.get(name) || [])[i];
    for (const key of new Set([...used, declared].filter((k) => k && !supplied.has(k)))) {
      const set = cmd.paramDefs.find((p) => isSetOf(key, p) && (used.includes(key) || used.includes(leading(p.name))));
      if (set) return [issue('unsourced-boundary-key', `Command "${cmd.actor} -> ${cmd.name}" takes "${leading(set.name)}" but decides in ${name}(${args}), the boundary of one; nothing gives it "${key}"`, cmd.line)];
    }
  }
  return [];
}

/**
 * Fields an event carries that its command or policy does not supply (hot path of the eventmodeling check).
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(c·(o + f + β·m·F) + p·(f + r·m·F)) where c = commands, o = on facts, f = from reads, β = branches, m = emits, F = fields per event, p = policies, r = rules; linear in model size (derived by reading the code)
 * - Cyclomatic Complexity (CC): 23 measured; target <= 8, over budget
 * - Branch Coverage: 93% measured; target >= 90%
 * - CRAP Score: 23.2 measured; threshold <= 10, over budget
 * - Caching: knownPayload builds the per-event payload maps once per call
 */
function unsourcedEventFields(model) {
  const out = [];
  const shape = new Map(model.views.map((v) => [v.name, v.shape.map((f) => f.name)]));
  const shown = (name) => shape.get(name) || [];
  const stated = statedFields(model);
  const known = knownPayload(model);
  const declaredKeys = new Map(model.boundaries.map((b) => [b.name, b.params]));

  /* An event or read model whose fields the model does not state may supply anything, so there is nothing to check against. */
  const unknownSource = (facts) => facts.some((f) => (model.events.has(f.name) ? !stated.has(f.name) : !shown(f.name).length));

  for (const cmd of model.commands) {
    if (!cmd.params.length || unknownSource([...cmd.on, ...cmd.from])) continue;
    const supplied = new Set([...cmd.params.map(bare), ...keys(cmd.annotations)]);
    supply(supplied, cmd.on, known);
    supply(supplied, cmd.from, shown);
    out.push(...boundaryKey(cmd, supplied, declaredKeys));
    names(cmd.boundary && cmd.boundary.args).forEach((n) => supplied.add(n));
    for (const b of Model.recordings(cmd)) {
      for (const e of b.emits) {
        const missing = e.fields.filter((f) => carried(f) && !supplied.has(bare(f.name))).map((f) => bare(f.name));
        if (missing.length) out.push(issue('unsourced-event-field', `Event "${e.event}" carries ${quote(missing)}, which command "${cmd.name}" does not supply. Add ${missing.length === 1 ? 'it' : 'them'} to the command or a fact it needs, or compute ${missing.length === 1 ? 'it' : 'them'} (name: expression)`, b.line));
      }
    }
  }
  for (const pol of model.policies) {
    const who = pol.name ? pol.name : pol.trigger.readModels ? Model.policyLabel(pol) : `on "${Model.policyLabel(pol)}"`;
    if (pol.trigger.event && !pol.trigger.fields.length || unknownSource(pol.from)) continue;
    const supplied = new Set([...(pol.trigger.fields || []).map((f) => f.name), ...keys(pol.annotations)]);
    supply(supplied, pol.from, shown);
    for (const r of pol.rules) {
      if (r.worker) continue; // what a worker records is the worker's own business, not something the trigger must carry
      for (const e of r.emits) {
        const missing = e.fields.filter((f) => carried(f) && !supplied.has(f.name)).map((f) => f.name);
        if (missing.length) out.push(issue('unsourced-event-field', `Event "${e.event}" carries ${quote(missing)}, which policy ${who} does not supply. Add ${missing.length === 1 ? 'it' : 'them'} to what the trigger carries, or compute ${missing.length === 1 ? 'it' : 'them'} (name: expression)`, r.line));
      }
    }
  }
  return out;
}

/* Every recording of a declared event is held to the declaration, at its own line. */
function eventContract(model) {
  const out = [];
  const check = (e, line) => {
    const decl = model.events.has(e.event) && model.events.get(e.event).declared;
    if (!decl || !decl.fields || e.payload === undefined) return;
    const have = new Set(e.fields.map((f) => f.name));
    const extra = e.fields.filter((f) => carried(f) && !decl.fields.includes(f.name)).map((f) => f.name);
    const lacking = decl.fields.filter((n) => !have.has(n));
    if (extra.length || lacking.length) {
      const parts = [extra.length && `carries ${quote(extra)}, which the declaration lacks`, lacking.length && `does not carry ${quote(lacking)}, which the declaration has`].filter(Boolean);
      out.push(issue('event-contract-mismatch', `Event "${e.event}" is recorded here and ${parts.join('; ')}. Make the recording and the declaration (line ${decl.line}) agree`, line));
    }
  };
  for (const c of model.commands) for (const b of Model.recordings(c)) for (const e of b.emits) check(e, b.line);
  for (const p of model.policies) for (const r of p.rules) for (const e of r.emits) check(e, r.line);
  return out;
}

/* The names a field shows as they are: its own, or those inside { ... } and [{ ... }], at any depth. */
function plainFields(f) {
  const inside = /^\[?\s*\{([^]*)\}\s*\]?$/.exec((f.expr || '').trim());
  if (!inside) return carried(f) ? [bare(f.name)] : [];
  return splitTop(inside[1]).map((p) => /^(\w+\??)\s*(?::([^]*))?$/.exec(p)).filter(Boolean).flatMap(([, name, expr]) => plainFields({ name, expr }));
}

function unsourcedViewFields(model) {
  const out = [];
  const known = knownPayload(model);
  const stated = statedFields(model);
  for (const view of model.views) {
    // An event whose fields the model does not state may carry anything, so there is nothing to check against.
    if (!view.sources.length || view.sources.some((s) => !stated.has(s.name))) continue;
    const have = new Set([...view.paramDefs.filter((p) => !isFilter(p)).map((p) => p.name), ...view.sources.flatMap((s) => names(s.args)), ...keys(view.annotations)]);
    for (const s of view.sources) known(s.name).forEach((n) => have.add(bare(n)));
    const missing = [...new Set(view.shape.flatMap(plainFields))].filter((n) => !have.has(n));
    if (missing.length) out.push(issue('unsourced-view-field', `Read model "${view.name}" shows ${quote(missing)}, which no event it projects from carries. Add ${missing.length === 1 ? 'it' : 'them'} to an event, or compute ${missing.length === 1 ? 'it' : 'them'} (name: expression)`, view.line));
  }
  return out;
}

/* Strongly connected components, so a loop is found wherever it runs. */
function loops(edges) {
  let index = 0;
  const stack = [];
  const meta = new Map();
  const found = [];
  const visit = (v) => {
    meta.set(v, { index, low: index, on: true });
    index++;
    stack.push(v);
    for (const w of edges.get(v) || []) {
      if (!meta.has(w)) { visit(w); meta.get(v).low = Math.min(meta.get(v).low, meta.get(w).low); }
      else if (meta.get(w).on) meta.get(v).low = Math.min(meta.get(v).low, meta.get(w).index);
    }
    if (meta.get(v).low === meta.get(v).index) {
      const group = [];
      let w;
      do { w = stack.pop(); meta.get(w).on = false; group.push(w); } while (w !== v);
      if (group.length > 1) found.push(group);
    }
  };
  for (const v of edges.keys()) if (!meta.has(v)) visit(v);
  return found;
}

/**
 * The commands and policies that can start, as the nodes of dependencyCycles. A plain on [...] fact must have happened and a * fact may
 * read none; a policy waits for its event or for any event of its read models; an event that nothing records, or whose declaration names an outside system, can always happen.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(k·M) where M = model size, k = passes until no more events are found, at most the longest chain written against its order; runs only when the model has a loop (derived by reading the code)
 * - Cyclomatic Complexity (CC): 4 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 4.0 measured; threshold <= 10
 * - Caching: none
 */
function startable(model) {
  const started = new Set();
  const happened = new Set(model.declarations.filter((d) => systemsOf(d).length).map((d) => d.name));
  const can = (event) => happened.has(event) || !(model.events.get(event) || { emittedBy: [] }).emittedBy.length;
  const fills = (f) => !f.target || f.target.els.some((v) => !v.sources.length || v.sources.some((s) => can(s.name)));
  const wakes = (p) => (p.trigger.event ? can(p.trigger.event) : !p.trigger.readModels || p.from.some(fills));
  const senders = new Map(); // a command as its processor writes it -> the policies that send it
  const sent = (who, name) => `${who} ${name}`;
  model.policies.forEach((p, i) => p.rules.forEach((r) => { if (r.command) senders.set(sent(r.worker, r.command.name), [...(senders.get(sent(r.worker, r.command.name)) || []), `p:${i}`]); }));
  const runs = (c) => {
    const by = senders.get(sent(c.actor, c.name));
    return (!by || by.some((p) => started.has(p))) && c.on.every((f) => f.wildcard || can(f.name));
  };
  const start = (key, records) => { started.add(key); for (const b of records) for (const e of b.emits) happened.add(e.event); };
  for (let before = -1; before < started.size + happened.size;) {
    before = started.size + happened.size;
    model.policies.forEach((p, i) => { if (wakes(p)) start(`p:${i}`, p.rules); });
    for (const c of model.commands) if (runs(c)) start(`c:${c.name}`, Model.recordings(c));
  }
  return started;
}

/* Loops of commands and policies that nothing in the model starts. A to-do read model that an automation's own outcome ticks off is no such loop. */
function dependencyCycles(model) {
  const out = [];
  const nodes = new Map();
  const edges = new Map();
  const node = (key, label, line) => { if (!nodes.has(key)) { nodes.set(key, { label, line }); edges.set(key, new Set()); } };
  const edge = (from, to) => { if (edges.has(from) && edges.has(to) && from !== to) edges.get(from).add(to); };
  for (const c of model.commands) node(`c:${c.name}`, `command "${c.name}"`, c.line);
  model.policies.forEach((p, i) => node(`p:${i}`, p.name ? Model.policyName(p) : p.trigger.readModels ? `policy ${Model.policyLabel(p)}` : `policy on "${Model.policyLabel(p)}"`, p.line));
  const emitters = (event) => ((model.events.get(event) || {}).emittedBy || []).flatMap((e) => {
    if (e.kind === 'command') return [`c:${e.name}`];
    return model.policies.flatMap((p, i) => (Model.policyLabel(p) === e.name ? [`p:${i}`] : []));
  });
  for (const c of model.commands) for (const f of c.on) for (const from of emitters(f.name)) edge(from, `c:${c.name}`);
  model.policies.forEach((p, i) => {
    if (p.trigger.event) for (const from of emitters(p.trigger.event)) edge(from, `p:${i}`);
    // a read-model policy waits on whatever emits the events its read models are built from
    if (p.trigger.readModels) for (const f of p.from) for (const v of f.target ? f.target.els : []) for (const s of v.sources) for (const from of emitters(s.name)) edge(from, `p:${i}`);
    for (const r of p.rules) if (r.command) edge(`p:${i}`, `c:${r.command.name}`);
  });
  const found = loops(edges);
  const started = found.length ? startable(model) : null;
  for (const group of found.filter((g) => !g.some((k) => started.has(k)))) {
    const ordered = group.sort((a, b) => nodes.get(a).line - nodes.get(b).line);
    out.push(issue('dependency-cycle', `${ordered.map((k) => nodes.get(k).label).join(', ')} wait on each other, and nothing in the model starts them. Add a first step, or @source(system="...") on an event that comes from outside`, nodes.get(ordered[0]).line));
  }
  return out;
}

function sliceShapes(model) {
  const out = [];
  const group = (items, nameOf, ruleId, what) => {
    const by = new Map();
    for (const item of items) {
      const slice = Model.sliceOf(item.annotations);
      if (!slice) continue;
      if (!by.has(slice)) by.set(slice, new Map());
      if (!by.get(slice).has(nameOf(item))) by.get(slice).set(nameOf(item), item.line);
    }
    for (const [slice, members] of by) {
      if (members.size < 2) continue;
      const list = [...members.entries()].sort((a, b) => a[1] - b[1]);
      out.push(issue(ruleId, `Slice "${slice}" holds ${list.length} ${what}: ${quote(list.map(([n]) => n))}. ${ruleId === 'slice-multiple-views' ? 'A slice owns one query, so fold them into one read model shaped for how it is read. Reading read models other slices define is fine' : 'A write slice has one command, so give each its own slice'}`, list[1][1]));
    }
  };
  group(model.commands, (c) => c.name, 'slice-multiple-commands', 'commands');
  group(model.views, (v) => v.name, 'slice-multiple-views', 'read models');
  return out;
}

function scenarioCoverage(model) {
  const all = [...model.commands, ...model.views];
  if (!all.length) return [];
  const without = [];
  const seen = new Set();
  for (const x of all) {
    const key = `${x.actor ? 'c' : 'v'}:${x.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const has = all.some((y) => y.name === x.name && !!y.actor === !!x.actor && y.scenarios.length);
    if (!has) without.push(x);
  }
  if (!without.length) return [];
  return [issue('slice-no-scenario', `${without.length} of ${seen.size} commands and read models have no scenario, starting with "${without[0].name}"`, without[0].line)];
}

/* A command an outside system issues is a fact that can arrive twice. Say which field tells the copies apart. */
function dedupeCoverage(model) {
  const out = [];
  for (const c of model.commands) {
    // through the prototype: the conformance suite checks a cloned model, which has no methods (#161)
    if (Model.prototype.actorKind.call(model, c.actor) !== 'external' || keys(c.annotations).length) continue;
    if (c.annotations.dedupe || c.annotations.correlate) continue;
    out.push(issue('translation-no-dedupe', `Command "${c.name}" comes from outside system "${c.actor}", which can deliver the same fact twice. Say which field tells a repeat from a new one: @dedupe(eventId)`, c.line));
  }
  return out;
}

function hints(model) {
  const out = [];
  for (const c of model.commands) {
    for (const b of c.branches) {
      const events = [...new Set(b.emits.map((e) => e.event))];
      if (b.default && events.length > 1) out.push(issue('many-events', `Command "${c.name}" records ${events.length} events on its happy path: ${quote(events)}. Right if they are one fact told in parts; if they are two steps, a policy can take the second`, b.line));
    }
  }
  for (const v of model.views) {
    if (v.sources.length >= 4) out.push(issue('view-many-sources', `${v.sources.length} events feed read model "${v.name}". Combining streams is fine, but each event ties the read model to the command that records it`, v.line));
  }
  for (const e of model.events.values()) {
    if (e.declared && !Model.isUsed(model, e.name)) out.push(issue('event-declared-unused', `Event "${e.name}" is declared, and nothing records it, checks it with on [...], folds it in a read model or starts an automation from it`, e.declared.line));
  }
  return out;
}

const { kind: KINDS, category: CATEGORIES, status: STATUSES } = ANNOTATION_TABLE.hotspot.values;
const asList = (x) => [].concat(x || []).filter((v) => v !== undefined);
const text = (h) => (h && typeof h === 'object' ? (h._ && h._[0]) || '' : typeof h === 'string' ? h : '');
/* Everything that can carry @hotspot or @accept: [{ item, line }]. */
function carriers(model) {
  return [...model.commands, ...model.views, ...model.policies, ...model.boundaries].filter((x) => x.annotations);
}
const whom = (c) => (c.trigger ? (c.name ? Model.policyName(c) : `"${Model.policyLabel(c)}"`) : `"${c.name}"`);
/* What is wrong with one @hotspot, or null. */
function hotspotProblem(h) {
  const q = text(h).trim();
  const o = h && typeof h === 'object' ? h : {};
  return !q ? 'has no question' : o.kind && !KINDS.includes(o.kind) ? `has kind "${o.kind}", which is not one of ${KINDS.join(', ')}` : o.category && !CATEGORIES.includes(o.category) ? `has category "${o.category}", which is not one of ${CATEGORIES.join(', ')}` : o.status && !STATUSES.includes(o.status) ? `has status "${o.status}", which is not open or resolved` : o.kind === 'request' && !o.concerns ? 'is a request, which says what must change with concerns="..."' : o.kind !== 'request' && o.concerns ? 'has concerns, which only a request has' : null;
}
/**
 * Reports malformed @hotspot annotations (core); open ones are hotspot-open, in the opinionated set.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(c + v + p + b + h) where h = @hotspot annotations (derived by reading the code)
 * - Cyclomatic Complexity (CC): 3 derived by reading the code (the checks moved to hotspotProblem, CC 14); target <= 8
 * - Branch Coverage: 100% derived; target >= 90%
 * - CRAP Score: 3.0 derived; threshold <= 10
 * - Caching: none
 */
function hotspotIssues(model) {
  const out = [];
  for (const c of carriers(model)) {
    for (const h of asList(c.annotations.hotspot)) {
      const bad = hotspotProblem(h);
      if (bad) out.push(issue('hotspot-invalid', `A @hotspot on ${whom(c)} ${bad}`, c.line));
    }
  }
  return out;
}
/**
 * hotspot-open: every well-formed @hotspot whose status is open, in the opinionated set.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(c + v + p + b + h) where h = @hotspot annotations (derived by reading the code)
 * - Cyclomatic Complexity (CC): 4 derived by reading the code; target <= 8
 * - Branch Coverage: 100% derived; target >= 90%
 * - CRAP Score: 4.0 derived; threshold <= 10
 * - Caching: none
 */
function hotspotOpen(model) {
  const out = [];
  for (const c of carriers(model)) {
    for (const h of asList(c.annotations.hotspot)) {
      const o = h && typeof h === 'object' ? h : {};
      if (!hotspotProblem(h) && (o.status || 'open') === 'open') out.push(issue('hotspot-open', `Open ${o.kind || 'question'}: ${text(h).trim()}`, c.line));
    }
  }
  return out;
}
/**
 * Reports @accept annotations that cannot accept anything: rule text that names no rule of eventline or a loaded namespace,
 * a kernel rule or an invariant (#160), or no reason. A namespace that is not loaded is left to unchecked-namespace.
 * rule(ns, id) gives a rule of a loaded namespace or nothing; loaded holds eventline and every loaded namespace.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(c + v + p + b + w + h) where w = workers, h = @accept annotations (derived by reading the code)
 * - Cyclomatic Complexity (CC): 8 derived by reading the code; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 8.0 derived; threshold <= 10
 * - Caching: none
 */
function acceptIssues(model, rule, loaded) {
  const out = [];
  for (const c of [...carriers(model), ...model.workers.filter((w) => w.annotations)]) { // workers carry @accept, not @hotspot
    for (const a of asList(c.annotations.accept)) {
      const o = a && typeof a === 'object' ? a : {};
      const ref = acceptRule(o.rule);
      if (ref && ref.namespace !== 'kernel' && !loaded.has(ref.namespace)) continue;
      const known = ref && ref.namespace !== 'kernel' && rule(ref.namespace, ref.rule);
      const message = acceptProblem(o, ref, known, whom(c));
      if (message) out.push(issue('accept-invalid', message, c.line));
    }
  }
  return out;
}

/* What is wrong with one @accept, or null. */
function acceptProblem(o, ref, known, who) {
  if (ref && (ref.namespace === 'kernel' || (known && !canAccept(known)))) return `An @accept on ${who} names ${ref.namespace}.${ref.rule}, which cannot be accepted`;
  if (!known) return `An @accept on ${who} needs rule="..." naming a rule in the catalogue${o.rule ? `, and "${o.rule}" is not one` : ''}`;
  if (!String(o.reason || '').trim()) return `The @accept of ${o.rule} on ${who} needs a reason="..."`;
  return null;
}

/* A policy as findings name it, as policyWho in core.js: its name, its from [...] list, or on "trigger". */
const policyWho = (p) => p.name || (p.trigger.readModels ? Model.policyLabel(p) : `on "${Model.policyLabel(p)}"`);

/* cross-context-read: a command or policy in a context reads a read model of another context (#51); contexts usually share published events. */
function crossContextReads(model) {
  const out = [];
  const each = (x, who) => {
    if (!x.context) return;
    for (const f of x.from) if (f.target && f.target.context && f.target.context !== x.context) out.push(issue('cross-context-read', `${who} in ${x.context} reads read model "${f.name}" of ${f.target.context}; contexts usually share published events, not read models`, x.line));
  };
  for (const c of model.commands) each(c, `Command "${c.actor} -> ${c.name}"`);
  for (const p of model.policies) each(p, `Policy ${policyWho(p)}`);
  return out;
}


/**
 * worker-undeclared: a policy runs a worker that is neither a declared worker (exact name) nor a declared service (case ignored),
 * once per policy and worker, and only when the model declares at least one worker.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(w + s + p·r) where w = workers, s = services, p·r = policy rules (derived by reading the code)
 * - Cyclomatic Complexity (CC): 5 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 5.0 measured; threshold <= 10
 * - Caching: none
 */
function workerUndeclared(model) {
  if (!model.workers.length) return [];
  const workers = new Set(model.workers.map((w) => w.name));
  const services = new Set(model.services.map((s) => s.name.toLowerCase()));
  const known = (w) => workers.has(w) || services.has(w.toLowerCase());
  const out = [];
  for (const p of model.policies) {
    const seen = new Set();
    for (const r of p.rules.filter((x) => x.worker && !known(x.worker))) {
      if (!seen.has(r.worker)) out.push(issue('worker-undeclared', `policy ${policyWho(p)} runs ${r.worker}, which is not declared`, r.line));
      seen.add(r.worker);
    }
  }
  return out;
}

/**
 * unwritten-command: a command that policies send and no statement writes, once per command. Quiet for a @planned policy and for
 * a worker of an outside system, whose command is the system's own.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(p·r + u·(a + s + x)) where p·r = policy rules, u = rules with an unwritten command, a = actors, s = services, x = system externals (derived by reading the code)
 * - Cyclomatic Complexity (CC): 4 derived; target <= 8
 * - Branch Coverage: 100% derived; target >= 90%
 * - CRAP Score: 4.0 derived; threshold <= 10
 * - Caching: none
 */
function unwrittenCommands(model) {
  const unwritten = (c) => c && c.target && !c.target.els.length; // no target: the name is ambiguous or its context unknown, which other rules report
  const outside = (worker) => Model.prototype.actorKind.call(model, worker) === 'external'; // through the prototype, as in dedupeCoverage
  const seen = new Set();
  const out = [];
  for (const p of model.policies.filter((x) => !(x.annotations || {}).planned)) {
    for (const r of p.rules.filter((x) => unwritten(x.command) && !outside(x.worker))) {
      const { name } = r.command;
      if (!seen.has(name)) out.push(issue('unwritten-command', `policy ${policyWho(p)} sends "${name}", which no statement writes out, so the model does not say what it records. Write it: ${r.worker} -> ${name}(...) with its --[default]--> [event] branch`, r.line));
      seen.add(name);
    }
  }
  return out;
}

/* ---------------------------------------------------------------- slicerm */

function rejectionCoverage(model) {
  const scenarios = [...model.commands, ...model.views].some((x) => x.scenarios.length);
  if (!scenarios) return []; // scenarios are kept elsewhere, so there is nothing to compare against
  const out = [];
  for (const c of model.commands) {
    const own = model.commands.filter((o) => o.name === c.name).flatMap((o) => o.scenarios);
    const text = own.map((s) => `${s.name}\n${s.text}`).join('\n');
    const typed = new Set(own.map((s) => s.steps && s.steps.then && s.steps.then.reject).filter(Boolean));
    for (const b of c.branches) {
      if (b.reject && !typed.has(b.reject) && !new RegExp(`\\b${b.reject}\\b`).test(text)) out.push(issue('rejection-uncovered', `Command "${c.name}" can refuse with ${b.reject}, and no scenario names it`, b.line));
    }
  }
  return out;
}

function routeDuplicates(model) {
  const seen = new Map();
  const add = (kind, item, context) => {
    for (const t of item.triggers) {
      if (!t.route) continue;
      const key = `${context || ''} ${t.route}`;
      if (!seen.has(key)) seen.set(key, []);
      seen.get(key).push({ target: `${kind} "${item.name}"`, route: t.route, line: item.line });
    }
  };
  for (const c of model.commands) add('command', c, c.context);
  for (const v of model.views) add('view', v, v.context);
  const out = [];
  for (const list of seen.values()) {
    const targets = [...new Set(list.map((x) => x.target))];
    if (targets.length < 2) continue;
    const first = list[0].target;
    for (const x of list) if (x.target !== first) out.push(issue('route-duplicate', `${x.route} is also used by ${targets.filter((t) => t !== x.target).join(', ')}`, x.line));
  }
  return out;
}

/* Event Modeling starts an automation from a to-do read model, so pending work is visible and resumable. Same test the board uses to draw an implied one under those rule sets. */
const pascal = (n) => String(n).split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join('');
const policyWorker = (p) => (p.rules.find((r) => r.worker) || {}).worker;
const automationReadsEvent = (model) => model.policies.filter((p) => Model.needsImpliedReadModel(model, p)).map((p) => {
  const ev = p.trigger.event;
  const worker = policyWorker(p);
  const rm = `Pending${pascal(p.name || worker || ev)}`;
  const head = p.name ? `policy ${p.name} = ` : '';
  const who = p.name ? `Automation ${Model.policyName(p)} on "${ev}"` : `Automation on "${ev}"`;
  // "readmodel from [" and "view from [" are parse errors (#180), so those events get only the from [...] form
  const onEvent = ev === 'readmodel' || ev === 'view' ? '' : `"${head}${ev} from [${rm}] -> ..." or `;
  return issue('automation-reads-event', `${who} starts straight from the event. To keep pending work visible and resumable, write a to-do read model such as ${rm}(...) fed by ${ev}, and start from it: ${onEvent}"${head}from [${rm}] -> ..."`, p.line);
});

/* The outside systems that an event declaration names with @source(system="..."). */
const systemsOf = (d) => [].concat((d.annotations && d.annotations.source) || []).map((s) => s.system).filter(Boolean);

/* The outside systems of each event that nothing in the model records and whose declaration names one with @source(system="..."). */
function outsideSystems(model) {
  const by = new Map();
  for (const d of model.declarations) {
    const named = systemsOf(d);
    if (named.length && !model.events.get(d.name).emittedBy.length) by.set(d.name, [...(by.get(d.name) || []), ...named]);
  }
  return by;
}

/* What starts a policy, its event and each read model in from [...], with the outside systems behind it. */
function startsOf(p, systems) {
  const of = (events) => [...new Set(events.flatMap((e) => systems.get(e) || []))];
  const views = p.from.map((f) => f.target).filter(Boolean);
  return [{ from: of([p.trigger.event]) }, ...views.map(({ name, els }) => ({ name, line: els[0].line, from: of(els.flatMap((v) => v.sources.map((s) => s.name))) }))];
}

/* The entry of the processor a policy runs, one per name and context; a policy without one stands for itself. */
function processorOf(processors, p) {
  const worker = policyWorker(p) || Model.policyLabel(p);
  const key = `${p.context}\u0000${worker}`;
  if (!processors.has(key)) processors.set(key, { worker, line: p.line, from: new Set() });
  return processors.get(key);
}

/**
 * translation-many-systems: a read model that starts a processor, or else a processor itself, reads outside events of several systems.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(d + p·f·s) where d = event declarations, p = policies, f = from reads, s = source events of a read model; O(d) when no event names a system (derived by reading the code)
 * - Cyclomatic Complexity (CC): 8 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 8.0 measured; threshold <= 10
 * - Caching: none
 */
function translationSystems(model) {
  const systems = outsideSystems(model);
  if (!systems.size) return [];
  const views = new Map();
  const processors = new Map();
  for (const p of model.policies) {
    const processor = processorOf(processors, p);
    for (const start of startsOf(p, systems)) {
      if (start.name && start.from.length > 1) views.set(`${start.name}:${start.line}`, { ...start, worker: processor.worker });
      else {
        if (processor.from.size < 2) processor.line = p.line; // where the second system comes in
        for (const s of start.from) processor.from.add(s);
      }
    }
  }
  const several = (n, from) => `${n} outside systems: ${quote([...from])}. A translation reads one system, so give each system its own`;
  return [
    ...[...views.values()].map((v) => issue('translation-many-systems', `Read model "${v.name}" starts processor "${v.worker}" and reads events of ${several(v.from.length, v.from)} read model and processor`, v.line)),
    ...[...processors.values()].filter((x) => x.from.size > 1).map((x) => issue('translation-many-systems', `Processor "${x.worker}" starts from events of ${several(x.from.size, x.from)} processor`, x.line)),
  ];
}

module.exports = {
  names,
  keys,
  scheduleIssues, scenarioStepIssues, scenarioFieldIssues, readFieldIssues, eventTypos, readEventIssues, hotspotIssues, acceptIssues, eventContract, dependencyCycles,
  /**
   * The eventmodeling rules that are not checked in core.js, where no-events, view-sources and assumed-events are.
   *
   * # Performance & Risk Budget
   * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
   * - Complexity: O(c·o + v + p·f·v) where c = commands, v = read models, p = policies, o = on facts, f = from reads (automationReadsEvent rescans lists per policy); budget O(model size) (derived by reading the code)
   * - Cyclomatic Complexity (CC): 1 measured; target <= 8
   * - Branch Coverage: 100% measured; target >= 90%
   * - CRAP Score: 1.0 measured; threshold <= 10
   * - Caching: none
   */
  eventmodelingIssues: (model) => [...unsourcedEventFields(model), ...unsourcedViewFields(model), ...sliceShapes(model), ...automationReadsEvent(model), ...translationSystems(model)],
  /**
   * The opinionated rules that are not checked in core.js, where the six about what a command states are.
   *
   * # Performance & Risk Budget
   * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
   * - Complexity: O((c + v)² + c·o·w·p) where c = commands, v = read models, p = policies, o = on facts, w = emitters per event (scenarioCoverage rescans lists per item); budget O(model size) (derived by reading the code)
   * - Cyclomatic Complexity (CC): 1 measured; target <= 8
   * - Branch Coverage: 100% measured; target >= 90%
   * - CRAP Score: 1.0 measured; threshold <= 10
   * - Caching: none
   */
  opinionatedIssues: (model) => [...hotspotOpen(model), ...scenarioCoverage(model), ...dedupeCoverage(model), ...workerUndeclared(model), ...unwrittenCommands(model), ...crossContextReads(model), ...hints(model), ...idCoverage(model)],
  /**
   * All slicerm-profile rules.
   *
   * # Performance & Risk Budget
   * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
   * - Complexity: O(c² + t) where c = commands (rejectionCoverage filters all commands per command), t = triggers; budget O(c + t) (derived by reading the code)
   * - Cyclomatic Complexity (CC): 1 measured; target <= 8
   * - Branch Coverage: 100% measured; target >= 90%
   * - CRAP Score: 1.0 measured; threshold <= 10
   * - Caching: none
   */
  slicermIssues: (model) => [...rejectionCoverage(model), ...routeDuplicates(model)],
};
