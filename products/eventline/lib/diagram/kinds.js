'use strict';

const KINDS = ['eventmodel', 'timeline', 'context', 'contextmap', 'flow'];
const FORMATS = { svg: 'svg', mermaid: 'mmd', dot: 'dot' };
/* How a diagram is named to a person, in a link's tooltip. */
const NAMES = { eventmodel: 'event model', timeline: 'timeline', context: 'system context', contextmap: 'context map', flow: 'flow diagram' };

/* What a diagram calls the system: the model's own name for it, else the name the caller knows the model by
   (opts.systemName, such as a project's), else the word that the tool uses alone. */
const systemName = (model, opts, word = 'System') => (model.system ? model.system.name : opts.systemName || word);

module.exports = { KINDS, FORMATS, NAMES, systemName };
