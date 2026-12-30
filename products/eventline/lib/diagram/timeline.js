'use strict';

const Model = require('../model');
const { THEMES, SANS, esc, n1, rangesAttr, wrap } = require('./svg');

/*
 * The timeline (#478): one column for each step, its slice's name on top, and one straight line down.
 * A step is a command, a read model, or a policy that records events itself. Steps with one @slice stand
 * side by side, where the first of them is written. Everything drawn is stated by the model.
 */

const MONO = "ui-monospace, 'JetBrains Mono', SFMono-Regular, Menlo, Consolas, monospace";
const nameOf = (a) => { const s = [].concat((a && a.slice) || [])[0]; return s ? (typeof s === 'string' ? s : (s._ || [])[0]) || null : null; };
const when = (p) => p.trigger.schedule || 'processor';
const events = (list) => [...new Set(list.map((e) => e.event))];

/* Who starts a step: the processor of a policy, a screen, or a person or system without one. */
function starter(model, cmd, running) {
  const pols = running.get(`${cmd.actor}\u0000${Model.box(model, 'command', cmd)}`);
  if (pols) return { kind: 'processor', name: cmd.actor, sub: when(pols[0]), views: pols.flatMap((p) => p.from.map((f) => Model.refBox(f) || f.name)), after: pols.map((p) => p.trigger.event).filter(Boolean) };
  const ui = cmd.triggers.find((t) => t.type === 'ui');
  const kind = model.actorKind(cmd.actor);
  if (ui || (kind === 'actor' && !cmd.triggers.length)) return { kind: 'screen', name: cmd.actor, screen: ui && ui.name, part: ui && ui.part, fields: cmd.paramDefs.map((p) => p.name) };
  const [t] = cmd.triggers;
  return { kind: 'system', name: cmd.actor, sub: kind === 'external' ? 'outside system' : kind === 'service' ? 'service' : t ? t.name || t.route || t.type : '' };
}

/* The model as steps, grouped by slice, in the order it is written. */
function buildTimeline(model) {
  const running = new Map();
  const steps = [];
  for (const p of model.policies) {
    p.rules.forEach((r) => {
      const key = r.command && `${r.worker}\u0000${Model.refBox(r.command) || r.command.name}`;
      if (key) running.set(key, [...(running.get(key) || []), p]);
      else steps.push({ kind: 'policy', id: `pol:${p.line}`, name: null, el: p, who: { kind: 'processor', name: r.worker || Model.policyLabel(p), sub: when(p), views: p.from.map((f) => Model.refBox(f) || f.name), after: p.trigger.event ? [p.trigger.event] : [] }, events: events(r.emits) });
    });
  }
  for (const c of model.commands) steps.push({ kind: 'command', id: `cmd:${Model.box(model, 'command', c)}`, name: Model.box(model, 'command', c), el: c, who: starter(model, c, running), events: events(Model.recordings(c).flatMap((b) => b.emits)), planned: 'planned' in c.annotations });
  for (const v of model.views) steps.push({ kind: 'view', id: `view:${Model.box(model, 'view', v)}`, name: Model.box(model, 'view', v), el: v, who: null, events: [], sources: [...new Set(v.sources.map((s) => s.name))], planned: 'planned' in v.annotations });
  steps.sort((a, b) => a.el.line - b.el.line);
  const slices = [];
  const named = new Map();
  for (const s of steps) {
    const slice = nameOf(s.el.annotations);
    if (slice && named.has(slice)) { named.get(slice).steps.push(s); continue; }
    const g = { named: !!slice, name: slice || s.name || s.who.name, steps: [s] };
    if (slice) named.set(slice, g);
    slices.push(g);
  }
  const ordered = slices.flatMap((g) => g.steps);
  const recorded = new Set(ordered.flatMap((s) => s.events));
  const read = ordered.flatMap((s) => [...(s.sources || []), ...((s.who && s.who.after) || [])]);
  return { title: model.system ? model.system.name : 'Model', slices, steps: ordered, outside: [...new Set(read)].filter((e) => !recorded.has(e)) };
}

/* ---------- the drawing: every size is known before anything is placed ---------- */

const M = 24, LABELS = 78, PAD = 16, HEAD = 40, WHO = 92, BOX = 44, EVENT = 34, STACK = EVENT + 8, STEP = 9, TOP = 56;
const CH = 7; // the width of a letter in a box, at 11.5 px
const fit = (name, w) => Math.min(11.5, (w - 10) / (name.length * 0.605));
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}\u2026` : s);

/* Lines side by side that never overlap share one height: [{ from, to }] get a row each, first free first. */
function channels(runs) {
  const ends = [];
  for (const r of [...runs].sort((a, b) => a.from - b.from)) {
    let c = ends.findIndex((end) => end < r.from - 6);
    if (c < 0) c = ends.length;
    ends[c] = r.to;
    r.row = c;
  }
  return ends.length;
}

/* A slice's name in two lines at most. */
function headLines(name, chars) {
  const lines = [''];
  for (const w of name.split(' ')) {
    const at = lines.length - 1;
    if (lines[at] && lines[at].length + w.length + 1 > chars && at === 0) lines.push(w);
    else lines[at] += (lines[at] ? ' ' : '') + w;
  }
  return lines.map((l) => clip(l, chars));
}

/* Where every column, row and line goes. */
function layout(d) {
  const longest = Math.max(0, ...d.steps.flatMap((s) => [s.name || '', s.who ? s.who.name : '', ...s.events]).concat(d.outside).map((n) => n.length));
  const bw = Math.max(136, Math.min(210, longest * CH + 14));
  const cw = bw + 2 * PAD;
  const deep = Math.max(1, ...d.steps.map((s) => s.events.length));
  const rows = d.outside.length ? Math.max(deep, Math.min(3, d.outside.length)) : deep;
  const off = Math.ceil(d.outside.length / rows);
  const x = (i) => M + LABELS + (i + off) * cw;
  const home = new Map();
  d.outside.forEach((e, k) => home.set(e, { x: M + LABELS + Math.floor(k / rows) * cw, k: k % rows }));
  d.steps.forEach((s, i) => s.events.forEach((e, k) => { if (!home.has(e)) home.set(e, { x: x(i), k }); }));
  const viewAt = new Map(d.steps.flatMap((s, i) => (s.kind === 'view' ? [[s.name, x(i)]] : [])));
  // One run for each event that is read, below the read models, and one for each read model a processor reads, above them.
  const low = new Map(), high = new Map();
  const reach = (map, key, start, to, end) => { const r = map.get(key) || map.set(key, { key, start, from: start, to: start, ends: [] }).get(key); r.from = Math.min(r.from, to); r.to = Math.max(r.to, to); r.ends.push(end); };
  const exit = (h) => (h.k ? h.x + cw - PAD + 4 + ((h.k - 1) % 3) * 3 : h.x + cw - PAD - 16);
  d.steps.forEach((s, i) => {
    (s.sources || []).forEach((e, k) => { const to = x(i) + PAD + (bw * (k + 1)) / (s.sources.length + 1); reach(low, e, exit(home.get(e)), to, { to, step: s }); });
    if (!s.who || !s.who.views) return;
    for (const e of new Set(s.who.after)) reach(low, e, exit(home.get(e)), x(i) + 9, { to: x(i) + 9, step: s });
    for (const v of new Set(s.who.views)) if (viewAt.has(v)) { const at = viewAt.get(v) + cw / 2; reach(high, v, at, x(i) + 9, { to: x(i) + 9, step: s }); }
  });
  const nLow = channels([...low.values()]), nHigh = channels([...high.values()]);
  const y1 = TOP + HEAD + 16, y2 = y1 + WHO + 28 + Math.max(1, nHigh) * STEP, y3 = y2 + BOX + 30 + nLow * STEP;
  const bottom = y3 + rows * STACK + 10;
  return { bw, cw, off, rows, x, home, exit, low, high, y1, y2, y3, bottom, width: x(d.steps.length) + M, height: bottom + M };
}

const text = (x, y, size, fill, s, more = '') => `<text x="${n1(x)}" y="${n1(y)}" font-family="${SANS}" font-size="${size}" fill="${fill}"${more}>${esc(s)}</text>`;
const mono = (x, y, w, fill, s, weight) => `<text x="${n1(x)}" y="${n1(y)}" text-anchor="middle" font-family="${MONO}" font-size="${n1(fit(s, w))}" font-weight="${weight}" fill="${fill}">${esc(s)}</text>`;

/* A named box: a command, a read model, an event, or a rounded one for a processor or a system. */
function box(kind, x, y, w, h, name, sub, dashed, t) {
  const event = kind === 'event', out = event && dashed;
  const fill = event && !out ? t.accent : kind === 'view' ? t.surface : t.bg;
  const ink = event && !out ? t.accentInk : t.ink;
  const round = kind === 'policy' || kind === 'actor';
  return `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${h}" rx="${round ? h / 2 : 6}" fill="${fill}" stroke="${t.ink}" stroke-width="${event && !out ? 1 : 1.5}"${dashed || kind === 'policy' ? ' stroke-dasharray="5 3"' : ''}/>`
    + (kind === 'view' ? `<path d="M${n1(x + 4)} ${n1(y + h - 5)}H${n1(x + w - 4)}" stroke="${t.ink}"/>` : '')
    + mono(x + w / 2, y + h / 2 + (sub ? -1 : 4), w, ink, name, event ? 600 : 500)
    + (sub ? text(x + w / 2, y + h / 2 + 12, 9.5, t.soft, clip(sub, Math.floor(w / 5.2)), ' text-anchor="middle"') : '');
}

/* A screen: its name, the first two things a person gives, and the part they use. */
function screen(s, x, y, w, t) {
  const h = WHO - 14, line = (yy) => `<path d="M${n1(x)} ${n1(yy)}H${n1(x + w)}" stroke="${t.line}"/>`;
  let o = `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${h}" rx="5" fill="${t.bg}" stroke="${t.ink}" stroke-width="1.4"${s.screen ? '' : ' stroke-dasharray="4 3"'}/>${line(y + 17)}`
    + text(x + 7, y + 12.5, 10, t.ink, clip(s.screen || 'screen not named', Math.floor(w / 6)), ' font-weight="600"');
  s.fields.slice(0, 2).forEach((f, i) => {
    const yy = y + 22 + i * 15.5;
    o += text(x + 7, yy + 9, 9.5, t.soft, clip(f, 10)) + `<rect x="${n1(x + 66)}" y="${n1(yy)}" width="${n1(w - 73)}" height="12" rx="2" fill="${t.band}" stroke="${t.line}" stroke-width=".8"/>`;
  });
  const label = clip(s.part || 'button', Math.floor((w - 26) / 5.6)), bw = label.length * 5.6 + 12, more = s.fields.length - 2;
  o += `<rect x="${n1(x + 7)}" y="${n1(y + h - 19)}" width="${n1(bw)}" height="15" rx="3" fill="${t.ink}"/>` + text(x + 13, y + h - 8.5, 9.5, t.bg, label);
  if (more > 0 && bw + 60 < w) o += text(x + w - 7, y + h - 8.5, 9, t.soft, `+${more} more`, ' text-anchor="end"');
  return o + text(x + w / 2, y + WHO - 1, 10.5, t.ink, s.name, ' text-anchor="middle"');
}

function frame(g, x, w, h, t) {
  const dash = g.named ? '' : ' stroke-dasharray="4 4"', ink = g.named ? t.ink : t.line;
  const lines = headLines(g.name, Math.floor((w - 20) / (g.named ? 7.2 : 6.4))), two = lines.length > 1 || !g.named;
  return `<g class="sl" data-label="${esc(g.name)}"><title>${esc(g.name)}${g.named ? '' : ' (no @slice)'}</title><rect x="${n1(x)}" y="${TOP}" width="${n1(w)}" height="${h}" rx="7" fill="none" stroke="${ink}" stroke-width="1.4"${dash}/>`
    + (g.named ? `<path d="M${n1(x)} ${TOP + HEAD}V${TOP + 7}a7 7 0 0 1 7-7H${n1(x + w - 7)}a7 7 0 0 1 7 7V${TOP + HEAD}z" fill="${t.surface}" stroke="${ink}" stroke-width="1.4"/>` : `<path d="M${n1(x)} ${TOP + HEAD}H${n1(x + w)}" stroke="${ink}" stroke-width="1.4"${dash}/>`)
    + (g.named ? lines.map((l, i) => text(x + 10, TOP + (two ? 17 + i * 15 : 24), 12.5, t.ink, l, ' font-weight="700"')).join('')
      : text(x + 10, TOP + 17, 11, t.soft, clip(g.name, Math.floor((w - 20) / 6.4)), ' font-weight="500"') + text(x + 10, TOP + 31, 9.5, t.soft, 'no @slice')) + '</g>';
}

/* Draws the timeline as SVG. */
function renderTimeline(d, opts = {}) {
  const t = THEMES[opts.theme] || THEMES.light;
  const g = layout(d);
  const { bw, cw, x, y1, y2, y3 } = g;
  let bands = '', frames = '', lines = '', boxes = '', at = 0;
  for (const [y, h, label] of [[y1 - 8, WHO + 16, ['Screens,', 'processors']], [y2 - 8, BOX + 16, ['Commands,', 'read models']], [y3 - 8, g.rows * STACK + 8, ['Events']]]) {
    bands += `<rect x="${M}" y="${n1(y)}" width="${n1(g.width - 2 * M)}" height="${n1(h)}" fill="${t.band}"/>` + label.map((l, i) => text(M + 8, y + 20 + i * 13, 10.5, t.soft, l)).join('');
  }
  for (const s of d.slices) { frames += frame(s, x(at) + 4, s.steps.length * cw - 8, g.bottom - TOP, t); at += s.steps.length; }
  const seen = new Set();
  const node = (id, kind, label, body, ranges) => { const again = seen.has(id); seen.add(id); boxes += `<g class="nd" data-id="${esc(again ? `${id}~${seen.size}` : id)}"${again ? ` data-of="${esc(id)}"` : ''} data-kind="${kind}" data-label="${esc(label)}"${rangesAttr(ranges)}>${body}</g>`; if (again) seen.add(`${id}~${seen.size}`); };
  const arrow = (from, to, path, ink) => { lines += `<g class="ed" data-from="${esc(from)}" data-to="${esc(to)}"><path d="${path}" fill="none" stroke="${ink ? t.ink : t.line}" stroke-width="1.4" marker-end="url(#${ink ? 'ink' : 'arr'})"/></g>`; };
  const eventAt = (e, xx, k, out) => node(`evt:${e}`, 'event', e, box('event', xx + PAD, y3 + k * STACK, bw, EVENT, e, out ? 'nothing here records it' : '', out, t));
  for (const e of d.outside) eventAt(e, g.home.get(e).x, g.home.get(e).k, true);
  const whoId = (s) => `act:${s.id}`;
  d.steps.forEach((s, i) => {
    const xx = x(i), cx = xx + cw / 2, lines_ = [[s.el.line, s.el.endLine]];
    if (s.who) node(whoId(s), s.who.kind === 'processor' ? 'policy' : 'actor', s.who.name, s.who.kind === 'screen' ? screen(s.who, xx + PAD, y1, bw, t) : box(s.who.kind === 'processor' ? 'policy' : 'actor', xx + PAD, y1 + 26, bw, 38, s.who.name, s.who.sub, false, t), lines_);
    if (s.name) node(s.id, s.kind, s.name, box(s.kind, xx + PAD, y2, bw, BOX, s.name, s.planned ? 'planned' : '', s.planned, t), lines_);
    s.events.forEach((e, k) => eventAt(e, xx, k, false));
    const foot = y1 + (s.who && s.who.kind === 'screen' ? WHO + 3 : 64);
    if (s.name && s.who) arrow(whoId(s), s.id, `M${n1(cx)} ${n1(foot)}V${n1(y2 - 1)}`, true);
    if (s.events.length) arrow(s.name ? s.id : whoId(s), `evt:${s.events[0]}`, `M${n1(cx)} ${n1(s.name ? y2 + BOX : foot)}V${n1(y3 - 1)}`, true);
  });
  const into = (to) => `H${n1(to)}V${n1(y1 + 45)}H${n1(to + PAD - 10)}`;
  for (const r of g.low.values()) {
    const h = g.home.get(r.key), cy = y3 - 17 - r.row * STEP;
    const start = h.k ? `M${n1(h.x + cw - PAD)} ${n1(y3 + h.k * STACK + EVENT / 2)}H${n1(r.start)}V${n1(cy)}` : `M${n1(r.start)} ${n1(y3)}V${n1(cy)}`;
    for (const e of r.ends) arrow(`evt:${r.key}`, e.step.kind === 'view' ? e.step.id : whoId(e.step), start + (e.step.kind === 'view' ? `H${n1(e.to)}V${n1(y2 + BOX + 1)}` : into(e.to)));
  }
  for (const r of g.high.values()) for (const e of r.ends) arrow(`view:${r.key}`, whoId(e.step), `M${n1(r.start)} ${n1(y2)}V${n1(y2 - 16 - r.row * STEP)}${into(e.to)}`);
  const ink = `<defs><marker id="ink" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="${t.ink}"/></marker></defs>`;
  const n = d.slices.filter((s) => s.named).length, count = (k, one) => `${k} ${one}${k === 1 ? '' : 's'}`;
  return wrap(g.width, g.height, `${d.title} timeline`, `Timeline with rows for screen or processor, command or read model, and event. ${count(d.steps.length, 'step')}, ${count(n, 'named slice')}.`, t,
    `${ink}${text(M, 32, 16, t.ink, `${d.title} \u00b7 timeline`, ' font-weight="700"')}${bands}${frames}${lines}${boxes}`);
}

module.exports = { buildTimeline, renderTimeline };
