'use strict';

/* The models the guarantee test pins and the format test formats (#30): every example, the forms fixture and a few inline models,
 * plus every way a statement can fail to parse. */
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..', '..');
const dir = __dirname;

const MODELS = {
  ...Object.fromEntries(fs.readdirSync(path.join(root, 'examples')).filter((f) => f.endsWith('.dsl')).map((f) => [`example-${f.slice(0, -4)}`, fs.readFileSync(path.join(root, 'examples', f), 'utf8')])),
  forms: fs.readFileSync(path.join(dir, 'forms.dsl'), 'utf8'),
  unscoped: 'system Plain {}\nuser -> go(id)\n  -[default]-> [x-done { id }]\nview V(id) = [x-done(id)] => { id }\nx-done { id } -> w -> other(id)\n',
  undrawable: 'user -> go(id) @link(to="deployment") @link(to="contextmap")\n  -[default]-> [x-done { id }]\n',
  stray: 'system Stray {}\nuser -> go(id) in Ghost(id)\n  -[default]-> [x-done { id }]\nview V(id) = [x-done(id)] => { id }\n',
  // flows (#34): two contexts, a named policy, a command only a policy runs, a repeated step, a gap, an unknown step and an @link to the flow diagram
  flows: 'context Shop {\n  user -> checkout(id) @link(to="flow", node="flow:Buy:1")\n    -[default]-> [checked-out { id }]\n  view Due(id) = [checked-out*(id)] => { id }\n}\ncontext Pay {\n  policy Charge = from [Due] -> payer -> charge(id)\n  payer -> charge(id)\n    -[default]-> [charged { id }]\n  charged { id } -> mailer -> receipt(id)\n}\nclerk -> ship(id)\n  -[default]-> [shipped { id }]\nflow Buy "A customer pays" { checkout, Due, Charge, charge, receipt }\nflow Retry { charge, receipt, charge, ship, nope }\n',
};

/* Every way a statement can fail to parse, with its message and line. */
const BROKEN = [
  'context A {\n  context B {\n  }\n}',
  'context A {\n  system S {\n  }\n}',
  'policy P = user -> go(id)\n  -[default]-> [x-done { id }]',
  'policy P = x-done { id } -> w -> go(id)\npolicy P = y-done { id } -> w -> go(id)',
  'policy P = x-done { id } -> w -> go(id)\nuser -> P(id)\n  -[default]-> [y-done { id }]',
  'event a-b\nevent a-b',
  'scenario "alone" {\n  Given nothing\n}',
  'foo bar',
  'from x',
  'x-done --[a]-> w -> go()',
  'every 5 fortnights -> w -> go()',
  'user -> go(id\n',
  'readmodel from [X] -> w -> go()',
  'view from [X] -> w -> go()',
  // never closed
  'actor Customer\nCustomer -> buy(',
  'actor A { x',
  'U -> go() on [a',
  'U -> go() @note("a)',
  'context C {',
  'U -> go()\n  --[default]--> [b]\nscenario "x" {\n  a',
  '\n/* a',
  'U -> go() @fresh<10s',
  'flow F "a { b }',
  // the start of a statement
  ')',
  'Customer buys',
  ...['system', 'context', 'actor', 'service', 'worker', 'boundary', 'view', 'readmodel', 'event', 'policy', 'flow', 'scenario', 'every', 'cron'],
  // arrows and names
  'U ->',
  'U -> buy',
  'a-b -> w ->',
  'a-b --[x]--> w',
  'U -> go()\n  --[a]--> [2]',
  'U -> go() @',
  'U -> go() @x.',
  // definitions
  'boundary B',
  'view V',
  'view V(id)',
  'view V(id) = a',
  'view V(id) = [a] { x }',
  'view V(id) = [a] => b',
  'system S',
  'view V(id) = [a b] => { c }',
  'view V(id) = [a as] => { c }',
  'context C',
  'flow F',
  'flow F { , a }',
  'flow F { a b }',
  // commands
  'U -> go()',
  'U -> go() on a',
  'U -> go() from V',
  'U -> go() in B', 'U -> go() in A(x), B(y)', 'U -> go() in A(x) in B(y)', 'U -> go() in A(x),\n  in C.B(y)\n  --[default]--> [e]', 'U -> go() in A(x), B(y',
  'U -> go()\n  --[a]--> b',
  'U -> go()\n  --[always]--> b',
  'U -> go()\n  --[a]--> [b c]',
  'U -> go()\n  --[a]--> [b @id(x)]',
  // brackets of another kind, and a word that starts with as (#453)
  'U -> go(x]\n  --> [e]',
  'context C {\n  U -> go(x\n    --> [e { x }]\n}',
  'view V(x) = [\n  a,\n  b\n) => { x }',
  'event e { list: [x) }',
  'U -> go()\n  on [a*(x], b]\n  --> [e]',
  'U -> go()\n  --[x > 5)--> [e]',
  'U -> go()\n  --> [e { x )]',
  'e -> w -> go(x]',
  'boundary B[x]', 'view V(x) = { a } => { x }', 'view V(x) = [a] => [x]', 'system S [ ]', 'e -> w -> go[x]',
  'view V(x) = [a assets] => { x }', 'view V(x) = [a as-of] => { x }',
];

module.exports = { MODELS, BROKEN };
