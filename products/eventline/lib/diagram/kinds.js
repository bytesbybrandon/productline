'use strict';

const KINDS = ['eventmodel', 'timeline', 'context', 'contextmap', 'flow'];
const FORMATS = { svg: 'svg', mermaid: 'mmd', dot: 'dot' };
/* How a diagram is named to a person, in a link's tooltip. */
const NAMES = { eventmodel: 'event model', timeline: 'timeline', context: 'system context', contextmap: 'context map', flow: 'flow diagram' };

module.exports = { KINDS, FORMATS, NAMES };
