'use strict';

/* The parse and check entry (#420): a page that checks a model and draws nothing gets the rules without the drawing and the exports the main entry requires. */
module.exports = { parse: require('./parser').parse, check: require('./rules').check };
