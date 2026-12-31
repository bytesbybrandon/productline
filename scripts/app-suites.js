'use strict';

/* Picks the browser suites of products/productline/app that ci.yml runs, as a JSON job matrix.
 * Usage: node scripts/app-suites.js [file], where file lists the changed paths, one per line; without it every suite runs.
 * A suite is left out only when every changed path is known not to reach its app. A path no rule names runs every suite,
 * so shared app code, the lockfile, packages/, the engines and the workflows need no rule.
 */
const fs = require('fs');

const APP = 'products/productline/app/';
// archline's suite takes over 7 minutes and productline's 15 to 18, so each is split in three. --fully-parallel splits them by test,
// not by file, because a few files hold much of the time; the configs still run one worker, and no test may need another to run first.
const split = (suite, script) => [1, 2, 3].map((n) => ({ suite, name: `${suite}-${n}`, run: `npm run ${script} -- --fully-parallel --shard=${n}/3` }));
const JOBS = [
  ...split('archline', 'e2e'),
  ...split('productline', 'e2e:productline'),
  { suite: 'frontline', name: 'frontline', run: 'npm run e2e:frontline' },
  { suite: 'eventline', name: 'eventline', run: 'npm run e2e:eventline' },
  // Undo, focus and saving, where the browsers differ.
  ...['archline', 'productline', 'frontline', 'eventline'].map((suite) => ({ suite, name: `${suite}-firefox-webkit`, run: `npm run e2e:firefox-webkit -- --project='${suite}-*'` })),
];

// What only one app's build holds: FORBIDDEN in the app's vite.config.ts keeps each path out of the other builds,
// and test/app-suites.test.js checks this list against it. A path ending in / is a folder.
const ONLY = {
  archline: ['src/route-tables/archline.tsx', 'src/pages/Landing.tsx', 'src/pages/Docs.tsx'],
  productline: [
    'src/route-tables/productline.tsx',
    'src/pages/Project.tsx',
    'src/lib/words.ts',
    ...['ArchitecturePage', 'ArchitectureSide', 'Logo', 'OnScreens', 'ProductlineBar', 'ScreensPage', 'ScreensSide', 'SideSwitch', 'SidesPanel', 'SidesSay', 'TextFiles'].map((name) => `src/components/productline/${name}.tsx`),
  ],
  eventline: [
    'src/route-tables/eventline.tsx',
    'src/pages/Eventline.tsx',
    'src/lib/eventline-words.ts',
    'src/components/eventline/',
    'src/hooks/use-attempt.ts',
    'src/lib/practice.ts',
    'src/styles/eventline.css',
    'src/icons/eventline.svg',
  ],
  frontline: [
    'src/route-tables/frontline.tsx',
    'src/frontline-main.tsx',
    'src/pages/Frontline.tsx',
    'src/pages/FrontlineNotFound.tsx',
    'src/components/frontline/',
    'src/styles/frontline.css',
    'src/pages/FrontlineLanding.tsx',
    'src/hooks/use-answers.ts',
    'src/icons/frontline.svg',
    'src/hooks/use-kept-model.ts',
    'src/hooks/use-message.ts',
    'src/hooks/use-peeling.ts',
    'src/lib/frontline-film.ts',
    'src/lib/frontline-font.ts',
    'src/hooks/use-dressed.ts',
    'src/hooks/use-model-pane.ts',
    'src/hooks/use-back.ts',
    'src/lib/frontline-models.ts',
    'src/lib/frontline-store.ts',
    'src/hooks/use-models.ts',
    'src/styles/frontline-landing.css',
    'src/pages/FrontlineDocs.tsx',
    'src/lib/frontline-docs.ts',
    'src/styles/frontline-docs.css',
  ],
};
// What some of the apps share, and which: a change starts the suites of those, and the other builds may not hold it.
const SHARED = [
  // The Model side, which is all of eventline's app (spec 099).
  {
    suites: ['productline', 'eventline'],
    paths: ['src/hooks/use-project.ts', 'src/hooks/use-model-view.ts', 'src/lib/project.ts', 'src/lib/project-store.ts', 'src/components/productline/'],
  },
  // The model editor.
  { suites: ['productline', 'frontline', 'eventline'], paths: ['src/lib/eventline-app.ts', 'src/lib/model/', 'src/components/model/'] },
  // frontline's parts that the Screens side shows (spec 086).
  {
    suites: ['productline', 'frontline'],
    paths: [
      ...['Board', 'Coverage', 'Design', 'Fix', 'ModelLines', 'Numbered', 'Pick', 'Play', 'Screen', 'Stage', 'Tokens'].map((name) => `src/components/frontline/${name}.tsx`),
      ...['fixes', 'full', 'light', 'look', 'menu', 'play', 'run', 'size'].map((name) => `src/hooks/use-${name}.ts`),
      ...['', '-design', '-fix', '-gaps', '-lines', '-play', '-view'].map((name) => `src/lib/frontline${name}.ts`),
      'src/styles/frontline-parts.css',
    ],
  },
];
// Each suite's own tests. e2e/serve.mjs is not here: every suite runs it.
const TESTS = { archline: /^e2e\/([^/]+\.spec\.ts$|visual\/)/, productline: /^e2e-productline\//, frontline: /^e2e-frontline\//, eventline: /^e2e-eventline\// };
// Prose and the docs records, which no build reads.
const DOCS = /^(?!products\/productline\/app\/(src|public)\/).*\.md$|(^|\/)\.documentation\//;

const under = (paths, file) => paths.some((p) => (p.endsWith('/') ? file.startsWith(p) : file === p));
// What one app alone holds comes first, because it may lie in a folder that others share.
function ownersOf(file) {
  const only = Object.keys(ONLY).filter((suite) => TESTS[suite].test(file) || (under(ONLY[suite], file) && !SHARED.some((s) => s.paths.includes(file))));
  return only.length ? only : (SHARED.find((s) => under(s.paths, file))?.suites ?? []);
}

/**
 * The matrix entries to run for the changed paths; every entry when there are none to judge by.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (CI script, run once per run)
 * - Complexity: O(P * R) where P, R = changed paths and rules
 * - Cyclomatic Complexity (CC): 5 measured, its callbacks 1; target <= 15
 * - Branch Coverage: 100% measured; target >= 70%
 * - CRAP Score: 5.0 measured; threshold <= 25
 * - Caching: none
 */
function jobsFor(paths) {
  if (!paths.length) return JOBS;
  const needed = new Set();
  for (const p of paths.filter((x) => !DOCS.test(x))) {
    const owners = p.startsWith(APP) ? ownersOf(p.slice(APP.length)) : [];
    if (!owners.length) return JOBS;
    owners.forEach((suite) => needed.add(suite));
  }
  return JOBS.filter((job) => needed.has(job.suite));
}

if (require.main === module) {
  const file = process.argv[2];
  console.log(JSON.stringify(jobsFor(file ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean) : [])));
}

module.exports = { JOBS, ONLY, SHARED, jobsFor };
