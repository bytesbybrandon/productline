'use strict';

const fs = require('fs');
const path = require('path');
const { KINDS, FORMATS, render } = require('../diagram');
const { buildBoard } = require('../diagram/board');
const { contextNames } = require('../summary');
const { largeModel } = require('../overview');

/* What render needs from the command's options: links, the profile list (repeatable --profile) with the loaded extensions (#160), and the one context to draw (#072). */
const view = (opts) => ({ links: !!opts.links, linkBase: opts.linkBase, profiles: [].concat(opts.profile || []), extensions: opts.extensions, context: opts.context });

/* On a large model drawn whole, one line on stderr that a context can be drawn alone (#072 FR-011). */
const largeNote = (model, opts) => {
  if (!opts.context && largeModel(model)) console.error(`note: this model has ${contextNames(model).length} contexts; --context <name> draws one`);
};

/* A diagram this model cannot draw, or a format it has not; the other files are still written. */
const SKIPS = new Set(['NO_CONTEXTS', 'NO_FLOWS', 'SVG_ONLY']);

module.exports = {
  /**
   * Writes or prints one diagram.
   *
   * # Performance & Risk Budget
   * - Tier: P1 (< 300 ms)
   * - Complexity: O(render) for the chosen kind and format (derived by reading the code)
   * - Cyclomatic Complexity (CC): 5 measured; target <= 12
   * - Branch Coverage: 100% measured; target >= 80%
   * - CRAP Score: 5.0 measured; threshold <= 15
   * - Caching: none
   */
  run(model, opts, kind) {
    try {
      const text = render(model, kind, opts.format, opts.theme, view(opts));
      if (kind === 'eventmodel' || kind === 'timeline') largeNote(model, opts);
      if (opts.out) { fs.writeFileSync(opts.out, text); console.error(`wrote ${opts.out}`); } else process.stdout.write(text);
    } catch (err) {
      console.error(`error: ${err.message}`);
      process.exitCode = 1;
    }
  },
  /**
   * Writes every diagram in every format it has.
   *
   * # Performance & Risk Budget
   * - Tier: P2 (< 2 s)
   * - Complexity: O(k·3·render), k = kinds: every kind in every format it has, each render rebuilding its diagram (derived by reading the code)
   * - Cyclomatic Complexity (CC): 10 measured; target <= 15
   * - Branch Coverage: 86.7% measured; target >= 70%
   * - CRAP Score: 10.2 measured; threshold <= 25
   * - Caching: none
   */
  runAll(model, opts) {
    try {
      buildBoard(model, view(opts)); // an unknown profile stops before anything is written
    } catch (err) {
      console.error(`error: ${err.message}`);
      process.exitCode = 1;
      return;
    }
    largeNote(model, opts);
    const dir = opts.out || 'diagrams';
    fs.mkdirSync(dir, { recursive: true });
    const written = [];
    for (const kind of KINDS) {
      for (const [format, ext] of Object.entries(FORMATS)) {
        try {
          const file = path.join(dir, `${kind}.${ext}`);
          fs.writeFileSync(file, render(model, kind, format, opts.theme, view(opts)));
          written.push(file);
        } catch (err) {
          if (SKIPS.has(err.code)) { console.error(`skipped ${kind}${err.code === 'SVG_ONLY' ? `.${ext}` : ''}: ${err.message}`); if (err.code === 'SVG_ONLY') continue; break; }
          throw err;
        }
      }
    }
    console.log(`wrote ${written.length} files to ${dir}`);
    for (const f of written) console.log(`  ${f}`);
  }
};
