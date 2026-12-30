'use strict';

/* Writes docs/RULES.md from lib/rules/catalogue.js, so the reference never drifts from the rules.
 * Run it after changing the catalogue: node scripts/build-rules-doc.js */
const fs = require('fs');
const path = require('path');
const { RULES, CATEGORIES } = require('../lib/rules');
const { PROFILE_DEFS } = require('../lib/rules/catalogue');

/* A profile definition as JavaScript, as the docs write it. */
const js = (v) => (Array.isArray(v) ? `[${v.map(js).join(', ')}]`
  : v && typeof v === 'object' ? (Object.keys(v).length ? `{ ${Object.entries(v).map(([k, x]) => `${/^[a-z]+$/.test(k) ? k : `'${k}'`}: ${js(x)}`).join(', ')} }` : '{}')
  : `'${v}'`);
const sentences = (text) => text.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-Z])/).join('\n');
/* Where Event Modeling says what a rule checks, on eventmodeling.org. Every rule of the eventmodeling set is here, and every other rule is eventline's own (#477, #479). */
const ARTICLE = 'https://eventmodeling.org/posts/what-is-event-modeling/';
const SHEET = 'https://eventmodeling.org/posts/event-modeling-cheatsheet/';
const FROM_METHOD = {
  'no-events': ['Command Pattern', `${SHEET}#command-pattern`],
  'view-sources': ['View Pattern', `${SHEET}#view-pattern`],
  'assumed-events': ['Completeness Check', `${ARTICLE}#completeness-check`],
  'unsourced-event-field': ['Completeness Check', `${ARTICLE}#completeness-check`],
  'unsourced-boundary-key': ['Completeness Check', `${ARTICLE}#completeness-check`],
  'unsourced-view-field': ['Completeness Check', `${ARTICLE}#completeness-check`],
  'slice-multiple-commands': ['Slicing', `${SHEET}#slicing`],
  'slice-multiple-views': ['Slicing', `${SHEET}#slicing`],
  'automation-reads-event': ['Automation Pattern', `${SHEET}#automation-pattern`],
  'translation-many-systems': ['Translation Pattern', `${SHEET}#translation-pattern`],
};
const SECTIONS = [
  ['core', 'Core rules', 'These are always on.\nThey report a language that is wrong or inconsistent: a statement that cannot mean what it says.\nThey are about the notation, so they are eventline\'s own.'],
  ['eventmodeling', 'Event Modeling rules', 'These are drawn from [Event Modeling](https://eventmodeling.org).\nTurn them on with `--profile eventmodeling`.\nEvery one is a hint, because a model may still be on its way.\nEach of them links to the place that describes the idea; the check and its wording are eventline\'s.'],
  ['opinionated', 'Opinionated rules', 'These are eventline\'s own opinions about a good model, on top of Event Modeling.\nTurn them on with `--profile opinionated`, which includes the Event Modeling rules and raises some of them to a warning.\nEvent Modeling asks for none of them, so a model without them can be a sound event model.'],
  ['slicerm', 'Stricter rules', 'These are for tools where a slice is one unit of delivery, such as SliceRM.\nTurn them on with `--profile slicerm`, which includes the opinionated rules.\nThe rules in this section are eventline\'s own.\nThe profile also raises two Event Modeling rules from a hint to a warning.'],
];

/**
 * docs/RULES.md from the rule catalogue.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (< 2 s)
 * - Complexity: O(R·P) where R = rules, P = profiles (filters the catalogue per profile, and reads the raised levels from the profiles) (derived by reading the code)
 * - Cyclomatic Complexity (CC): 8 measured; target <= 15
 * - Branch Coverage: 100% measured; target >= 70%
 * - CRAP Score: 6.0 measured; threshold <= 25
 * - Caching: none
 */
function render() {
  const out = [];
  out.push('# Validation rules', '');
  out.push('`eventline-axi validate` checks a model against these rules, and `check(model, { profile })` or `check(model, { profiles })` does the same in code.');
  out.push('Each finding says what is wrong, where, and why it matters.', '');
  out.push('## Profiles', '');
  out.push('| Profile | Includes | Use it when |');
  out.push('| :--- | :--- | :--- |');
  out.push('| `core` (default) | the language rules | You want to know the file is sound |');
  out.push('| `eventmodeling` | core, plus what Event Modeling asks for, all as hints | You write an event model, alone or in a group |');
  out.push('| `opinionated` | eventmodeling, plus eventline\'s own opinions | You are designing a system and want eventline\'s view of it too |');
  out.push('| `slicerm` | opinionated, stricter | A slice is a unit of delivery that someone plans and builds |');
  out.push('');
  out.push('```bash');
  out.push('npx -y eventline-axi validate model.dsl --profile eventmodeling');
  out.push('npx -y eventline-axi rules --profile slicerm');
  out.push('```', '');
  out.push('A profile belongs to a namespace and is written `namespace:name`, so `eventline:slicerm`; a bare name means `eventline`.');
  out.push('`--profile` can be given more than once, and `check` takes `profiles: [...]`: profiles apply in order, and later ones win.');
  out.push('An extension can add its own profiles, such as `arch:design`, which can include eventline\'s.', '');
  out.push('| Profile | Definition |');
  out.push('| :--- | :--- |');
  for (const [name, def] of Object.entries(PROFILE_DEFS)) out.push(`| \`eventline:${name}\` | \`${js(def)}\` |`);
  out.push('');
  out.push('`includes` applies other profiles first, `severity` sets the level of a rule written `namespace.rule`, and `demote: \'info\'`, for an extension\'s profile, reports every rule the includes turn on as info, leaving core rules alone.');
  out.push('Which rules a profile turns on is each rule\'s own profile.');
  out.push('The `slicerm` field that `RULES` and `eventline-axi rules --format json` give the two rules `eventline:slicerm` raises repeats its `severity` map, and is deprecated in favour of the profile.', '');
  out.push('## What a finding holds', '');
  out.push('| Field | Meaning |');
  out.push('| :--- | :--- |');
  out.push('| `severity` | `error` cannot mean what it says, `warn` is almost always a mistake, `info` is worth a second look |');
  out.push('| `rule`, `category`, `profile` | which rule, what kind of problem, and which profile it belongs to |');
  out.push('| `namespace`, `tier` | who owns the rule (`eventline`, or an extension\'s namespace) and its tier |');
  out.push('| `line`, `endLine` | where it starts and ends in the file |');
  out.push('| `subject` | the command, view, policy or boundary it is about, with its own `line` and `endLine` |');
  out.push('| `slice` | the `@slice` name of that statement, when it has one |');
  out.push('| `docs` | the link to this page |');
  out.push('');
  out.push('`validate` also gives each finding `source`, its file and line, and prints an extension\'s rule as `namespace.rule`.', '');
  out.push('## Namespaces and tiers', '');
  out.push('Every rule here is in the `eventline` namespace and the `core` tier.');
  out.push('An extension\'s rules have its namespace and the `extension` tier, and run only when it is loaded.');
  out.push('The `invariant` tier holds errors that mean the model cannot be read, such as parse errors and the kernel\'s load errors; no profile can change them and no `@accept` can cover them.', '');
  out.push('| Tier | What it is | A profile can change its severity | `@accept` can cover it |');
  out.push('| :--- | :--- | :--- | :--- |');
  out.push('| `invariant` | the model cannot be read | no | no |');
  out.push('| `core` | eventline\'s rules | yes | yes |');
  out.push('| `extension` | rules an extension adds | yes | yes |');
  out.push('');
  out.push('`@accept(rule="many-events", reason="...")` and `@accept(rule="eventline.many-events", reason="...")` are the same; `@accept(rule="arch.x", reason="...")` names an extension\'s rule.');
  out.push('An `@accept` for a namespace that is not loaded is counted in `unchecked-namespace`.', '');
  out.push('## All rules', '');
  out.push('| Rule | Namespace | Tier | Profile | Severity | Category |');
  out.push('| :--- | :--- | :--- | :--- | :--- | :--- |');
  for (const r of RULES) out.push(`| [\`${r.id}\`](#${r.id}) | ${r.namespace} | ${r.tier} | ${r.profile} | ${r.severity} | ${r.category} |`);
  out.push('');
  out.push('## Categories', '');
  out.push('| Category | What it covers |');
  out.push('| :--- | :--- |');
  for (const [id, text] of Object.entries(CATEGORIES)) out.push(`| \`${id}\` | ${text} |`);
  out.push('');
  for (const [profile, title, intro] of SECTIONS) {
    out.push(`## ${title}`, '');
    out.push(intro, '');
    for (const r of RULES.filter((x) => x.profile === profile)) {
      out.push(`### ${r.id}`, '');
      out.push(`**${r.title}.**`);
      const raising = ['opinionated', 'slicerm'].find((p) => PROFILE_DEFS[p].severity[`eventline.${r.id}`]);
      out.push(`Severity: ${raising ? `${r.severity}, ${PROFILE_DEFS[raising].severity[`eventline.${r.id}`]} with \`--profile ${raising}\`` : r.severity}.`);
      out.push(`Category: ${r.category}.`);
      if (profile === 'eventmodeling') out.push(`Origin: Event Modeling, [${FROM_METHOD[r.id][0]}](${FROM_METHOD[r.id][1]}).`);
      out.push('');
      out.push(sentences(r.why), '');
      out.push(`How to fix it: ${sentences(r.fix).replace(/\n/g, '\n')}`, '');
      if (r.example) {
        out.push('Instead of:', '', '```text', r.example.bad, '```', '', 'write:', '', '```text', r.example.good, '```', '');
      }
    }
  }
  return out.join('\n');
}

if (require.main === module) {
  fs.writeFileSync(path.join(__dirname, '..', 'docs', 'RULES.md'), render());
  console.log('docs/RULES.md written from lib/rules/catalogue.js');
}

module.exports = { render };
