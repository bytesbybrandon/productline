# The architecture text in short

The architecture text says how the system of the model runs.
The model stays the source of what it does.
Each statement is one line, and settings stand in a block, `{ key: value; key: value }`.
Names are those of the model: commands, read models, contexts and workers.

```arch
arch 1
uses style, deploy, data, ops, flow

style eda event-sourced microservices
target 99.9%
run mailer on functions { max: 20 }

primary Lending { kind: relational; replicas: 1 }
store Reading { readmodels: Loans; kind: key-value; shard: memberId }
cache Loans redis ttl 5m

C: borrowBook (20 rps, burst x3) -> <200ms ack p99 | PC/EC idempotent(bookId)
C: returnBook (20 rps) -> <200ms ack p99
C: sendReminder (1 rps)
C: sendReceipt (20 rps)
Q: Loans (200 rps) -> <100ms read p95 | PA/EL cache timeout(80ms) degrades("the last loans we know")
Q: ReceiptsToSend (20 rps)
dead-letter after 5
```

- `arch 1` comes first, then `uses` with the kinds of lines that the text holds.
  Add a word when a line needs it; each word also needs those before it:
  `style` (also `group`), `deploy` (`target`, `zones`, `run`, `scale`, `unit`), `data` (stores, `cache`, `cdn`, `tenancy`), `ops` (`C:`, `Q:`, `S:`, `default`), `flow` (`dead-letter`, `workflow`, `undo`).
- `style` takes one word of each: `eda` or `request-response`; `event-sourced` or `state`; `monolith`, `microservices` or `serverless`.
- `target 99.99%` is the availability to aim for, and `zones 2` or `zones 3` spreads the system.
- `run Name on containers` or `on functions`; `scale Name fixed 3` holds a number of copies.
- `group Name { services: A, B }` shares one store, and `unit Name { services: A, B }` deploys services together, each with its own store; neither does anything in a `monolith`.
- `primary Name { ... }` is the store that a service writes to, without a name in a monolith.
  `store Name { readmodels: A, B; ... }` holds read models.
  Both take `kind`, `shard` and `replicas`; a kind is `relational`, `document`, `key-value`, `wide-column`, `search`, `in-memory` or `object`.
- `cache Name redis ttl 5m`, and `cdn Name ttl 60s` in front of a read model.
- `C:` is a command, `Q:` a read model and `S:` a stream to clients: `(load) -> <response time | consistency` and options.
  The consistency is `PA/EL`, `PC/EL`, `PA/EC` or `PC/EC`: what it chooses when the network is split, then in normal times.
  A load that nobody knows yet is `(?)`; do not make one up.
  `default (10 rps)` is the load of every line that is missing.
- When something fails: `timeout(1s)`, `fail-closed`, `fail-open`, `degrades("...")` and `limit(10 rps per userId)`.
- `workflow firstCommand orchestrated` or `choreographed`, and `undo command with otherCommand`, or `none`.
- `tenancy shared by tenantId`, when customers are kept apart.
