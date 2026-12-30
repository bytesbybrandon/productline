'use strict';

/* The parse-only entry (#282): a browser that only parses gets the parser without the rules and the diagram the main entry requires.
 * ruleBoxId(model, policy, i) gives the id of the box that the event model board draws for policy.rules[i], and senderBoxId(model, command)
 * the id of the box above that command of model.commands for the actor that sends it, for a page that needs them before the drawing. */
const { ruleBoxId, senderBoxId } = require('./model');

module.exports = { parse: require('./parser').parse, ruleBoxId, senderBoxId };
