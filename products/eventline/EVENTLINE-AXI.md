# eventline-axi

Agent-ergonomic CLI for the System Design DSL (`eventline`).

Reads `.dsl` files and exposes actors, commands, read models, boundaries, policies, and events as structured TOON output optimized for LLM agents.
It also draws an event model board and system diagrams from a model.

## Install

```bash
npm install
```

## Usage

```bash
# Home view (overview)
npx eventline-axi examples/twitter-pure.dsl

# Parse structure (a tags{event,tags} table after boundaries when any event has @tags)
npx eventline-axi parse examples/twitter-pure.dsl

# List entities; a name two contexts define prints as Context.Name, such as Navigation.ShortUrls (-f json keeps the name as written)
npx eventline-axi actors <file>      # actors, then services: kind,name,auth,tier,mfa,scope,team,component,attributes; then workers{name,attributes,notes} when declared
npx eventline-axi commands <file>
npx eventline-axi events <file>      # declared events say "not used" or "not recorded"; a tags column when any event has @tags
npx eventline-axi readmodels <file>   # `views` still works
npx eventline-axi boundaries <file>
npx eventline-axi policies <file>    # a named policy shows its name in the name column
npx eventline-axi contexts <file>    # one row per context: name,role,description,commands,readmodels,events,uses,usedBy

# Trace dependencies (an entity is a command, read model, boundary, event, or a named policy's name)
# Context.Name picks one of several elements of one name, such as Navigation.ShortUrls; a bare name that
# several contexts define is an error listing each, and labels name a repeated element as command:Navigation.navigateTo
# Its context follows its kind: where it is defined, or for an event where it is first recorded; blank with no contexts
# A command has the policies that send it under dependsOn; the kind says so when no statement writes the command out
npx eventline-axi deps <file> <entity>

# Validate the language (core), what Event Modeling asks for as hints, eventline's own opinions too, or the stricter set
npx eventline-axi validate <file>
npx eventline-axi validate <file> --profile eventmodeling
npx eventline-axi validate <file> --profile opinionated
npx eventline-axi validate <file> --profile slicerm

# The output ends with the set it checked with and how to choose another; -f json gives the findings alone

# validate exits 1 when a finding is an unaccepted error and 0 otherwise, the same in every format (toon, text and json)

# Several profiles, applied in order, later ones winning; an extension's profile is namespace:name
npx eventline-axi validate <file> --profile eventmodeling --profile arch:design --extension ./extensions/arch.js

# Every rule, with its namespace and tier, why and how to fix it; --extension adds an extension's rules
npx eventline-axi rules
npx eventline-axi rules --extension ./extensions/arch.js

# What screens, endpoints and other triggers people and systems use
npx eventline-axi triggers <file>

# The scenarios written under commands and read models
npx eventline-axi scenarios <file>

# Derive diagrams (eventmodel | timeline | context | contextmap | flow)
npx eventline-axi diagram eventmodel <file> -o board.svg
npx eventline-axi diagram timeline <file> -o timeline.svg
npx eventline-axi diagram context <file> -f mermaid
npx eventline-axi diagram eventmodel <file> --context Stock -o stock.svg   # one context; see "One context at a time"

# Every diagram, as svg + mermaid + dot (the timeline as svg only), into a folder
npx eventline-axi diagrams <file> -o diagrams
npx eventline-axi diagrams <file> --context Stock   # into diagrams/Stock/ unless -o names a folder

# Lay a model out again (two-space indentation, one blank line at most); see "Formatting a model"
npx eventline-axi format <file|folder>
npx eventline-axi format <file|folder> --write
npx eventline-axi format <file|folder> --check
```

## Formatting a model

`format` changes only the layout: the indentation at the start of each line, trailing whitespace, blank lines and the final line break.
Line breaks, the spacing inside a line, comments, strings, extension blocks, scenario bodies and annotation arguments that span lines stay as written.
[LANGUAGE.md](./docs/LANGUAGE.md#layout) describes the layout.

- With no flag it prints the formatted model and writes nothing.
  For a folder it prints every `.dsl` file in name order, each after a `// <file name>` line, with one blank line between them.
- `--write` rewrites each file that changes and prints its name.
- `--check` writes nothing, prints the name of each file that is not formatted and exits 1 when there is one, so CI can run it.

Every form exits 0 on success.
A file that does not parse, or a folder whose files do not parse together, is reported on stderr with its file and line, nothing is written, and the exit code is 1.
Only `.dsl` files are formatted; sidecars and extension modules are never read.

## What a command returns

- `commands` and `triggers` add a `returns` column, such as `Match | swiped-right + position`, when some command declares `@returns(...)` or `@position`.
  It is blank for read models and for commands with no response.
- `triggers` adds a last `awaits` column when some read model declares `@awaits(...)`.
  It lists the awaited commands on that read model's rows.

Without those annotations the columns are absent.

## What a write does during a split

[`@split(refuse)` and `@split(accept)`](docs/LANGUAGE.md#split-choice) add a `split` column:

- to `boundaries`, after `params`, when some boundary states one;
- to `commands`, last, when some command with no boundary states one.

It is blank on rows that state nothing, and absent when nothing states `@split`.

## A model in several files

Every command that takes a file also takes a folder.
A folder model is every `.dsl` file directly in it, read as one model, so you can split a model or move statements between files without rewriting anything.
There is no `include`, and subfolders and dot files are ignored.
Findings and parse errors name the file and the line inside it.

```bash
npx eventline-axi validate model/ --profile eventmodeling
```

## Extensions and sidecars

Every command that takes a model also takes `--extension <module>`, as often as you need.
The module is resolved with Node's resolution from the current directory, so it can be a path such as `./extensions/arch.js` or an installed package name, and it must export a `defineExtension(...)` result from `@productline/kernel`, directly or as its default export.

```bash
npx eventline-axi validate shop/ --extension ./extensions/arch.js --extension @productline/kernel/example
```

A command stops with exit code 1 and a message on stderr when a module cannot be loaded:

- `error: Cannot load extension ./extensions/arch.js: module not found`
- `error: Cannot load extension ./extensions/arch.js: <the error the module threw>`
- `error: ./extensions/arch.js does not export an extension definition`
- the kernel's own message when the set cannot load, such as a missing requirement or an eventline version out of range.

Without `--extension`, no extension is loaded.
Only `validate` reports what an extension finds; `diagram`, `diagrams` and `rules` read its profiles, and `rules` lists its rules.
The other commands print as without it.

## Profiles, namespaces and tiers

A profile is written `namespace:name`, such as `eventline:slicerm` or `arch:design`; a bare name means `eventline`.
`validate`, `diagram` and `diagrams` take `--profile` more than once; the profiles apply in order, later ones winning.
An unknown profile stops the command and lists every loaded one: `error: Unknown profile "arch:desgin". Loaded profiles: eventline:core, eventline:eventmodeling, eventline:opinionated, eventline:slicerm, ...`.

Every rule has a namespace and a tier:

| Tier | Rules |
| :--- | :--- |
| `core` | eventline's own, in the namespace `eventline` |
| `extension` | an extension's, printed as `namespace.rule`, such as `arch.unit-mixed-profile` |
| `invariant` | errors that mean the model cannot be read |

An extension rule that fails is one `error` finding, `kernel.rule-failed`, naming the rule and why, and every other rule still runs.

`@accept(rule="many-events", reason="...")` and `@accept(rule="eventline.many-events", reason="...")` are the same; `rule="arch.x"` names an extension's rule.

- An `@accept` for a rule that the profiles leave off is not reported as unused.
- An `@accept` for a namespace that is not loaded is not invalid: `unchecked-namespace` counts it, as in `not checked: arch (1 accept)`.
- Nothing accepts an invariant or a `kernel` rule.

The `slicerm` field that `rules --format json` gives two rules repeats the severity in the `eventline:slicerm` profile, and is deprecated in favour of it.

A sidecar holds one namespace's text for a model in a file of its own, so another team edits that file instead of the model's:

- for `shop.dsl`, the sidecar of `arch` is `shop.arch` beside it: the model's file name with its last extension replaced by the namespace, or with `.arch` added when the file has no extension;
- for a folder model, every `*.arch` file directly in the folder, in name order, with the rules of `*.dsl` files: no dot files, no subfolders;
- a model file is never its own sidecar, and a namespace called `dsl` has no sidecars, since `*.dsl` files are the model.

Only the namespaces of loaded extensions are read, and every other file is ignored.
Each sidecar goes to its extension's sidecar parser, after the namespace's inline annotations and extension blocks, and its facts join the same overlay.
`\r\n` becomes `\n` and trailing blank lines are dropped, as in a folder model's files.

```
shop/
  orders.dsl
  payments.dsl
  ops.arch        // read when the arch extension is loaded
  notes.txt       // ignored
```

Every finding from `validate` on a file or folder model has `source: { file, line, endLine }` in that file's own numbering, or `source: null` when it has no line.
Use `source` for files; `line`, `endLine` and `subject` count in the joined model text, and are `null` for a finding in a sidecar, which is not part of that text.
The text output prints `file:line` whenever the model was read from more than one file, sidecars counted.

## Derived diagrams

`eventline-axi` derives the diagrams from the model, so they never drift from the file.

```bash
npx eventline-axi diagram eventmodel examples/twitter-pure.dsl -o board.svg
npx eventline-axi diagrams examples/twitter-pure.dsl -o diagrams
```

| Diagram | Shows | Comes from |
| :--- | :--- | :--- |
| `eventmodel` | The event model board: an actor row (with processors), a command and read model row, and an event row, with consistency boundaries bracketed | commands, events, read models, policies, `in Boundary(key)` |
| `timeline` | One column for each step in the order the model is written, under the name of its slice: who starts it, the command or read model, and the events | commands, events, read models, policies, `@slice`, `@trigger` |
| `context` | The system, who uses it, and what it depends on | `actor`, `system { external }`, commands per actor |
| `contextmap` | Contexts as boxes and the events that cross between them; dashed means the sender does not publish the event | `context` blocks, `publishes` |
| `flow` | Each flow as a row: its steps in order with their contexts, and an arrow labelled with the events or policies that connect two steps; no arrow where nothing does | `flow` blocks |

Each diagram but the timeline is available as `svg`, `mermaid` or `dot` (`-f`); the timeline is drawn as `svg` only.
Each has a light theme, and `-t dark` gives a dark one.
`-p, --profile <name>` draws the board under a rule set, `core` by default, as `validate` takes it, and can be given more than once.

`--links` makes each box that leads somewhere a link to the same thing in another diagram, as `<diagram>.<ext>#<box>` beside the file.

- `diagrams <file> --links` writes the whole set, so the links resolve.
- `--link-base` puts a prefix, such as a site path, in front of every link.
- SVG boxes carry an arrow badge per target; Mermaid gets `click` lines and DOT gets `URL` attributes, one link each.
- `@link` on a command, read model, policy or boundary [overrides the derived links](./docs/LANGUAGE.md#linking-diagrams).
- Links in an SVG work when it is opened directly or inlined in a page, not inside an `<img>` tag.
- Each box of the timeline opens the same box on the board.
- Each flow step opens its box on the board, and a board box that is a step opens the first flow row that holds it.

A model has no clock, so order on the board comes from causality: what a box uses is drawn before it.

- A command sits after the commands whose events or read models it reads.
- A read model sits right of the events that feed it.
  One that no recorded event feeds sits just before the first command that reads it; when a policy starts on one of its events, that event's box sits just before it, with an arrow into it.
- A processor sits right of the read model it reads, or of the timer that starts it.
- When a policy starts on an event with no read model, the event's arrow runs straight into the processor.
  With `--profile eventmodeling`, `opinionated`, `slicerm`, or any list that includes `eventline:eventmodeling`, an implied to-do read model stands between them instead, as Event Modeling does.
- The commands of one boundary stay together when nothing between them comes from the earlier ones.
  Otherwise the boundary is drawn in parts, each with its name and number, such as `Order(id) · 1 of 2`.
- In a loop, the box an arrow comes back to is drawn again right of the arrow's source as a repeat marked `↻`, so no arrow runs back in time.

A fact nobody emits is a note under the command, and a command a policy calls but nobody declared is dashed and marked "not modeled".
`diagrams` skips the flow diagram when the model has no `flow` block, and the context map when it has no contexts.

### The timeline

`diagram timeline` draws the model as its steps, one column each.
A step is a command, a read model, or a policy that records events itself.

- Steps with the same `@slice` stand side by side in one frame, where the first of them is written.
  A step without `@slice` has a dashed frame of its own.
- A person's command shows its screen: the name and part from `@trigger(type=ui, ...)`, and its first two parameters.
  A read model shows its screen when it states one.
- An event nothing in the model records is dashed, under the first step that reads it.
- A line runs from each event to the read models and processors that use it, and it can run back to the left.
- Boundaries, refusals and guards are not drawn; the board shows them.

`parse` lists flows last, as `flows{name,steps,description}` with the steps joined by ` → `; `parse -f json` gives each step its `kind` and `context`.

## One context at a time

A large model's board is too wide to read whole, so `--context <name>` draws one context of it.

```bash
npx eventline-axi contexts shop.dsl
npx eventline-axi diagram eventmodel shop.dsl --context Stock -o stock.svg
npx eventline-axi diagrams shop.dsl --context Stock
```

`contexts` lists one row per context, in the order the model first writes each.
A context in several blocks is one row, with the first block's description and the first role other than `core`.
`uses` names the contexts it takes events from, and `usedBy` the contexts that take events from it.

Statements outside any context make a last row, `(outside any context)`.
An event belongs to the context that first records it, or, while nothing records it, to the one that declares it.
With no contexts `contexts` prints no rows, `[]` with `-f json`, and a hint on stderr.

| Diagram | What it keeps with `--context` |
| :--- | :--- |
| `eventmodel` | The context's commands, read models, policies and workers, and only what they reference from elsewhere |
| `timeline` | The context's steps; an event another context records is dashed with `recorded in Catalog` under it |
| `contextmap` | The context and the contexts an arrow joins to it |
| `context` | The actors, services and outside systems that issue its commands |
| `flow` | The flows with a step in it |

- On the board, an event another context records is dashed with `recorded in Catalog` under it, and another context's read model or command with `in Catalog`, or `outside any context`.
  The legend names them `stated in another context`; none is drawn as assumed, not declared or not modeled.
- The title names the context, as `Shop · event model · Stock`.
- `diagrams --context Stock` writes into `diagrams/Stock/` unless `-o` names a folder, and skips a diagram with nothing to draw.
- Names match exactly; an unknown one is an error, as `error: Stok is not a context of this model; did you mean Stock? Its contexts are Catalog, Stock`.
- `--context` does not work with `--links` yet.

A model with two contexts or more and more than 60 named elements is large.
Its home view lists the contexts after the counts, with a hint to draw one.
`diagram eventmodel` and `diagrams` without `--context` still draw the whole model, and print `note: this model has 20 contexts; --context <name> draws one` on stderr.

## Use as a library

```js
import { parse, check, render, linkMap, flowPaths, contexts, ParseError, KINDS } from 'eventline-axi';

const model = parse(text);              // throws ParseError with .line on bad input
const issues = check(model);            // same rules as `validate`; check(model, { profile: 'eventmodeling' }) adds what Event Modeling asks for
check(model, { profiles: ['eventmodeling', 'arch:design'], extensions: [arch] }); // later profiles win; profile and profiles together throw
const svg = render(model, 'contextmap'); // kinds: KINDS; formats: svg (default), mermaid, dot
const linked = render(model, 'context', 'svg', 'dark', { links: true }); // linkBase, href(target) tune the addresses
const map = linkMap(model); // { diagram: { boxId: [{ diagram, node, label, url }] } }
const lit = flowPaths(model); // { flowName: [board box ids] }: each flow's steps and what connects them, as the playground highlights them
const one = render(model, 'eventmodel', 'svg', 'light', { context: 'Stock' }); // one context, as --context draws it
const rows = contexts(model); // the rows `contexts` prints; contextOf(model, name) and contextTies(model) answer the parts
```

Each finding from `check` has `severity`, `rule`, `category`, `profile`, `message`, `line`, `endLine`, `subject`, `slice`, `docs`, `namespace` and `tier`.
`subject` is the command, read model, policy or boundary it is about, with its own `line` and `endLine`, and `slice` is its `@slice` name.
`namespace` and `rule` together name a rule; an extension rule's finding has no `docs`.

`render(model, 'eventmodel', format, theme, { profiles, extensions })` draws the board under a profile list, as `check` takes it.
The rules and profiles are in [RULES.md](./docs/RULES.md).

These are pure functions with no I/O and no Node built-ins, so they bundle for a browser.

Loading a file or folder model reads files, so it has its own Node-only entry:

```js
const { load } = require('eventline-axi/node');
const { check } = require('eventline-axi');

const { model, text, files, locate, overlays, sources } = load('shop/', { extensions: [arch] });
const issues = check(model, { extensions: [arch] }); // includes the sidecars' findings
sources.locate('model', 12, 15);  // { file, line, endLine } for lines of the joined model text
sources.locate('ops.arch', 4);    // the same for a sidecar's own lines
```

- `overlays` holds one overlay per loaded namespace, from inline annotations, extension blocks and sidecars.
- `load()` throws the parse error naming the file, or the kernel's `KernelError` when the extensions cannot load.
  It returns no findings: `check(model, { extensions })` on its model reports them.
- `check()` reads sidecars only for a model `load()` returned, and only for the namespaces `load()` was given.
  A model from `parse()` has no files, so the same text can check differently; use `load()` for file and folder models.

When there is nothing to draw, or `context` cannot be used, `render` throws an error with a `code`:

| `code` | When |
| :--- | :--- |
| `NO_CONTEXTS` | A context map, or `context`, for a model without contexts |
| `NO_FLOWS` | A flow diagram for a model without flows, or with no step in the `context` |
| `UNKNOWN_CONTEXT` | A `context` the model lacks |
| `CONTEXT_LINKS` | `context` together with `links` |

The formatter is its own pure entry, so the browser bundle of the main entry does not grow:

```js
const { format, FormatError } = require('eventline-axi/format');

const { text, error } = format(source); // never throws
```

`error` is null on success, the `ParseError` when the source does not parse, or a `FormatError` when formatting would have changed the model, which is a formatter bug to report.
On an error `text` is the source unchanged.

A tool that only parses can load the parser on its own, without the rules and the diagram the main entry carries:

```js
const { parse } = require('eventline-axi/parser');

const model = parse(text); // the same parse as the main entry, and it throws the same ParseError
```

Check a thrown error's numeric `line` to tell a `ParseError` from a bug.

The same entry exports `ruleBoxId(model, policy, i)`: the id of the box that the event model board draws for `policy.rules[i]`, known before anything is drawn.
For `ordered -> shipper -> ship`, where the model also has `shipper -> ship`, it gives `actor:ship`.
The section [The board](./docs/ARCHITECTURE.md#the-board) lists the other ids it can give.
`senderBoxId(model, command)` gives the id of the box of the actor that sends an entry of `model.commands`: `actor:addRoom` for the first sender of `addRoom`, `actor:addRoom@manager` for a later one.

A tool that also checks, but shows no diagram, can load the rules without the SVG drawing and the Mermaid and DOT exports:

```js
const { parse, check } = require('eventline-axi/check');

const findings = check(parse(text)); // the same findings as the main entry
```

## Output Formats

- `toon` (default) - Token-efficient structured output that a TOON decoder reads
- `json` - Full JSON
- `text` - Human-readable text

```bash
npx eventline-axi actors examples/twitter-pure.dsl -f json
```

In `toon` output a string is quoted when TOON would read it as something else: when it

- is empty, or starts or ends with a space;
- reads as `true`, `false`, `null` or a number, or starts with `-`;
- holds `,`, `:`, `"`, `\`, `[`, `]`, `{`, `}` or a control character.

Inside the quotes `\\`, `\"`, `\n`, `\r` and `\t` are escapes, as in `"Command \"Customer -> openInvoice\" lists no facts it needs"`.
An empty table cell is left blank, and a decoder reads it as an empty string.
`counts` and `system` are objects, `help` and a system's `constraints` are lists with one `- ` item per line, and the `deps` lists are inline, such as `dependsOn[2]: "event:item-added","view:CartSummary"`.

`actors` lists every actor, then every declared service, one row each, with `kind` as `actor` or `service`.
A service leaves `auth`, `tier`, `mfa` and `scope` blank; it has its team in `team`, its `kind` as written in `component`, and its other attributes in `attributes`, as `critical: true`.

When the model declares a worker, a `workers` table follows, one row per worker in written order: `name`, `attributes` (`key: value` pairs joined by `, `) and `notes` (its `@note` texts joined by `; `).
With `-f json`, `actors` then prints `{"actors": [...], "workers": [...]}` instead of the plain array.

- `parse` counts services after actors, and prints a `services` table with `name`, `team`, `component` and `attributes` after the actors table.
- `counts` has `contexts`, the number of context names, after `actors`, in the home view and in `parse`.
- In `contexts`, `uses` and `usedBy` join names with `, `; `-f json` gives them as arrays.
- For a large model the home view's `-f json` adds `contexts`, the same rows.

## Design Principles

Follows the [AXI](http://axi.md) principles for agent-ergonomic CLIs: token-efficient TOON output, 3 to 4 fields by default, counts worked out in advance, explicit empty states, next-step hints and a home view that leads with content.
