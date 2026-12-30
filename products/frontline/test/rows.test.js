// Spec 075 FR-001: the rows the CLI prints come from src/rows.js, so the app can build the same rows without bin/.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { countsOf, checkWords, screenRows, findingRows, checkRows } from '../src/index.js';
import { open } from '../bin/cli.mjs';
import Formatter from '../bin/output.mjs';
import { here } from './helpers.js';

const fixtures = path.join(here, 'fixtures');
const bin = path.join(here, '..', 'bin', 'frontline-axi.mjs');
const cli = (...args) => spawnSync(process.execPath, [bin, ...args], { cwd: fixtures, encoding: 'utf8' }).stdout;
const fmt = new Formatter('toon');

for (const file of ['billing.dsl', 'twitter-pure.dsl', 'twitter-ui.dsl']) {
  test(`${file}: the shared rows print as frontline-axi's counts, screens and check tables (FR-001)`, () => {
    const r = open(path.join(fixtures, file));
    assert.deepEqual(countsOf(r), JSON.parse(cli(file, '-f', 'json')).counts);
    const { screens, copy, noScreen } = screenRows(r);
    const tables = [fmt.formatOutput('screens', screens, ['name', 'kind', 'used_by', 'parts']), fmt.formatOutput('copy', copy, ['screen', 'trigger']), fmt.formatOutput('no_screen', noScreen, ['name', 'by', 'line'])];
    assert.equal(tables.join('\n'), cli('screens', file));
    const rows = findingRows(r);
    const printed = `check: ${rows.length} finding(s) in ${file}\ncoverage: "${checkWords(countsOf(r))}"\n\n${fmt.formatOutput('findings', rows, ['kind', 'severity', 'rule', 'message', 'line'])}`;
    assert.equal(printed, cli('check', file));
    assert.equal(`${printed}\n${fmt.formatOutput('passing', checkRows(r), ['rule', 'message', 'counted', 'line'])}`, cli('check', file, '--all'));
  });
}

test('the words for the counts name every gap, and nothing there is none of (#538)', () => {
  const words = (checks, checks_passed, gaps) => checkWords({ checks, checks_passed, coverage: checks - checks_passed, gaps });
  assert.equal(words(7, 3, 1), '3 of 7 checks pass, 4 fail; 1 other gap');
  assert.equal(words(7, 3, 0), '3 of 7 checks pass, 4 fail');
  assert.equal(words(7, 7, 2), '7 of 7 checks pass; 2 other gaps');
  assert.equal(words(7, 7, 0), '7 of 7 checks pass');
});
