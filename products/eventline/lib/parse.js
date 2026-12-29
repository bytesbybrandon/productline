'use strict';

/* The parse-only entry (#282): a browser that only parses gets the parser without the rules and the diagram the main entry requires.
 * ruleBoxId(model, policy, i) gives the id of the box that the event model board draws for policy.rules[i], for a page that needs it before the drawing. */
module.exports = { parse: require('./parser').parse, ruleBoxId: require('./model').ruleBoxId };
