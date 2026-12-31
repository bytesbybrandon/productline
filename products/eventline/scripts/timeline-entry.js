'use strict';

/* The entry of site/timeline.js (#478): what the timeline's stubs in site/eventline.js forward to. Not part of the npm package. */
module.exports = { ...require('../lib/diagram/timeline'), ...require('../lib/diagram/timeline-svg') };
