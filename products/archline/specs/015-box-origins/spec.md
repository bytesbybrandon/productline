# Feature Specification: every box says where it comes from

**Feature Directory**: `specs/015-box-origins`

**Created**: 2026-12-29

**Status**: Approved by the team lead on 2026-12-29

**Input**: Issues [514](https://github.com/bytesbybrandon/productline/issues/514), [513](https://github.com/bytesbybrandon/productline/issues/513) and [515](https://github.com/bytesbybrandon/productline/issues/515), built in that order.

It changes the Conventions of spec 002 (the owner of a command, the core service) and extends FR-014 and Appendix B (B13, B16) of spec 009.
In a monolith part A changes one thing: a policy that sends two commands gets an arrow for each (A8).

## A. A command that only policies name (514)

A command is **not written out** when a policy sends it and the model declares no command of that name.

The context of a policy says where the reaction lives, not who carries out the command.
So the service it goes to is a guess, and "not modeled" on the box makes that honest.
Without it the command would go to a Core Service that nobody wrote either.

### Where it goes, in microservices and serverless

- **A1**: It belongs to the context of the policy that sends it, as if it were written there. A context that has only such commands gets a service.
- **A2**: Policies of several contexts that send the same name mean a command of their own each, as with written commands (spec 009 B8). The arrows then say `Receipts.notify` and `Fraud.notify`.
- **A3**: Sent by a policy outside every context, it goes to the Core Service.
- **A4**: Once the name is written out anywhere, today's lookup holds: the policy's own context first, then outside every context, then the first in the model.
- **A5**: The mode changes nothing about this. With events the policy hears from the bus; with request-response the service that recorded the event calls it.
- **A6**: `group`, `unit`, `scale`, `run` and `primary` lines can name the new service as any other.
- **A7**: In serverless the command gets a function, without an arrow to a store.
- **A8**: A policy that sends two commands gets an arrow for each. Today only the first is drawn.

### Stores

- **A9**: In a design with a model, a service gets a store only when a command or policy records events there. This holds for the Core Service and for a written command without a recorded event too.
  A position the reader gave to the store stays in the document while the store is gone, so a model in progress gets it back with the store.
- **A10**: Services that share a store by a `group` line have it when one of them records events, and only those that do get arrows to it.
- **A11**: The baseline without a model keeps its Core Service and store.
- **A12**: A `primary` line for a service without a store, and a `primary` or `run` line for `Core` in a design without a Core Service, are reported by `unknown-reference`, because they do nothing.
  `relay-unwritten` is gone, because each line it reported is one of these, now with the reason.
  The message gives the reason: "Receipts records no events, so it has no store, and this line isn't used", or "every command stands in a service, so there is no Core Service, and this line isn't used".

### The gateway

- **A13**: The gateway gets an arrow only for commands that somebody outside can send. A command whose every sender is a worker, a policy or another service of the design gets none, and a service with only such commands has no arrow from the gateway for commands. The Core Service follows the same rule.
- **A14**: A timeout or breaker of such a command is marked on the arrow of the worker that sends it.

### Saying that it is not written out

- **A15**: A service with nothing but such commands says "not modeled" under its name, the words of eventline's board, also when the design has loads. So does the function of such a command. It is the box's detail, so `archline-axi graph` prints it too, and `graph -f json` lists the names in the box's `unwritten`.
- **A16**: Trace of the service names each: "`sendReceipt` is only named by a policy. The model does not write it out, so nothing is recorded for it."
- **A17**: No new rule in `check`. eventline's hint (issue 507) is the finding.
- **A18**: Such a command takes part in workflows when a policy of a context sends it, so a written command before it can get `undo-missing`. That finding never asks for the undo of the command that is not written out, because nobody has described it yet; it does once the command is written out. One that goes to the Core Service (A3) starts no such finding, as today: nothing in the model says that it lives apart from the command before it. Such a command has no load of its own: a `C` line for it is still an `unknown-reference`.

## B. The reason for a box without names (513)

Each such box carries its reasons: a sentence, the statement and its line.
The line is the one where the statement starts in the `.arch` text, which the document already keeps beside the text (`archOverlay`), so nothing is parsed twice and nothing is saved.
A change of line numbers alone makes no timeline entry.

| Box | Trace |
|---|---|
| Client, API, store, Core Service and its store, without a model | From the baseline, in `style eda event-sourced monolith`, line 4 |
| Client, with a model | The model names nobody outside who sends a command, so this stands for them |
| API Server or API Gateway, with a model | From `style ... microservices`, line 4: the one way in to the services |
| Store of a monolith whose events are on the bus | From `style eda state monolith`, line 4: it keeps what the API Server writes |
| Event Bus, Outbox Relay | From `style eda state microservices`, line 4; a relay with a `relay:` setting names its `primary` line |
| Core Service | It has the commands that stand in no context, boundary or service |
| Load Balancer, for load | Because the API Server runs up to 8 times, for `placeOrder (5k rps)`, line 5 |
| Load Balancer, for availability | Because the API Server runs at least 3 times, for `zones 3`, line 6 |
| Health Checks | From `target 99.99%`, line 6 |
| Replica of a read model | Because `OrderMap (50k rps)` needs 5 nodes, line 5 |
| Replica of a store | From `store Map`, line 6, or `primary Orders`, line 6 |
| Replica in another zone | From `zones 3`, line 6, or `target 99.999%` |
| Burst worker | It takes `placeOrder` from the queue, for `placeOrder (2k rps, burst x3)`, line 5 |
| Dead Letter Queue | From `dead-letter after 5`, line 7 |
| Tenant Catalog, dedicated store and its replicas | From `tenancy hybrid by tenantId`, line 8 |

- **B1**: Every box without names has at least one reason. A test over all recorded designs holds this.
- **B2**: When several lines add up, Trace names the largest and how many more: "for `placeOrder (5k rps)`, line 5, and 3 more lines". A box with two separate reasons, such as a load and a target, shows both.
- **B3**: Load that comes from the `default` line names that line. A `style` line that is not written is called "archline's default style", without a line.
- **B4**: Pressing the statement opens the Arch tab and selects the line, in archline's app and in productline's Architecture, on a phone too. While the text holds an error, the reason is shown without the link, because the numbers belong to the last text that could be read.
- **B5**: "The baseline" is said only without a model.
- **B6**: Boxes with names stay as they are.

## C. How many shards (515)

- **C1**: The number of a sharded `store` is what `nodesFor` gives for the reads of its read models together, with the reads per node of the read check (10,000 a second). Reads that a cache or a CDN answers are left out, as there. Reads that may lag count for the store's replicas too.
- **C2**: Box: `key-value · by orderId, about 5 shards`. On the drawing there is no room for all of it, so the box says `about 5 shards`. One shard is not mentioned.
- **C3**: Metrics: "Shards for reads: about 5", the sum over the stores, always with "about", and only when there is a number. `archline-axi metrics` has `shards` always, empty without one, as `burst` is.
- **C4**: Trace of the store: "About 5 shards, for `OrderMap (50k rps)`, line 5. This counts on reads that spread evenly over `orderId`, and on 10,000 reads a second for each shard. Writes are not in the number."
- **C5**: No number where it would be wrong: when a read model with load is not looked up by the shard field, since each read then goes to every shard, and with a store for each tenant.
- **C6**: The check stays quiet after a sharding that helps, because nothing is wrong then. It counts a shard only when it does help, which corrects four cases:
  - `shard: none` ends the warning today; it no longer does.
  - `tenancy shared by orderId` shards the store, and the warning stays today; it goes.
  - A shard field the read model is not looked up by ends the warning today; it stays, and says why.
  - For reads that may lag, a sharded store is still told to add replicas today; it no longer is.
- **C7**: No new syntax.

## Success criteria

- **SC-001**: The three models in the issues give what the issues ask for, in the CLI and in both apps.
- **SC-002**: Each changed recording is explained in `DIFFERENCES` by an item of this spec, and the reference recording stays unchanged.
- **SC-003**: The P0 budget holds, with archline's bench before and after in the pull request.
