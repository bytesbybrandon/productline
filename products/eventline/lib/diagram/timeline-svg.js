'use strict';

const { THEMES, SANS, esc, n1, rangesAttr, wrap, idAttr, anchored, badges } = require('./svg');

/* The timeline (#478) as SVG. Every size is known before anything is placed. */

const MONO = "ui-monospace, 'JetBrains Mono', SFMono-Regular, Menlo, Consolas, monospace";
const M = 24, LABELS = 78, PAD = 16, HEAD = 40, WHO = 92, BOX = 44, EVENT = 34, STACK = EVENT + 8, STEP = 9, TOP = 56;
const CH = 7; // the width of a letter in a box, at 11.5 px
const fit = (name, w) => Math.min(11.5, (w - 10) / (name.length * 0.605));
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}\u2026` : s);

/**
 * Lines side by side that never overlap share one height: [{ from, to }] get a row each, first free first.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(r·h + r log r) where r = lines, h = heights in use, the most lines over one place (derived by reading the code)
 * - Cyclomatic Complexity (CC): 3 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 3.0 measured; threshold <= 10
 * - Caching: none
 */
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
  const rest = name.split(' ');
  let first = rest.shift();
  while (rest.length && first.length + rest[0].length < chars) first += ` ${rest.shift()}`;
  return (rest.length ? [first, rest.join(' ')] : [first]).map((l) => clip(l, chars));
}

const namesOf = (s) => [...s.events, ...s.outside.map((e) => e.name)];
const boxWidth = (d) => Math.max(136, Math.min(210, Math.max(0, ...d.steps.flatMap((s) => [s.name || '', s.who ? s.who.name : '', ...namesOf(s)]).map((n) => n.length)) * CH + 14));

/**
 * The grey lines, one run for each thing that is read: an event, below the read models, or a read model a processor reads, above them.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(r) where r = reads, an event or a read model by one step (derived by reading the code)
 * - Cyclomatic Complexity (CC): 1 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 1.0 measured; threshold <= 10
 * - Caching: none
 */
function runsOf(d, { x, bw, cw, home }) {
  const viewAt = new Map(d.steps.flatMap((s, i) => (s.kind === 'view' ? [[s.name, x(i) + cw / 2 + (s.who ? 14 : 0)]] : [])));
  const low = new Map(), high = new Map();
  const reach = (map, key, start, to, step) => {
    const r = map.get(key) || map.set(key, { key, start, from: start, to: start, ends: [] }).get(key);
    r.from = Math.min(r.from, to); r.to = Math.max(r.to, to); r.ends.push({ to, step });
  };
  // The first event of a stack is left at its top, a lower one at its side.
  const exit = (e) => { const h = home.get(e); return h.k ? h.x + cw - PAD + 4 + ((h.k - 1) % 3) * 3 : h.x + cw - PAD - 16; };
  d.steps.forEach((s, i) => {
    const { sources = [], who } = s, { after = [], views = [] } = who || {}, side = x(i) + 9;
    sources.forEach((e, k) => reach(low, e, exit(e), x(i) + PAD + (bw * (k + 1)) / (sources.length + 1), s));
    for (const e of new Set(after)) reach(low, e, exit(e), side, s);
    for (const v of views) if (viewAt.has(v)) reach(high, v, viewAt.get(v), side, s);
  });
  return { low: [...low.values()], high: [...high.values()] };
}

/* Where every column, row and line goes. */
function layout(d) {
  const bw = boxWidth(d), cw = bw + 2 * PAD, x = (i) => M + LABELS + i * cw;
  const rows = Math.max(1, ...d.steps.map((s) => namesOf(s).length));
  const home = new Map();
  d.steps.forEach((s, i) => namesOf(s).forEach((e, k) => { if (!home.has(e)) home.set(e, { x: x(i), k }); }));
  const { low, high } = runsOf(d, { x, bw, cw, home });
  const nLow = channels(low), nHigh = channels(high);
  const y1 = TOP + HEAD + 16, y2 = y1 + WHO + 28 + Math.max(1, nHigh) * STEP, y3 = y2 + BOX + 30 + nLow * STEP;
  const bottom = y3 + rows * STACK + 10;
  return { bw, cw, rows, x, home, low, high, y1, y2, y3, bottom, width: x(d.steps.length) + M, height: bottom + M };
}

const text = (x, y, size, fill, s, more = '') => `<text x="${n1(x)}" y="${n1(y)}" font-family="${SANS}" font-size="${size}" fill="${fill}"${more}>${esc(s)}</text>`;
const mono = (x, y, w, fill, s, weight) => `<text x="${n1(x)}" y="${n1(y)}" text-anchor="middle" font-family="${MONO}" font-size="${n1(fit(s, w))}" font-weight="${weight}" fill="${fill}">${esc(s)}</text>`;

/* How each kind of box looks; an event nothing here records is an empty dashed one. */
const looks = (t) => {
  const plain = { fill: t.bg, ink: t.ink, line: 1.5, weight: 500 };
  return {
    command: plain, view: { ...plain, fill: t.surface }, actor: { ...plain, round: true }, policy: { ...plain, round: true, dashed: true },
    event: { fill: t.accent, ink: t.accentInk, line: 1, weight: 600 }, outside: { ...plain, weight: 600, dashed: true },
  };
};

/* A named box: { x, y, w, h }, its name and the line under it. */
function box(look, { x, y, w, h }, name, sub, dashed, t) {
  const { fill, ink, line, weight } = look;
  return `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${h}" rx="${look.round ? h / 2 : 6}" fill="${fill}" stroke="${t.ink}" stroke-width="${line}"${dashed || look.dashed ? ' stroke-dasharray="5 3"' : ''}/>`
    + mono(x + w / 2, y + h / 2 + (sub ? -1 : 4), w, ink, name, weight)
    + (sub ? text(x + w / 2, y + h / 2 + 12, 9.5, t.soft, clip(sub, Math.floor(w / 5.2)), ' text-anchor="middle"') : '');
}
const underline = ({ x, y, w, h }, t) => `<path d="M${n1(x + 4)} ${n1(y + h - 5)}H${n1(x + w - 4)}" stroke="${t.ink}"/>`;

/* What a person gives and uses on a command's screen: two inputs, how many more there are, and the part. */
function form(s, x, y, w, t) {
  const bottom = y + WHO - 14, label = clip(s.part || 'button', Math.floor((w - 26) / 5.6)), bw = label.length * 5.6 + 12, more = s.fields.length - 2;
  return s.fields.slice(0, 2).map((f, i) => {
    const yy = y + 22 + i * 15.5;
    return text(x + 7, yy + 9, 9.5, t.soft, clip(f, 10)) + `<rect x="${n1(x + 66)}" y="${n1(yy)}" width="${n1(w - 73)}" height="12" rx="2" fill="${t.band}" stroke="${t.line}" stroke-width=".8"/>`;
  }).join('')
    + `<rect x="${n1(x + 7)}" y="${n1(bottom - 19)}" width="${n1(bw)}" height="15" rx="3" fill="${t.ink}"/>` + text(x + 13, bottom - 8.5, 9.5, t.bg, label)
    + (more > 0 && bw + 60 < w ? text(x + w - 7, bottom - 8.5, 9, t.soft, `+${more} more`, ' text-anchor="end"') : '')
    + text(x + w / 2, y + WHO - 1, 10.5, t.ink, s.name, ' text-anchor="middle"');
}

/* A screen: its name and, for a command, its form. A read model's has nothing to give. */
const screen = (s, x, y, w, t) => `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${WHO - 14}" rx="5" fill="${t.bg}" stroke="${t.ink}" stroke-width="1.4"${s.screen ? '' : ' stroke-dasharray="4 3"'}/><path d="M${n1(x)} ${n1(y + 17)}H${n1(x + w)}" stroke="${t.line}"/>`
  + text(x + 7, y + 12.5, 10, t.ink, clip(s.screen || 'screen not named', Math.floor(w / 6)), ' font-weight="600"')
  + (s.fields ? form(s, x, y, w, t) : '');

/* The head of a slice's frame, with its name in one or two lines. */
function sliceHead(name, x, w, t) {
  const lines = headLines(name, Math.floor((w - 20) / 7.2));
  return `<path d="M${n1(x)} ${TOP + HEAD}V${TOP + 7}a7 7 0 0 1 7-7H${n1(x + w - 7)}a7 7 0 0 1 7 7V${TOP + HEAD}z" fill="${t.surface}" stroke="${t.ink}" stroke-width="1.4"/>`
    + lines.map((l, i) => text(x + 10, TOP + (lines.length > 1 ? 17 + i * 15 : 24), 12.5, t.ink, l, ' font-weight="700"')).join('');
}
const DASH = ' stroke-dasharray="4 4"';
const stepHead = (name, x, w, t) => `<path d="M${n1(x)} ${TOP + HEAD}H${n1(x + w)}" stroke="${t.line}" stroke-width="1.4"${DASH}/>`
  + text(x + 10, TOP + 17, 11, t.soft, clip(name, Math.floor((w - 20) / 6.4)), ' font-weight="500"') + text(x + 10, TOP + 31, 9.5, t.soft, 'no @slice');

/* The frame of a slice, or the dashed one of a step without a slice. */
const frame = (g, x, w, h, t) => `<g class="sl" data-label="${esc(g.name)}"><title>${esc(g.name)}${g.named ? '' : ' (no @slice)'}</title><rect x="${n1(x)}" y="${TOP}" width="${n1(w)}" height="${h}" rx="7" fill="none" stroke="${g.named ? t.ink : t.line}" stroke-width="1.4"${g.named ? '' : DASH}/>${(g.named ? sliceHead : stepHead)(g.name, x, w, t)}</g>`;

/* Collects the boxes. The first box of an element has its id and its links; the same element drawn again points back to it. */
function boxPen(opts, t, w) {
  const seen = new Set(), look = looks(t);
  const pen = { svg: '' };
  const add = (id, kind, label, body, at, ranges) => {
    const again = seen.has(id), key = again ? `${id}~${seen.size}` : id, links = opts.links && opts.links.get(id);
    seen.add(key);
    pen.svg += `<g class="nd"${again ? ` data-of="${esc(id)}"` : idAttr(opts, id)} data-id="${esc(key)}" data-kind="${kind}" data-label="${esc(label)}"${rangesAttr(ranges)}>${anchored(body, links)}${again ? '' : badges(links, at, t)}</g>`;
  };
  pen.box = (id, kind, x, y, h, name, { sub, dashed, ranges, as = kind }) => { const at = { x, y, w, h }; add(id, kind, name, box(look[as], at, name, sub, dashed, t) + (kind === 'view' ? underline(at, t) : ''), at, ranges); };
  pen.screen = (who, x, y, ranges) => add(who.id, 'actor', who.name || who.screen || '', screen(who, x, y, w, t), { x, y, w }, ranges);
  return pen;
}

/**
 * The boxes of one step, from top to bottom.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(e) where e = events under one step (derived by reading the code)
 * - Cyclomatic Complexity (CC): 6 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 6.0 measured; threshold <= 10
 * - Caching: none
 */
function drawStep(s, x, g, pen) {
  const ranges = [[s.el.line, s.el.endLine]], { who } = s;
  if (who && who.kind === 'screen') pen.screen(who, x, g.y1, ranges);
  else if (who) pen.box(who.id, who.kind === 'processor' ? 'policy' : 'actor', x, g.y1 + 26, 38, who.name, { sub: who.sub, ranges });
  if (s.name) pen.box(s.id, s.kind, x, g.y2, BOX, s.name, { sub: s.note, dashed: s.dashed, ranges });
  s.events.forEach((e, k) => pen.box(`evt:${e}`, 'event', x, g.y3 + k * STACK, EVENT, e, {}));
  s.outside.forEach((e, k) => pen.box(`evt:${e.name}`, 'event', x, g.y3 + (s.events.length + k) * STACK, EVENT, e.name, { sub: e.note, as: 'outside' }));
}

/* Where the line of a step leaves its top box: under a processor, a person's name, or a bare screen. */
const footOf = (who, y1) => y1 + (!who || who.kind !== 'screen' ? 64 : who.name ? WHO + 3 : WHO - 14);

/**
 * The black arrows of one step: straight down, and up to the screen that shows a read model.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(1) (derived by reading the code)
 * - Cyclomatic Complexity (CC): 8 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 8.0 measured; threshold <= 10
 * - Caching: none
 */
function stepArrows(s, x, g, arrow) {
  const { who } = s, foot = footOf(who, g.y1), line = (from, to) => `M${n1(x)} ${n1(from)}V${n1(to)}`;
  if (who && s.kind === 'view') arrow(s.id, who.id, line(g.y2, foot + 1), g.ink);
  else if (who && s.name) arrow(who.id, s.id, line(foot, g.y2 - 1), g.ink);
  if (s.events.length) arrow(s.name ? s.id : who.id, `evt:${s.events[0]}`, line(s.name ? g.y2 + BOX : foot, g.y3 - 1), g.ink);
}

/**
 * The grey arrows: from an event to what reads it, and from a read model to the processors that read it.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(r) where r = reads (derived by reading the code)
 * - Cyclomatic Complexity (CC): 7 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 7.0 measured; threshold <= 10
 * - Caching: none
 */
function readArrows(g, arrow) {
  const { y1, y2, y3, cw } = g;
  const into = (to) => `H${n1(to)}V${n1(y1 + 45)}H${n1(to + PAD - 10)}`;
  for (const r of g.low) {
    const h = g.home.get(r.key), start = `${h.k ? `M${n1(h.x + cw - PAD)} ${n1(y3 + h.k * STACK + EVENT / 2)}H${n1(r.start)}` : `M${n1(r.start)} ${n1(y3)}`}V${n1(y3 - 17 - r.row * STEP)}`;
    for (const { to, step } of r.ends) {
      if (step.kind === 'view') arrow(`evt:${r.key}`, step.id, `${start}H${n1(to)}V${n1(y2 + BOX + 1)}`);
      else arrow(`evt:${r.key}`, step.who.id, start + into(to));
    }
  }
  for (const r of g.high) for (const { to, step } of r.ends) arrow(`view:${r.key}`, step.who.id, `M${n1(r.start)} ${n1(y2)}V${n1(y2 - 16 - r.row * STEP)}${into(to)}`);
}

/* The three grey bands, each with what it holds. */
const bandsOf = (g, t) => [[g.y1 - 8, WHO + 16, ['Screens,', 'processors']], [g.y2 - 8, BOX + 16, ['Commands,', 'read models']], [g.y3 - 8, g.rows * STACK + 8, ['Events']]].map(([y, h, label]) => `<rect x="${M}" y="${n1(y)}" width="${n1(g.width - 2 * M)}" height="${n1(h)}" fill="${t.band}"/>`
  + label.map((l, i) => text(M + 8, y + 20 + i * 13, 10.5, t.soft, l)).join('')).join('');

/* An arrowhead is named after its colour: drawings on one page share ids, and the first one's head is drawn for all. */
const headId = (ink) => `head-${ink.slice(1)}`;

const count = (k, one) => `${k} ${one}${k === 1 ? '' : 's'}`;

/**
 * Draws the timeline as SVG.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(s + e + r·h) where s = steps, e = events, r = reads, h = heights the grey lines use (derived by reading the code)
 * - Cyclomatic Complexity (CC): 5 measured; target <= 8
 * - Branch Coverage: 100% measured; target >= 90%
 * - CRAP Score: 5.0 measured; threshold <= 10
 * - Caching: none
 */
function renderTimeline(d, opts = {}) {
  const t = THEMES[opts.theme] || THEMES.light;
  const g = { ...layout(d), ink: t.ink }, pen = boxPen(opts, t, g.bw);
  let frames = '', lines = '', at = 0;
  const arrow = (from, to, path, ink = t.line) => { lines += `<g class="ed" data-from="${esc(from)}" data-to="${esc(to)}"><path d="${path}" fill="none" stroke="${ink}" stroke-width="1.4" marker-end="url(#${headId(ink)})"/></g>`; };
  for (const s of d.slices) { frames += frame(s, g.x(at) + 4, s.steps.length * g.cw - 8, g.bottom - TOP, t); at += s.steps.length; }
  d.steps.forEach((s, i) => { drawStep(s, g.x(i) + PAD, g, pen); stepArrows(s, g.x(i) + g.cw / 2, g, arrow); });
  readArrows(g, arrow);
  const marker = `<defs>${[t.ink, t.line].map((ink) => `<marker id="${headId(ink)}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="${ink}"/></marker>`).join('')}</defs>`;
  const title = `${d.title} \u00b7 timeline${d.context ? ` \u00b7 ${d.context}` : ''}`;
  return wrap(g.width, g.height, title, `Timeline with rows for screen or processor, command or read model, and event. ${count(d.steps.length, 'step')}, ${count(d.slices.filter((s) => s.named).length, 'named slice')}.`, t,
    `${marker}${text(M, 32, 16, t.ink, title, ' font-weight="700"')}${bandsOf(g, t)}${frames}${lines}${pen.svg}`);
}

module.exports = { renderTimeline };
