'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { JOBS, ONLY, SHARED, jobsFor } = require('../scripts/app-suites.js');

const app = path.join(__dirname, '../products/productline/app');
const APP = 'products/productline/app/';
const ALL = ['archline', 'productline', 'frontline', 'eventline'];
const suites = (...paths) => [...new Set(jobsFor(paths).map((job) => job.suite))];

test('a change to one app runs only its suite', () => {
  assert.deepEqual(suites(`${APP}src/pages/Landing.tsx`, `${APP}e2e/site.spec.ts`, `${APP}e2e/visual/scenes.ts`), ['archline']);
  assert.deepEqual(suites(`${APP}src/pages/Project.tsx`, `${APP}src/components/productline/SidesPanel.tsx`, `${APP}e2e-productline/undo.spec.ts`), ['productline']);
  assert.deepEqual(suites(`${APP}src/pages/Eventline.tsx`, `${APP}e2e-eventline/addresses.spec.ts`), ['eventline']);
  assert.deepEqual(suites(`${APP}src/lib/project.ts`, `${APP}src/components/productline/ProjectBar.tsx`), ['productline', 'eventline'], 'the Model side');
  assert.deepEqual(suites(`${APP}src/lib/model/status.ts`), ['productline', 'frontline', 'eventline'], 'the editor they share');
  assert.deepEqual(suites(`${APP}src/components/frontline/ModelsMenu.tsx`, `${APP}e2e-frontline/budget.spec.ts`, 'README.md'), ['frontline']);
  assert.deepEqual(suites(`${APP}src/components/frontline/Board.tsx`), ['productline', 'frontline'], 'a part that Screens shows');
  assert.deepEqual(suites(`${APP}src/pages/Project.tsx`, `${APP}src/pages/Frontline.tsx`), ['productline', 'frontline']);
  assert.equal(jobsFor([`${APP}src/pages/Landing.tsx`]).length, 4, 'every shard of the suite, and the other engines');
  assert.deepEqual(jobsFor([`${APP}src/pages/Project.tsx`]).map((job) => job.name), ['productline-1', 'productline-2', 'productline-3', 'productline-firefox-webkit']);
});

test('a change to docs only runs no suite', () => {
  assert.deepEqual(suites('README.md', 'products/archline/docs/adr/README.md', `${APP}DESIGN.md`, 'products/archline/.documentation/project.json'), []);
});

test('shared code, an unknown path and an empty list run every suite', () => {
  for (const p of [
    'package-lock.json',
    'pages.json',
    'packages/kernel/index.js',
    'products/archline/src/index.js',
    'products/eventline/lib/parser.js',
    'products/frontline/src/index.js',
    'products/productline/src/index.js',
    '.github/workflows/ci.yml',
    'scripts/app-suites.js',
    `${APP}package.json`,
    `${APP}vite.config.ts`,
    `${APP}src/globals.css`,
    `${APP}src/components/ui/button.tsx`,
    `${APP}src/components/archline/Workspace.tsx`,
    `${APP}src/lib/project.ts.bak`,
    `${APP}src/notes.md`,
    `${APP}e2e/serve.mjs`,
    `"${APP}e2e/caf\\303\\251.spec.ts"`,
    'some/new/path',
  ]) {
    assert.deepEqual(suites(p), ALL, p);
    assert.deepEqual(suites('README.md', `${APP}src/pages/Landing.tsx`, p), ALL, `${p} among others`);
  }
  assert.deepEqual(jobsFor([]), JOBS);
});

const forbids = (paths, p) => paths.some((f) => path.join(app, p).replace(/\/$/, '') === f || path.join(app, p).startsWith(f + path.sep));

test('each path held to one app is forbidden in the other builds', async () => {
  const { FORBIDDEN } = await import('../products/productline/app/vite.config.ts');
  for (const [suite, paths] of Object.entries(ONLY)) {
    for (const p of paths) {
      assert.ok(fs.existsSync(path.join(app, p)), `${p} exists`);
      for (const other of ALL.filter((s) => s !== suite)) {
        assert.ok(forbids(FORBIDDEN[other], p), `${p} is forbidden in ${other}'s build`);
      }
    }
  }
});

test('what some apps share is forbidden in the builds of the others, and only there', async () => {
  const { FORBIDDEN } = await import('../products/productline/app/vite.config.ts');
  for (const { suites: held, paths } of SHARED) for (const p of paths) {
    assert.ok(fs.existsSync(path.join(app, p)), `${p} exists`);
    assert.deepEqual(ALL.filter((s) => FORBIDDEN[s].includes(path.join(app, p).replace(/\/$/, ''))), ALL.filter((s) => !held.includes(s)), p);
  }
});

test('the matrix runs every e2e script of the app, and every shard', () => {
  const { scripts } = JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8'));
  const run = new Set(JOBS.map((job) => job.run.split(' ')[2]));
  assert.deepEqual([...run].sort(), Object.keys(scripts).filter((s) => s.startsWith('e2e')).sort());
  for (const script of ['e2e', 'e2e:productline']) {
    const shards = JOBS.filter((job) => job.run.split(' ')[2] === script).map((job) => /--fully-parallel --shard=(\d+\/\d+)$/.exec(job.run)?.[1]);
    assert.deepEqual(shards, ['1/3', '2/3', '3/3'], script);
  }
  assert.equal(new Set(JOBS.map((job) => job.name)).size, JOBS.length, 'each job has its own name, which its report is kept under');
});

test('the command prints the matrix for a file of changed paths, and all of it without one', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-suites-'));
  const file = path.join(dir, 'changed.txt');
  const cli = (...args) => JSON.parse(execFileSync(process.execPath, [path.join(__dirname, '../scripts/app-suites.js'), ...args], { encoding: 'utf8' }));
  try {
    fs.writeFileSync(file, `${APP}src/pages/Frontline.tsx\n`);
    assert.deepEqual(cli(file).map((job) => job.name), ['frontline', 'frontline-firefox-webkit']);
    assert.deepEqual(cli(), JOBS);
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});
