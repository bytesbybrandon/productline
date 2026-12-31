'use strict';

const { buildBoard, boardToGraph } = require('./board');
const { renderBoard } = require('./svg');
const { renderGraph } = require('./graph');
const { toMermaid, toDot } = require('./export');
const { BUILDERS } = require('./system');
const { buildTimeline } = require('./timeline');
const { renderTimeline } = require('./timeline-svg');
const { KINDS, FORMATS, systemName } = require('./kinds');
const { linkMap, sourceRanges } = require('./links');
const { checkContext } = require('../summary');

/* The boxes of this diagram that lead somewhere: { boxId: [ { href, title } ] }. */
function resolveLinks(model, kind, format, opts) {
  const base = opts.linkBase || '';
  const href = opts.href || ((t) => t.url || `${base}${t.diagram}.${FORMATS[format]}${t.node ? `#${encodeURIComponent(t.node).replace(/%3A/g, ':')}` : ''}`);
  const out = new Map();
  for (const [id, targets] of Object.entries(linkMap(model, kind)[kind] || {})) out.set(id, targets.map((t) => ({ href: href(t), title: `Open ${t.label}`, target: t })));
  return out;
}

const asText = (format, graph, links) => (format === 'mermaid' ? toMermaid : toDot)(graph, links);

/* The timeline (#478) is a drawing of its own, not a graph, so there is no text form of it. */
function timeline(model, format, theme, opts) {
  if (format !== 'svg') throw Object.assign(new Error(`the timeline is drawn as svg only, not as ${format}`), { code: 'SVG_ONLY' });
  return renderTimeline(buildTimeline(model, opts), { theme, links: opts.links ? resolveLinks(model, 'timeline', format, opts) : null });
}

/* The board is shared by every caller of buildBoard, so a caller's own name goes on a copy. */
const named = (model, opts, board) => ({ ...board, title: systemName(model, opts, board.title) });

/* Returns the diagram as text. Throws an Error with .code NO_CONTEXTS or NO_FLOWS when there is nothing to draw, and SVG_ONLY for the timeline in another format.
   opts.links turns on links between diagrams: each box that leads somewhere becomes a link, to <diagram>.<ext>#<box>
   beside the file (opts.linkBase prefixes that, opts.href replaces how a target becomes an address). */
/**
 * Renders one diagram in one format.
 *
 * # Performance & Risk Budget
 * - Tier: P0 (edit loop: parse + check + board < 50 ms at 30 kB)
 * - Complexity: O(Build + Draw) for the chosen kind; with opts.links add a linkMap (every diagram; the timeline only when it is drawn or an @link leads to it); a system diagram SVG adds a sourceRanges (that diagram again) (derived by reading the code)
 * - Cyclomatic Complexity (CC): 13 measured; target <= 8, over budget
 * - Branch Coverage: 95.5% measured; target >= 90%
 * - CRAP Score: 13.0 measured; threshold <= 10, over budget
 * - Caching: none; the links and ranges inventories are rebuilt per call
 */
function render(model, kind, format = 'svg', theme = 'light', opts = {}) {
  if (!KINDS.includes(kind)) throw new Error(`Unknown diagram "${kind}". Choose one of: ${KINDS.join(', ')}`);
  if (!FORMATS[format]) throw new Error(`Unknown format "${format}". Choose one of: ${Object.keys(FORMATS).join(', ')}`);
  checkContext(model, opts);
  if (kind === 'timeline') return timeline(model, format, theme, opts);
  const diagram = kind === 'eventmodel' ? named(model, opts, buildBoard(model, { showUnused: opts.showUnused !== false, profile: opts.profile, profiles: opts.profiles, extensions: opts.extensions, context: opts.context })) : BUILDERS[kind](model, opts);
  const links = opts.links ? resolveLinks(model, kind, format, opts) : null;
  if (format === 'svg') return (kind === 'eventmodel' ? renderBoard : renderGraph)(diagram, { theme, links, ranges: kind === 'eventmodel' ? null : sourceRanges(model, kind) });
  const graph = kind === 'eventmodel' ? boardToGraph(diagram) : diagram;
  return asText(format, graph, links);
}

module.exports = { KINDS, FORMATS, render, checkContext };
