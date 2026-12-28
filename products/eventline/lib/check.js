'use strict';

/* The parse and check entry (#420): a page that checks a model and shows no diagram gets the rules without the SVG drawing and the Mermaid and DOT exports the main entry requires. */
module.exports = { parse: require('./parser').parse, check: require('./rules').check };
