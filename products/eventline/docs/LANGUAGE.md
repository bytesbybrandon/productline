# eventline language reference

The notation in full, from the four primitives to the grammar.
Worked models are in [EXAMPLES.md](./EXAMPLES.md), terms in [GLOSSARY.md](./GLOSSARY.md), and interview use in [INTERVIEW_SIMULATION.md](./INTERVIEW_SIMULATION.md).

---

## 1. Core Grammar: The 4 Primitives

Every system design problem decomposes into four fundamental building blocks.

### Primitive 1: Commands (Deciders / State Transitions)

A command expresses caller intent: it reads past facts within a consistency boundary, checks guards, and records zero or more events.

```text
// fragment: placeholders
Actor -> Command(Args) in Boundary(key)
on [Given Events(filter)]
from [Given ReadModels(key) as alias]
--[Guard1]--> [Events1]
--[default]--> [HappyPathEvents]
```

Name an event `{aggregate}[-fragments]*-{verb}`, such as `payment-applied`, `package-delivery-stalled`, `request-logged` or `rate-limit-reached` (see [Event naming](#event-naming)).

**Guard Rules:**

- **On the edge:** Put the condition on the edge, as in `--[count > limit]-->`, not in a statement of its own.
  Separate several with commas: `--[count > limit, $tenant_id:xyz]-->`.
- **Order:** The first branch whose guard matches runs.
  A guard is never empty ([`empty-guard`](./RULES.md#empty-guard)) or repeated in its block ([`duplicate-guard`](./RULES.md#duplicate-guard)).
- **Default:** Write the happy path as `--[default]-->`, once ([`duplicate-default`](./RULES.md#duplicate-default)) and last ([`default-not-last`](./RULES.md#default-not-last)).
  Each block of a command written more than once may end in its own.
- **Short form:** `-[guard]->` means `--[guard]-->` wherever a guard is written; mixing the two in one guard is an error.
  After a command, `-->` alone means `--[default]-->` (see [Shorter writing](#shorter-writing)).
- **Always:** `--[always]--> [events]` records its events in the same write as whichever branch runs, and also when no guarded branch matches.

```text
actor UnauthenticatedUser
boundary Navigator(key)
readmodel ShortUrls(key) = [short-url-created*(key)] => { target }

UnauthenticatedUser -> navigateTo(key) in Navigator(key)
  from [ShortUrls(key)]
  --[always]--> [navigation-attempted { key }]
  --[rateLimited]--> [navigation-blocked { key }]
  --[shortUrlExists]--> [navigation-succeeded { key }]
  --[default]--> [navigation-failed { key }]
```

An `always` edge:

- stands alone in its guard, in commands only, and is not a branch;
- appears at most once in a command, never as its only edge, and cannot refuse;
- makes `default` optional, though `-[default]-> []` stays legal;
- records nothing when the branch that runs refuses;
- should not repeat an event of a branch ([`always-repeated`](./RULES.md#always-repeated)).

**Example:**

```text
user -> makeRequest(resourceId)
  on [user-authenticated(userId), request-logged*(userId, window: 60s)]
  from [UserTierCache(userId) as tier]
  --[!canAccessResource]--> [
    request-failed { userId, resourceId, reason: "unauthorized" }
  ]
  --[count(request-logged) >= tier.limit]--> [
    rate-limit-reached { userId, resourceId, retryAfter: 60s }
  ]
  --[default]--> [
    request-logged {
      userId,
      resourceId,
      requestMinute: window.floor(clock.wall(), 60s),
      requestAt: clock.wall()
    }
  ]
```

#### `on` or `from`

Ask of each thing a decision reads: if this changed just before the write, would the decision be wrong?

| Answer | Read it with | Example |
|---|---|---|
| Yes | `on`, from the events | Is the show sold out? |
| No, a slightly old value is fine | `from`, from a read model | Which tier does this user have? |
| It needs both kinds | both | Count the requests with `on`, and read the limit of the tier with `from`. |
| Nothing to decide | neither | Record a page view. |

With `in Name(key)` or a tag query, a write also fails when what it read in `on` has changed since (see [Append conditions](#append-conditions)).

```eventline
actor user
boundary RequestLimit(userId)
event tier-assigned { userId, limit }
readmodel UserTier(userId) = [tier-assigned*(userId)] => { limit: number }

user -> makeRequest(userId, resourceId) in RequestLimit(userId)
  on [request-logged*(userId, window: 60s)]
  from [UserTier(userId) @eventual as tier]
  --[count(request-logged) >= tier.limit]--> reject RATE_LIMITED
  --[default]--> [request-logged { userId, resourceId }]
```

- "Does it exist already?" belongs in `on` (see [Absence checks](#absence-checks)).
- Showing a caller their own write is no reason to read both ways: that is `@position` and `@awaits` (see [Read your own writes](#read-your-own-writes)).
- What a policy reads with `from` may lag, so the command it starts checks again with `on`.

#### Absence checks

To decide on something that may not have happened yet, read it as a `*` fact and branch on its count:

```text
actor User
boundary Username(username)

User -> claimUsername(username, userId) in Username(username)
  on [username-claimed*(username)]
  --[count(username-claimed) > 0]--> reject TAKEN
  --[default]--> [username-claimed { username, userId }]
```

| In `on [...]` | What the decision reads |
| :--- | :--- |
| `user-authenticated(userId)` | A plain fact: at least one matching event must have happened. |
| `username-claimed*(username)` | Every matching event, perhaps none. |
| `request-logged*(userId, window: 60s)` | The same, for the last minute only. |

Only an event fact takes `*`; on a read model in `from [...]` it is a parse error.
`@optional` does not make a plain fact absence-safe ([`optional-on`](./RULES.md#optional-on)).

Do not decide from a read model alone, because it can lag behind the events ([`lagging-guard`](./RULES.md#lagging-guard)).
If you must, read it `@strong` or declare it `@update(inline)` (see [Update modes](#update-modes)).
A guard that also counts events the command reads, such as `count(request-logged) >= tier.limit`, is fine.

#### Tag queries

A tag query reads events by the tags their declaration states (see [Tags](#tags)).
Write each tag as `#name: value`, with no space after `#`, anywhere among a fact's arguments in `on [...]`:

```eventline
actor user
event swiped-right { swiperId, targetId } @tags(pair: sorted(swiperId, targetId), swiper: swiperId)

user -> swipeRight(swiperId, targetId)
  on [swiped-right*(#pair: sorted(swiperId, targetId)), swiped-right*(#swiper: swiperId, window: 1d) as today]
  --[count(today) >= 100]--> reject DAILY_LIMIT
  --[default]--> [swiped-right { swiperId, targetId }]
```

- An event matches a fact when it carries every tag the fact names, and matches the decision when it matches any fact.
- To query several event types, repeat the fact: `on [swiped-right*(#pair: p), swiped-left*(#pair: p)]`.
- Plain arguments and `window:` keep their meaning beside tags.
- In a read model's sources or a `from [...]`, a tag query is a parse error.

[`unknown-tag-query`](./RULES.md#unknown-tag-query) warns about a tag the event does not declare, and [`unsourced-tag-query`](./RULES.md#unsourced-tag-query) about a value the command does not have.
The board shows queried tags on the decides-from arrow, such as `*, #swiper, window 1d, as today`.

#### Append conditions

With an append condition, a write fails when an event matching the condition was appended after the decision read.
A command that states a tag query or `in Name(key)` has one by default; any other command has none.
The default covers every fact in `on [...]` and, with `in Name(key)`, the boundary's events for that key: an expected-version check on the stream.
`@append(...)` narrows it, and `@conflict(...)` says what the command does when its write fails:

```eventline
actor user
event swiped-right { swiperId, targetId } @tags(pair: sorted(swiperId, targetId), swiper: swiperId)

user -> swipeRight(swiperId, targetId) @append(#pair) @conflict(retry=3)
  @accept(rule="guard-outside-append", reason="The daily limit may overshoot by a few swipes")
  on [swiped-right*(#pair: sorted(swiperId, targetId)) as pairSwipes, swiped-right*(#swiper: swiperId, window: 1d) as today]
  --[count(today) >= 100]--> reject DAILY_LIMIT
  --[liked(pairSwipes, targetId)]--> [swiped-right { swiperId, targetId }, pair-matched { swiperId, targetId }]
  --[default]--> [swiped-right { swiperId, targetId }]
```

The [consistency guide](./CONSISTENCY.md#append-conditions) walks through this example.

- `#name` selects every fact that queries that tag.
- A bare name is the command's boundary, else the fact with that alias, else every fact of that event.
  The boundary covers the events its commands record for that key, and the facts in `on [...]` of those events.
- `@conflict(retry=3)` re-runs the whole decision up to three times, and `@conflict(fail)` returns the conflict to the caller.
  Either annotation may stand without the other.

[`guard-outside-append`](./RULES.md#guard-outside-append) warns about a guard that relies on a fact the condition leaves out, and [`unknown-append-item`](./RULES.md#unknown-append-item) is an error for a condition that names nothing the command reads.
The board notes a written condition on the command, such as `append #pair; retry 3`, and `not in append` on the arrow of each fact it leaves out.

#### Responses

`@returns(...)` says what the caller receives from the write itself, so an app can show the result without waiting for a read model:

```eventline
actor user
boundary Pair(pair)

user -> swipeRight(swiperId, targetId) in Pair(sorted(swiperId, targetId))
  @returns(Match { swiperId, targetId } from pair-matched | swiped-right)
  on [swiped-right*(targetId, swiperId) as theirs]
  --[count(theirs) > 0]--> [swiped-right { swiperId, targetId }, pair-matched { swiperId, targetId }]
  --[default]--> [swiped-right { swiperId, targetId }]
```

The caller receives the first alternative that the branch recorded: `Match` on the match branch, `swiped-right` on the default.

- An alternative, separated by ` | `, is an event the command records, or a shape built from one with ` from `.
- A shape takes its fields from the branch's first recording of the event, else from the `always` edge's.
- When no guarded branch matches, what the `always` edge recorded counts.
- A branch that records none of the alternatives returns nothing.
- A refusal returns its code and a failed write returns the conflict; neither is written in `@returns`.

[`unknown-return`](./RULES.md#unknown-return) is an error for an event the command never records, and [`unsourced-return-field`](./RULES.md#unsourced-return-field) warns about a field its recording lacks.
The board notes the response on the command, such as `returns Match | swiped-right`.

#### Read your own writes

A read model updated after the write can lag, so a caller may not see its own write.
`@position` on a command returns the store's position with the write, and `@awaits(...)` on a read model lets a query carry that position and wait until the projection reaches it:

```eventline
actor user
boundary Pair(pair)

user -> swipeRight(swiperId, targetId) in Pair(sorted(swiperId, targetId))
  @returns(Match { swiperId, targetId } from pair-matched | swiped-right) @position
  @trigger(type=endpoint, name="SwipeApi", route="POST /swipes")
  on [swiped-right*(targetId, swiperId) as theirs]
  --[count(theirs) > 0]--> [swiped-right { swiperId, targetId }, pair-matched { swiperId, targetId }]
  --[default]--> [swiped-right { swiperId, targetId }]

readmodel Matches(swiperId) = [pair-matched*(swiperId)] => { targetId } @query(returns=list)
  @awaits(swipeRight)
  @trigger(type=endpoint, name="MatchesApi", route="GET /matches")
```

- Every write that records an event returns the position, with or without `@returns`; any other outcome returns none.
- `@awaits` names commands, separated by `,`, and a name covers every line of that command.
- A position wait does not give what `@strong` asks for: it covers the caller's own write, not other callers' writes.
- How the position is encoded and passed, and how long a query waits, are not modeled.

[`unknown-await`](./RULES.md#unknown-await) is an error for a command that returns no position.
[`unrelated-await`](./RULES.md#unrelated-await) warns about a command whose events the read model does not fold, and [`inline-await`](./RULES.md#inline-await) about a read model that is never behind.
The board notes `+ position` after the response, and `awaits swipeRight` on the read model.

#### Several routes to one event

When a command records an event on several branches, the board shows every route, across all its blocks and actors.
The event's condition lists them in order, `default` last: `if liked(pairSwipes, targetId) · default`.
Another command that records the event draws one arrow to it, labelled the same way without `if`.
With `always` among the routes, the condition reads `always` alone.
A long list is cut after a whole guard with ` · …`, keeping `default`: at 60 characters on an event, 48 on an arrow.

---

### Primitive 2: Read models (Views / Projections)

A read model is a deterministic projection of events.
`view` is the short form of `readmodel`.

```text
// fragment: placeholders
readmodel ReadModelName(Key) = [Source Events(Key)] => { State Shape }
```

**Example:**

```text
readmodel UserQuota(userId) = [user-authenticated(userId), request-logged*(userId)] => {
  tier,
  remainingRequests,
  resetsIn
}
```

#### Counts and totals

`count(...)` counts events, and `sum(...)` adds up one of their fields, named after a dot.
Both work in a read model's fields and in a guard.

```eventline
actor customer
boundary Show(showId)

customer -> addShow(showId, capacity: number) in Show(showId)
  --[default]--> [show-added { showId, capacity }]

customer -> buySeats(showId, seats: number) in Show(showId)
  on [show-added(showId) as show, seats-sold*(showId) as sold]
  --[sum(sold.seats) + seats > show.capacity]--> reject SHOW_FULL
  --[default]--> [seats-sold { showId, seats }]

readmodel SeatsSold(showId) = [seats-sold*(showId)] => {
  showId,
  sales: count(seats-sold*(showId)),
  seats: sum(seats-sold*(showId).seats)
}
```

| Where | Count | Total |
|---|---|---|
| Read model | `count(seats-sold*(showId))` | `sum(seats-sold*(showId).seats)` |
| Guard, by alias | `count(sold)` | `sum(sold.seats)` |
| Guard, by event | `count(seats-sold)` | `sum(seats-sold.seats)` |

The event must be one the statement reads ([`unread-event`](./RULES.md#unread-event)), and the field one the event has ([`read-unknown-field`](./RULES.md#read-unknown-field)).
Everything else is plain words that nothing checks: a `+` or `<` around a total, and other values such as `latest price`.

#### Update modes

`@update` says how a read model keeps up with its events:

- `@update(inline)`: the write that records an event updates it in the same transaction, so it is current and writes are slower.
- `@update(async)`: a projector updates it after the write commits, so writes stay fast and it can lag.

Without `@update` the mode is not stated, and nothing below applies.

```eventline
actor user
boundary ShortUrl(key)

user -> shorten(key, target) in ShortUrl(key)
  from [ShortUrls(key) @strong as existing]
  --[existing.target]--> reject TAKEN
  --[default]--> [short-url-created { key, target }]

user -> follow(key) in ShortUrl(key)
  --[default]--> [short-url-followed { key }]

readmodel ShortUrls(key) = [short-url-created*(key)] => { target } @update(inline)
readmodel ClickStats(key) = [short-url-followed*(key)] => { clicks: number } @update(async)
```

What a read asks for, against the mode:

- `@strong` must see every committed write, which only an inline read model provides ([`strong-async-read`](./RULES.md#strong-async-read)).
- `@eventual` accepts any lag.
- `@fresh<10s>` accepts lag up to its bound, which is not checked, because the lag of an async read model is not modeled.

An inline read model folds only events recorded in its own store ([`inline-foreign-event`](./RULES.md#inline-foreign-event)).
It is inline in the region of the write; another region sees it after replication.
The `views` listing shows `update inline` or `update async`.

---

### Primitive 3: Policies (Reactors / Sagas / Automations)

A worker or service reacts to an event, evaluates a guard, and emits the next command or event.

```text
// fragment: placeholders
event-name { payload }
--[Guard]--> Worker/Service -> NextCommand()
```

A guard can name the model that scores it, and a recorded event can say how certain it is:

```text
// fragment: placeholders
--[guard]--> [event-name { payload } @confidence(level="low", reason="stale_read")]
event-name { payload } --[scoreBy("model-v1", key) > 0.8]--> [next-event]
```

**Example:**

```text
rate-limit-reached { userId }
  --[violationsLastHour > 50]--> waf-bot -> applyTemporaryBan(userId, duration=15m)
```

**Reading through a read model.**
A policy can read a read model before it acts, in two ways:

```text
readmodel OrdersToShip(cartId) = [order-placed*(cartId), order-shipped*(cartId)] => { cartId }
order-placed from [OrdersToShip] -> fulfilment-worker -> shipOrder(cartId)
from [OrdersToShip] -> fulfilment-worker -> shipOrder(cartId)
```

- The first form starts on the event, which must feed the read model it then reads.
- The second form starts whenever one of its read models changes.

Starting straight from the event, as in `order-placed { cartId } -> fulfilment-worker -> shipOrder(cartId)`, is valid too.
Event Modeling prefers a to-do read model, so `eventmodeling` hints at one and draws it, except for an event from outside, which a translator may start straight from ([`automation-reads-event`](./RULES.md#automation-reads-event)).

`readmodel from [...]` and `view from [...]` are parse errors, because both words declare read models; to read on a schedule, write `every 1 hours from [...] -> ...`.
In other forms both can still be event names, as in `readmodel { id } from [OrdersToShip] -> ...`, and `readmodel from [a] = ...` declares a read model named `from`.

---

### Primitive 4: Boundaries (DCB Sharding & Partitioning)

A boundary is a dynamic consistency boundary and partition strategy, without rigid aggregate roots.
A command states the one it decides in with `in BoundaryName(key)` after its parameters.
It gives one argument per declared key, in order, each any expression, such as `in Order(orderId, tenant(id))` ([`boundary-arity`](./RULES.md#boundary-arity)).
A boundary with no keys, `boundary Global()`, is bound as `in Global()`.
Once a model has a boundary, a command that decides from the events recorded in it, but states no condition of its own, gets a hint ([`boundary-left-out`](./RULES.md#boundary-left-out)).

There are no fixed streams: a decision's boundary is the query it reads, and its [append condition](#append-conditions) checks the write against that read.
So a [tag query](#tag-queries) states a boundary too, and a command may state both.
The board then notes the tags it reads by another value than the boundary's keys, such as `also decides on #payee` (see [Something in several boundaries](./CONSISTENCY.md#something-in-several-boundaries)).

The board brackets a boundary's commands and labels the bracket with their binding, such as `Order(id)`.
An event that others record too stands inside as well.

When the bindings differ, the bracket says `Order` and each command shows its own, such as `state change · in Order(otherId)`.
Keys are compared as written, with spaces collapsed, so `sorted(a,b)` and `sorted(a, b)` differ.
A command with several bindings lists them joined by ` | `, cut at a whole one with ` | …` past 60 characters.

Boundary metadata can formalize the partition and time model:

```text
boundary BoundaryName(userId, window)
  @time(window="fixed:1m", source="clock.wall", clockSkewBudget="<250ms")
```

#### Split choice

`@split(refuse)` or `@split(accept)` states what writes in a boundary do while its regions cannot reach each other: refuse them to stay consistent, or accept them in each region and reconcile later.
The [consistency guide](./CONSISTENCY.md#pacelc) says how this fits PACELC.
A command with no boundary states it on its own line:

```text
// fragment
boundary Username(username) @split(refuse)
user -> swipeRight(swiperId, targetId) @append(#pair) @split(accept)
```

A model without `@split` states no choice.
`parse -f json` and the [listings](../EVENTLINE-AXI.md#what-a-write-does-during-a-split) show the value as `split`.
[`split-guard`](./RULES.md#split-guard) warns when a scope accepts writes and one of its commands rejects on history it reads.

`@split` in any other form, written twice, or on a command that writes in a boundary is a parse error.
On a read model, an event or a policy it is a free annotation that nothing reads.

### Shorter writing

Leave out what has nothing in it, so a first draft can hold names alone.
Both forms mean the same and stay valid, and the formatter keeps the one you wrote.

| Long form | Short form |
| :--- | :--- |
| `readmodel Calendar() = [appointment-added*] => {}` | `readmodel Calendar = [appointment-added*]` |
| `guest -> addRoom()` | `guest -> addRoom` |
| `--[default]--> [room-added]`, after a command | `--> [room-added]` |
| `from [GuestRoster] -> checkoutProcessor -> checkOut()` | `from [GuestRoster] -> checkoutProcessor -> checkOut` |

```text
actor manager

manager -> addRoom
  --> [room-added]

readmodel RoomAvailability = [room-added*]
```

A command still needs an outcome.
What follows `a -> b` decides what `b` is: another `->` makes it a worker that the event `a` starts, and anything else a command that `a` sends.
So `room-added -> mailer -> [mail-sent]` is a worker that records an event.
With `--> [mail-sent]` on the next line, `mailer` is a command ([`unknown-actor`](./RULES.md#unknown-actor)).

---

## 2. Event Modeling patterns in eventline

[Event Modeling](https://eventmodeling.org) describes a system with four patterns.
Each of them can be written in eventline, and the board labels the box with the name in the last column:

| Pattern | Written as | Label on the board |
| :--- | :--- | :--- |
| Command | `customer -> placeOrder(orderId)`, then `--[default]--> [order-placed]` | `state change` |
| View | `readmodel OrdersToShip(orderId) = [order-placed*, shipment-requested*] => { orderId }` | `state view` |
| Automation | `from [OrdersToShip] -> shipper -> requestShipment(orderId)` | `automation` |
| Translation, from another system into this one | `carrier -> recordDelivery(orderId)`, with `system { external: carrier (translator) }` | `translation` |

Work that goes out to another system is an automation, and has no label of its own.
eventline draws on Event Modeling and is not an implementation of it; see [how they differ](./EVENT-MODELING.md#how-eventline-differs-from-event-modeling).

---

## 3. Actors & System Context (Step 0)

Declare these before the commands:

- **Actors**: the people, and outside programs acting like people, that issue commands, as in `actor User { auth: session }`.
- **Externals**: outside systems you depend on, or that push events into yours, in the `system` block's `external:` list.
- **System context**: the `system` block, with external dependencies, data classification and constraints (see [SYSTEM-CONTEXT.md](./SYSTEM-CONTEXT.md)).

[Actor, service or external](./ACTORS.md#actor-service-or-external) says how to choose; see also [Services](./ACTORS.md#services) and [Workers](#workers).

---

## 4. DSL Validation Checklist

Run `eventline-axi validate`, then check what it cannot:

1. Freshness: each critical `from [...]` read says how fresh it must be.
2. Confidence: fallback or stale-driven outputs carry `@confidence(...)`.
3. Model guards: scored decisions name the model and version, as in `scoreBy("model", ...)`.
4. Boundaries: each hot-path command states its partition key and consistency boundary.
5. Policies: failure, abuse and failover reactions are policies.
6. Time: window terms (`currentMinute`, `clock.wall()`, `window.end(...)`) are defined.
7. Cost and ops: capacity, replication risk, owners, alerts and runbook hooks are called out.

---

## 5. Normative Extension Grammar

The syntax at parser level.

```plaintext
// Core
command = actor "->" verb [ "(" params ")" ]
          [ "in" boundary_name "(" [ key_arg { "," key_arg } ] ")" ]   // one key_arg, any expression, per declared key
          [ append ] [ conflict ] [ returns ] [ position ]
          [ annotations ]
          [ "on" "[" event_facts "]" ]
          [ "from" "[" read_model_facts "]" ]
          branch+

params = param { "," param }
param  = name [ "?" ] [ ":" type ]

branch = ( "--[" guard "]-->" | "-[" guard "]->" | "-->" ) ( "[" emitted_events "]" | "reject" CODE )

named_policy      = "policy" PolicyName "=" policy
boundary          = "boundary" boundary_name "(" [ key { "," key } ] ")" [ annotations ]
event_declaration = "event" event_name [ "{" fields "}" [ tags ] ] [ annotations ]
actor             = "actor" Name [ "{" attributes "}" ] [ annotations ]
service           = "service" Name [ "{" attributes "}" ] [ annotations ]
worker            = "worker" worker_name [ "{" attributes "}" ] [ annotations ]   // worker_name on the same line as "worker"
extension_block   = "extension" namespace "{" text "}"   // top level only; "extension", namespace and "{" on one line; only braces end the text
context           = "context" Name [ annotations ] "{" { attribute_line | statement } "}"
read_model_start  = "from" "[" read_model_facts "]" [ annotations ] rule+
id                = "@id(" id_value ")"   // id_value: a lowercase letter, then lowercase letters, digits and -, at most 64 characters
tags              = "@tags(" tag { "," tag } ")"
tag               = tag_name [ ":" ( field | "sorted(" field "," field { "," field } ")" ) ]

event_fact = event_name "(" fact_args ")"
           | event_name "*" "(" fact_args ")"
fact_args  = fact_arg { "," fact_arg }
fact_arg   = param | tag_query
tag_query  = "#" tag_name ":" ( field | "sorted(" field "," field { "," field } ")" )

append   = "@append(" append_item { "," append_item } ")"
append_item = "#" tag_name | alias | event_name | boundary_name
conflict = "@conflict(retry=" positive_integer ")" | "@conflict(fail)"
returns  = "@returns(" response { "|" response } ")"
response = event_name | shape_name "{" field { "," field } "}" "from" event_name
position = "@position"
awaits   = "@awaits(" command_name { "," command_name } ")"   // on a read model
split    = "@split(" ( "refuse" | "accept" ) ")"   // on a boundary, or a command with no boundary

read_model_fact = read_model_name "(" params ")"
          [ freshness ]
          [ "as" alias ]

freshness = "@fresh<" duration ">"
          | "@eventual"
          | "@strong"

read_model = ( "readmodel" | "view" ) name [ "(" params ")" ] "=" "[" event_facts "]" [ "=>" "{" fields "}" ]
             [ update ] [ annotations ]
update     = "@update(" ( "inline" | "async" ) ")"

// Extension metadata
event_emission = event_name "{" fields "}" [ confidence ]

confidence = "@confidence(" confidence_fields ")"
confidence_fields = "level=\"" ("high"|"medium"|"low") "\""
                    [ ",reason=\"" text "\"" ]
                    [ ",asOf=" ( expression | "\"" text "\"" ) ]
// asOf takes any expression up to the next top-level comma or closing parenthesis, or quoted text.

time_annotation = "@time(" time_fields ")"
time_fields = "window=\"" text "\""
              ",source=\"" ("clock.wall"|"clock.event"|"clock.ingest") "\""
              [ ",clockSkewBudget=\"" duration "\"" ]

namespaced_annotation = "@" namespace "." Name [ "(" raw_text ")" ]   // namespace: [a-z][a-z0-9-]*, not "eventline"

// Comments
line_comment  = "//" { any character but a line break }
block_comment = "/*" { any character } "*/"    (no nesting: the first "*/" closes)
```

Normative rules:

1. `on [...]` MUST contain only event facts.
2. `from [...]` MUST contain only read model facts.
3. Event names MUST match `{aggregate}[-fragments]*-{verb}`.
4. `@confidence(...)` MUST be attached to an event where it is recorded, in a command branch, a policy rule or an always edge; it MUST NOT be written on a command, a boundary, a read model, a policy or an event declaration.
5. `@time(...)` SHOULD be declared on a boundary when a windowed guard exists.
6. If a fallback path uses stale reads, emitted events SHOULD include `@confidence(...)`.

---

## 6. Contexts, Refusals, Timers, Notes and Types

All of these are optional.

These words start a statement:

<!-- keywords: written by scripts/build-words-doc.js -->
| Keyword | What it states |
| :--- | :--- |
| `system` | The system being modelled, and what is outside it. |
| `context` | A part of the model with its own names. |
| `actor` | Someone who starts commands. |
| `service` | A component, inside the system or outside it. |
| `worker` | A processor that policies run. |
| `boundary` | The scope in which a decision stays consistent. |
| `readmodel`, `view` | Data folded from events: what a screen shows or a query returns. |
| `scenario` | An example of what the command or read model above it does. |
| `policy` | A named reaction: when something happens, a worker runs a command or records events. |
| `event` | An event and its fields, declared once. |
| `every` | A policy that runs at an interval. |
| `cron` | A policy that runs at set times. |
| `extension` | Facts for another tool, which eventline keeps and does not read. |
| `flow` | Steps that together make one complete idea, across contexts. |
| `from` | A policy that starts whenever a read model changes. |
<!-- end keywords -->

### Contexts

```text
boundary Invoice(invoiceId)

context Billing {
  description: Invoices and refunds
  role: core
  publishes: invoice-opened, invoice-refunded

  user -> openInvoice(amount: number) in Invoice(invoiceId)
    --[default]--> [invoice-opened { invoiceId, amount }]
}
```

A context groups statements into a bounded context.
It is not a boundary: commands in several contexts can share one, and a context usually uses several.
The `system` block stays outside any context.

| Attribute | What it states |
|---|---|
| `description` | What the context is for |
| `role` | `core` or `adapter` |
| `publishes` | The events other contexts may rely on; several lines, or several blocks of the context, add up |
| any other, such as `infrastructure: Postgres` | Kept as written |

When any attribute but `publishes` is written twice in one block, the last one counts ([`repeated-attribute`](./RULES.md#repeated-attribute)).

#### Names in a context

Read models, commands, boundaries and named policies belong to their context, or to the top level, so two contexts may each define a `ShortUrls`.
Within one scope a read model, boundary or named policy is defined once; a second definition is a parse error.
A command may take [several blocks](#strings-comments-and-repeated-blocks).
Events are not scoped: a name means one event across the model.

A bare name means the element of the same context, then the top level's, then the one other context that defines it.
`Context.Name`, with no spaces around the dot, names another context's element in any reference, such as `from [...]`, `in Boundary(...)` or a flow step.
A definition stays bare: `readmodel Shop.Orders` is a parse error.

```text
context Management {
  readmodel ShortUrls(slug) = [url-created*(slug)] => { slug, target }
}

context Navigation {
  readmodel ShortUrls(slug) = [url-visited*(slug)] => { slug, target }
  ShortUrlUser -> navigateTo(slug) from [ShortUrls(slug)]
    --[default]--> [url-visited { slug }]
  ShortUrlUser -> audit(slug) from [Management.ShortUrls(slug)]
    --[default]--> [url-audited { slug }]
}
```

| Rule | Reports |
| :--- | :--- |
| [`ambiguous-name`](./RULES.md#ambiguous-name) | A bare name that several other contexts define |
| [`unknown-context`](./RULES.md#unknown-context) | A context the model lacks |
| [`unpublished-event`](./RULES.md#unpublished-event) | An event read across contexts and missing from `publishes` |
| [`cross-context-read`](./RULES.md#cross-context-read) | A read of another context's read model, under `opinionated` |

Diagrams write `Context.Name`, as in `view:Navigation.ShortUrls`, only when several scopes define the name, and never for a top-level element.
An ambiguous reference draws no arrow, and one that names nothing draws the "not declared" box.
`parse -f json` keeps every name as written.

A context written in several blocks or files is one context, with the first description, the first role that is not `core`, and every block's `publishes`.
`diagram contextmap` draws the contexts and the events that cross between them, and [`--context`](../EVENTLINE-AXI.md#one-context-at-a-time) draws one context of a large model.

### Refusals

```text
user -> signUp(email: text)
  --[an account with this email exists]--> reject EMAIL_TAKEN
  --[default]--> [account-created { email }]
```

`reject CODE` refuses the command and records nothing.
The guard is the reason in plain words; the code is stable, in capitals.
A refusal is not an event; to remember it, record one instead ([`rejection-as-event`](./RULES.md#rejection-as-event)).

The board writes one line per code under the command, such as `rejects EMAIL_TAKEN if an account with this em…`.
Several guards are joined by ` · `, `default` last, each cut at 24 characters, and ` · …` marks guards left out.
Mermaid and DOT put these lines and the other box notes, such as `checks ...`, in the box's label, but leave out `@note` text.

### Timers

```text
every 5 minutes
  from [StaleLeases(sessionId)]
  -> lease-sweeper -> releaseLeases(sessionId)

cron "0 * * * *"
  -> hourly-report -> buildReport()
```

A policy can start on a schedule: `every N seconds|minutes|hours|days` or `cron "..."`.
Each of the five cron fields is a `*`, a number, a range such as `0-6`, a step such as `*/15` or `10-20/5`, or a comma list of these ([`schedule-invalid`](./RULES.md#schedule-invalid)).
Any policy can read read models first with `from [...]`, as a command does.

### Named policies

```eventline
policy NotifyLiker = tweet-liked { tweetId, userId }
  -[userId != ownerId]-> notification-worker -> sendLikeNotification(tweetId, userId)
  -[default]-> audit-worker -> recordLike(tweetId)

readmodel OrdersToShip(cartId) = [order-placed*(cartId), order-shipped*(cartId)] => { cartId }
policy ShipOrders = from [OrdersToShip] -> fulfilment-worker -> shipOrder(cartId)
policy NightlyReport = every 1 days -> reporter -> buildReport()
```

`policy Name =` names any policy: one that starts on an event, on a timer or on `from [...]`.
The name is written like a read model's and is unique in its scope.
It may not be the name of a command or read model there, or of any event.

The board draws a named policy as one processor that lists its workers, and labels each result with its rule's guard.
[The board](./ARCHITECTURE.md#the-board) says how the worker of an unnamed policy is drawn.
Findings call the policy `policy NotifyLiker`.

Without a name and `=`, `policy` is an ordinary name: an actor in `policy -> cmd(...)`, an event in `policy { ... } -> ...`.

### Flows

```eventline
actor Customer

context Shop {
  Customer -> checkout(cartId)
    --[default]--> [order-placed { cartId }]

  readmodel OrdersToCharge(cartId) = [order-placed*(cartId), card-charged*(cartId)] => { cartId }
}

context Billing {
  policy ChargeOrders = from [OrdersToCharge] -> payments -> chargeCard(cartId)

  payments -> chargeCard(cartId)
    --[default]--> [card-charged { cartId }]

  card-charged { cartId } -> mailer -> sendReceipt(cartId)
}

flow PlaceOrder "A customer buys what is in their cart" {
  checkout, ChargeOrders, chargeCard, sendReceipt,
}
```

A flow names the steps that together make one complete idea, such as placing an order, across contexts and files.
The description is optional.
A flow is named like a policy, declared once in the model, and stands at the top level; inside a context, or with no steps, it is a parse error.

- A step names a command, a read model or a named policy, as a reference at the top level does; `Shop.checkout` names the one in `Shop` ([`flow-step`](./RULES.md#flow-step)).
- A command that only a policy runs, such as `sendReceipt` above, counts as a command in that policy's context.
- Each step must lead to the next through an event, a policy, or a [named screen](#triggers) that shows the read model and sends the command ([`flow-gap`](./RULES.md#flow-gap)).
- A flow is one path: an alternative, such as a payment that fails, is a flow of its own, and may share the first steps.

`eventline-axi diagram flow` draws each flow as a row of steps, and the playground highlights a flow you pick on the board.

Only `flow` followed by a name other than `from` on the same line is a flow.
`flow -> worker -> command()`, `flow { id } -> ...` and `flow from [View] -> ...` are policies on an event named `flow`.

### Workers

```eventline
worker notification-worker { concurrency: 4, runtime: lambda } @note("sends receipts and emails")

invoice-paid { invoiceId } -> notification-worker -> sendReceipt(invoiceId)
```

`worker Name` declares the processor a policy names after its trigger, so the model can say things about it.
The attributes are free key-value pairs that eventline keeps and does not interpret.
A worker is declared once across the model, and one declared inside a context belongs to it.

Declaring workers is optional, and changes three things:

- `eventline-axi actors` and `parse -f json` list it in `workers`; the JSON adds its `line`, and its `annotations`, `context` and `id` when written.
- The board draws it even when no policy runs it, as a box labelled `worker` after the last column, hidden with the other [loose ends](./ARCHITECTURE.md#the-board).
- [`worker-unused`](./RULES.md#worker-unused), [`worker-kind-conflict`](./RULES.md#worker-kind-conflict) and, under `opinionated`, [`worker-undeclared`](./RULES.md#worker-undeclared) check it.

A declared service that a policy runs counts as a declared worker; see [Services](./ACTORS.md#services) for when to use one.

Only `worker` followed by a name on the same line is a declaration.
In any other form, such as `worker -> ...` or `worker from [View] -> ...`, it is an event named `worker`.

### Predefined events

```eventline
event item-added { cartId, sku, addedAt }
event cart-abandoned

user -> addItem(cartId, sku)
  --[default]--> [item-added { cartId, sku, addedAt: clock.wall() }]
```

`event name { fields }` writes an event down before anything records it.
The field list is optional and written like a recorded payload, where `name: expression` counts as the field `name`.
An event is declared once in the whole model, and inside a `context` it belongs to that context while nothing records it.

The board draws it from the start, so a model can [begin as a list of events](./EVENT-MODELING.md#starting-with-the-events).
While nothing records it, its box says `declared` instead of `assumed`, or `declared · Shop` when it is declared inside `context Shop`.
It stands after everything else, in the order the events are written, until something records it, checks it with `on [...]`, folds it in a read model or starts an automation from it ([`event-declared-unused`](./RULES.md#event-declared-unused)).
Scenario steps and annotations do not count.
An event that nothing records and commands only check has no box: it is named in their `checks` notes.

The field list is the event's contract, which every recording must match ([`event-contract-mismatch`](./RULES.md#event-contract-mismatch)).
A recording may add computed fields, and read models and `on [...]` facts may use them.

Only `event` followed by an event name is a declaration: `event { id } -> worker -> go(id)` is a policy on an event named `event`.

#### Tags

In a dynamic consistency boundary store an event carries tags instead of belonging to one stream, and each decision reads the tags it needs.
A declaration states them with `@tags(...)` after its field list, on the same line or the next one:

```eventline
event swiped-right { swiperId, targetId } @tags(pair: sorted(swiperId, targetId), swiper: swiperId)

user -> swipeRight(swiperId, targetId)
  --[default]--> [swiped-right { swiperId, targetId }]
```

- A bare name such as `@tags(swiperId)` means `swiperId: swiperId`.
- A tag name is letters, digits and `_`, is used once per event, and may not be `window`.
- A value is one field, or `sorted(field, field, ...)`, which gives the same value whatever the order of its fields.
- Any other value, an empty or second `@tags`, and tags without a field list are parse errors.

[`unsourced-tag-value`](./RULES.md#unsourced-tag-value) warns about a field the declaration lacks, and [`tags-on-recording`](./RULES.md#tags-on-recording) about tags written where an event is recorded.
The board shows only the tags a command [queries](#tag-queries).

### Triggers

```text
auditor -> failAudit(auditId: id)
  @trigger(type=ui, name="AuditingScreen", part="Fail button", route="POST /audits/{id}/fail")
  on [audit-started]
  --[default]--> [audit-failed]

translation-engine -> submitTranslation(text: text)
  @trigger(type=endpoint, name="Translation API", route="PUT /translations/{id}")
  --[default]--> [translation-submitted]
```

`@trigger(...)` says what an actor uses to reach a command, or where a read model is read.

| Key | Meaning |
| :--- | :--- |
| `type` | `ui`, `endpoint`, `cli` or `agent` |
| `name` | The screen, API, command line tool or agent, such as `AuditingScreen` |
| `part` | Optional. The part of it: a button, a toggled read model, a permission-filtered read model |
| `route` | Optional, `ui` and `endpoint` only. `METHOD /path` that this use calls |

A command or read model can have several `@trigger` annotations.
A route belongs to the use, not to the screen, so two commands can share a screen with different parts and routes.
A job that starts on a schedule is a [timer policy](#timers), not a trigger.

The board writes the trigger on the arrow from the actor to the command, or under the read model.
`eventline-axi triggers <file>` lists every one.
[`trigger-type`](./RULES.md#trigger-type), [`trigger-name`](./RULES.md#trigger-name), [`trigger-route`](./RULES.md#trigger-route) and, under `opinionated`, [`command-trigger`](./RULES.md#command-trigger) check them.

### Notes and annotations

```text
user -> postTweet(content: text) @note("the retry is safe because the id is a client token") @planned
  --[default]--> [tweet-created { tweetId, content }]
```

Use `@note("...")`, as often as you like, for what the notation does not model.

A slice has one command, which can record several events ([`slice-multiple-commands`](./RULES.md#slice-multiple-commands)) and defines one read model ([`slice-multiple-views`](./RULES.md#slice-multiple-views)).

eventline knows these annotations, which the library exports as `ANNOTATIONS`:

<!-- annotations: written by scripts/build-words-doc.js -->
| Annotation | Goes on | What it is for |
| :--- | :--- | :--- |
| [`@accept`](#accepting-a-finding-and-open-questions) | command, read model, policy, boundary, worker | The team keeps what a rule reports here, and why. |
| [`@append`](#append-conditions) | command | What the write is checked against: a tag, an alias, an event or the boundary. |
| [`@awaits`](#read-your-own-writes) | read model | A query can carry the position of these commands' writes, and waits until the read model has reached it. |
| `@confidence` | recorded event | How certain this recording is. |
| [`@conflict`](#append-conditions) | command | What the command does when its write fails: try again, or fail. |
| [`@correlate`](#outside-facts-deduplication-and-correlation-keys) | command, read model, policy | The field that ties an outside fact to something in this system. |
| [`@dedupe`](#outside-facts-deduplication-and-correlation-keys) | command, read model, policy | The field that tells a repeat of an outside fact from a new one. |
| `@description` | command, read model | Free text about the element. |
| `@eventual` | read in `from` | Any lag is acceptable for this read. |
| `@fresh` | read in `from` | The read may lag by at most this long. |
| [`@hotspot`](#accepting-a-finding-and-open-questions) | command, read model, policy, boundary | A question the model does not answer yet. |
| [`@id`](#stable-ids) | command, read model, policy, boundary, event declaration, context, actor, service, worker | A stable name, so a tool finds the element again after a rename. |
| [`@link`](#linking-diagrams) | command, read model, policy, boundary | What this box opens: another diagram, or an address. |
| `@note` | command, read model, policy, boundary, actor, service, worker, context | Free text that diagrams show as a tooltip. |
| `@optional` | read in `from` | The read may find nothing the first time. |
| `@planned` | command, read model, policy | Decided, but not built. |
| [`@position`](#read-your-own-writes) | command | The write returns its position in the store. |
| [`@projection`](#read-models-and-screens) | read model | Other parts of the model read it, and no screen shows it. |
| [`@query`](#reading-a-read-model) | read model | How the read model is read, and whether it gives one row, a list or a page. |
| [`@returns`](#responses) | command | What the caller receives from the write. |
| `@slice` | command, read model, policy | The unit of delivery this belongs to. |
| [`@source`](#translation-source) | command, event declaration | The outside system a command translates from, or an event comes from. |
| [`@split`](#split-choice) | boundary, command | What writes do while regions cannot reach each other. |
| `@state` | command, read model, policy | Work backed by stored state. |
| `@story` | command, read model, policy | The story this belongs to, for tools that track slices. |
| `@strong` | read in `from` | The read must see every committed write. |
| [`@tags`](#tags) | event declaration | The tags a query can find this event by. |
| `@time` | boundary | How time windows are measured here. |
| [`@trigger`](#triggers) | command, read model | The screen, endpoint, command line or agent that reaches this. |
| [`@update`](#update-modes) | read model | Whether it is updated in the same write as its events, or after it. |
<!-- end annotations -->

Any other name is kept and draws an [`unknown-annotation`](./RULES.md#unknown-annotation) warning with the nearest known name.

### Namespaced annotations

```text
boundary Tweet(tweetId)

user -> postTweet(text) in Tweet(tweetId) @id(post-tweet) @arch.op(rps=2000, p99=100ms)
  --[default]--> [tweet-posted { tweetId, text }]
```

A tool attaches its own facts to an element with `@<namespace>.<name>`, optionally followed by `( ... )`.
`eventline` is reserved, so `@eventline.slice` is a parse error.
It goes wherever an element takes annotations, but not on an event in a list, such as `on [cart-opened @arch.y]` or `[item-added { id } @arch.y]`.

eventline does not read the value, which only has to balance its brackets and quotes.
`parse -f json` lists these annotations in written order, apart from the element's `annotations`, with the value exactly as written:

```text
"namespaced": [{ "namespace": "arch", "name": "op", "raw": "rps=2000, p99=100ms", "line": 3 }]
```

`raw` is `null` for a bare `@arch.flag`, and an event declaration's list is at `events[].declared.namespaced`.

An extension built on `@productline/kernel` checks its own namespace when it is [loaded](../EVENTLINE-AXI.md#extensions-and-sidecars), with `check(model, { extensions: [arch] })` or `--extension`.
An annotation it does not declare, or does not allow on that kind of element, is an error.
Without the extension, as in the playground, [`unchecked-namespace`](./RULES.md#unchecked-namespace) counts what nothing checked.

### Extension blocks

```text
boundary Tweet(tweetId)

user -> postTweet(text) in Tweet(tweetId) @id(post-tweet)
  --[default]--> [tweet-posted { tweetId, text }]

extension arch {
  // one deployable unit for the social features
  unit Social { services: TweetFeed, UserTimeline }
}
```

A fact that spans elements, such as which services deploy together, goes in an extension block at the top level of a model file.
Inside a context a block is a parse error, and so is `extension eventline`.
`extension`, the namespace and `{` go on one line; anywhere else `extension` is an ordinary name.
A model may hold several blocks.

eventline does not read the text; it only finds the `}` that matches the first `{`:

- Only `{` and `}` count, so `note see 1) here` is safe, and none inside a quoted string or a comment does.
- A comment opens at the start of a line or after a space, `(`, `{`, `[` or `,`, so in `link http://x/}` the `}` closes the block.
- An odd `"` starts a string that runs on, so the block is reported as never closed, at its opening line.

When a model has blocks, `parse -f json` lists them in written order, with the text exactly as written:

```text
"extensionBlocks": [{ "namespace": "arch", "text": "\n  // one deployable unit ...\n", "line": 6, "endLine": 9 }]
```

The diagrams ignore blocks, and the playground highlights their text as eventline.
A loaded extension reports an error at the line inside the block, or at the block's line when it cannot read the block at all.
A namespace's text can also live in a [sidecar file](../EVENTLINE-AXI.md#extensions-and-sidecars) beside the model, such as `shop.arch`.

### Stable ids

```text
context Billing @id(billing) {
  boundary Invoice(invoiceId) @id(invoice)

  Customer -> payInvoice(invoiceId) in Invoice(invoiceId) @id(pay-invoice)
    --[default]--> [invoice-paid { invoiceId }]
}

actor Customer { auth: session } @id(customer)
service Stripe @id(stripe)

event invoice-paid { invoiceId, amount } @id(invoice-paid)

view OpenInvoices = [invoice-opened*, invoice-paid*] => { invoiceId } @id(open-invoices)

policy NotifyOnPayment = invoice-paid @id(notify-on-payment)
  -> notification-worker -> sendReceipt(invoiceId)

from [OpenInvoices] @id(chase-open-invoices) -> reminder-worker -> sendReminder(invoiceId)
```

`@id(...)` gives an element a stable id, so a tool that keeps data about it, such as diagram positions, review comments or generated code, finds it again after a rename.

| Element | Where `@id` goes | In `parse -f json` |
|---|---|---|
| Command | `actor -> name(params) [in Boundary(args)] @id(x)` | `commands[].id` |
| Read model | `view Name(params) = [...] => { shape } @id(x)` | `views[].id` |
| Boundary | `boundary Name(params) @id(x)` | `boundaries[].id` |
| Policy on an event or a timer | `<trigger> @id(x) -> ...` | `policies[].id` |
| Policy that starts from read models | `from [ReadModel] @id(x) -> ...` | `policies[].id` |
| Event declaration | `event name [{ fields }] @id(x)` | `events[].declared.id` |
| Actor, service | `actor Name [{ attrs }] @id(x)` | `actors[].id`, `services[].id` |
| Worker | `worker Name [{ attrs }] @id(x)` | `workers[].id` |
| Context | `context Name @id(x) { ... }` | `contexts[].id` |

Annotations follow an element's header, including its `{ ... }` block, except on a context, where they go before `{`.
A named policy takes `@id` in the same place: `policy P = <trigger> @id(x) -> ...`.

An id is written like `pay-invoice` (see `id_value` in the [grammar](#5-normative-extension-grammar)) and is unique across the whole model ([`duplicate-id`](./RULES.md#duplicate-id)).
Never change one that other tools may have used, and never reuse a deleted element's.
Ids are optional: an element without one is identified by its name ([`id-coverage`](./RULES.md#id-coverage), under `opinionated`).

The id belongs to the element, not to the block, so one block or every block of a command, context, actor or service may write it ([`id-conflict`](./RULES.md#id-conflict)).
The same command name in two contexts is two commands, actor and service names are matched without regard to case, and every policy statement is an element of its own.

An `id:` attribute on an actor, service or context is an ordinary attribute, not an id.
`@id` where an element is only used, such as on a recorded event, a fact, a read model's source or a scenario step, is a parse error.
An id is not a diagram box id such as `cmd:postTweet`: diagrams key boxes by name.

### Types

Parameters take an optional type: `signUp(name: text, age?: number, tags: list[text])`.
A type is free text, usually `text`, `number`, `id`, `datetime`, `yesno`, `list[T]` or a name you define.

### Event naming

`event-naming` in the `system` block sets what `validate` expects: `kebab` for `{aggregate}-{verb}`, `pascal` for `AccountCreated`, or `none`.
Without it, names are not checked.

### Translation source

```text
carrier -> acceptShipment(shipmentId: id) @source(system="Carrier", version="v2")
  --[default]--> [shipment-accepted]
```

`@source(system, version)` on a command names the outside system, and the version of its contract, that the command translates from ([`source-system`](./RULES.md#source-system)).
The actor is the translator, declared in `system { external: carrier (translator) }`.

On an event declaration it names the system an outside event comes from:

```text
event gps-updated @source(system="GPS")

gps-updated -> hotel-translator -> translateToLocation()
```

The model may record the same event itself, as in a sync that runs in both directions; a loop can still start with it, so [`dependency-cycle`](./RULES.md#dependency-cycle) stays silent.
A translation reads the events of one system ([`translation-many-systems`](./RULES.md#translation-many-systems)).

### Reading a read model

```text
readmodel OpenInvoices(accountId: id) = [invoice-opened*(accountId)] => { invoiceId: id } @query(returns=list, spec="the open invoices of an account")
readmodel Totals(accountId: id) = [invoice-opened*(accountId)] => { sum: number } @projection
```

`@query(returns, spec)` says how a read model is read: `returns` is `one`, `list` or `page` ([`query-returns`](./RULES.md#query-returns)), and `spec` is a line of plain words.
With `list` or `page`, the fields between `=> {` and `}` describe one row, not the whole list.
What is true of the whole list, such as its total, is a second read model with `returns=one`:

```eventline
actor customer

customer -> placeOrder(orderId, customerId, amount: number)
  --[default]--> [order-placed { orderId, customerId, amount }]

readmodel Orders(customerId) = [order-placed*(customerId)] => { orderId, amount } @query(returns=page)

readmodel OrderTotals(customerId) = [order-placed*(customerId)] => {
  orders: count(order-placed*(customerId)),
  amount: sum(order-placed*(customerId).amount)
} @query(returns=one)
```

A parameter says which list is read, and a filter lets the reader narrow it:

```eventline
actor clerk

clerk -> queuePayment(paymentId, payeeId, status, amount: number)
  --[default]--> [payment-queued { paymentId, payeeId, status, amount }]

readmodel Payments(payeeId, status?, amount?: range) = [payment-queued*(payeeId)] => { paymentId, status, amount } @query(returns=page)
```

| Written | Means |
|---|---|
| `payeeId` | The key, which the reader always gives |
| `status?` | A filter on one value; left out, every row comes back |
| `amount?: range` | A filter from one value to another, either of which may be left out |
| `period: range` | The same, but the reader has to give it |

The key belongs between the brackets after `=`, or in a `count(...)` or `sum(...)`; when nothing uses it, the read model shows the same for every value ([`read-unused-parameter`](./RULES.md#read-unused-parameter)).
A filter is not repeated between the brackets after `=`, which say what the read model holds.
Its name may also be no field, such as `search?` or `limit?`; a name that is close to a field is reported as a typo ([`read-unknown-field`](./RULES.md#read-unknown-field)).

`@projection` marks a read model that other parts of the model read and no screen shows ([`projection-trigger`](./RULES.md#projection-trigger)).
A command guard should not read a field of a `list` or `page` read, because one key finds a set of rows ([`list-read-guard`](./RULES.md#list-read-guard)).

A read that can find nothing the first time is marked `@optional`, as in `from [Existing(id) @optional]`; `@optional` never belongs in `on`.
A duplicate check should read the events instead (see [Absence checks](#absence-checks)).

### Scenarios

```text
auditor -> failAudit(auditId: id)
  --[default]--> [audit-failed]
  scenario "Fail an audit" {
    Given an audit is in progress
    When the auditor presses Fail
    Then the audit is recorded as failed
  }
```

A `scenario "name" { ... }` block goes right after the command or read model it checks, and there can be several; anywhere else it is an error.
It holds acceptance criteria, as Gherkin or any other plain lines, kept exactly as written apart from common indentation.
It ends at a line that holds only `}`.

#### Scenarios as steps

Written as steps, a scenario can be checked by the tools.
Use lowercase keywords, one step to a line:

```eventline
user -> pay(id) in Account(id)
  --[too poor]--> reject NO_FUNDS
  --[default]--> [paid { id }]
  scenario "refused when there is no money" {
    given [account-opened { id: 1 }]
    when pay(id: 1)
    then reject NO_FUNDS
  }
```

- `given [...]` lists events that already happened, and may repeat; `given []` says that nothing has happened yet.
  It may also name a read model with what it shows, as in `given [Rooms { roomId: 1 }]`; an event of the same name wins.
- `when command(...)` is exactly one command, the one the scenario sits under; `when addRoom` means `when addRoom()`.
- `then [...]` lists the events it records, or `then reject CODE` names a refusal of that command.
- A line of that shape makes the whole scenario steps.
  Anything else, such as `Given a user`, is prose, and mixing the two is an error.

Under a read model there is no `when`: the events are given, and `then` names the read model once for each row it shows.

```eventline
manager -> addRoom(roomId)
  --[default]--> [room-added { roomId }]
readmodel Rooms() = [room-added*] => { roomId }
  scenario "a new room is listed" {
    given [room-added { roomId: 1 }]
    then [Rooms { roomId: 1 }]
  }
```

`eventline-axi scenarios <file>` lists each scenario, what it checks and how many lines it has.
[`scenario-steps`](./RULES.md#scenario-steps), [`scenario-unknown-event`](./RULES.md#scenario-unknown-event), [`scenario-unknown-field`](./RULES.md#scenario-unknown-field) and [`scenario-then-mismatch`](./RULES.md#scenario-then-mismatch) check the steps.
[`scenario-empty`](./RULES.md#scenario-empty) and [`scenario-duplicate`](./RULES.md#scenario-duplicate) check every scenario, and under `slicerm` [`rejection-uncovered`](./RULES.md#rejection-uncovered) asks for one per refusal.

### Linking diagrams

`eventline-axi diagram --links` turns a box into a link to the same thing in another diagram.
A flow step and its box on the board open each other, a box of the timeline opens the same box on the board, a context on the context map opens its first command or read model, and an actor or outside system on the board opens the system context.
`@link` on a command, read model, policy or boundary replaces that element's derived links in every diagram:

```eventline
readmodel Orders(orderId) = [order-placed*(orderId)] => { status: text }
  @link(to="context", node="sys", label="The whole system")
  @link(url="https://wiki.example.com/runbooks/orders")
```

- `to` is a diagram: `eventmodel`, `timeline`, `context`, `contextmap` or `flow`.
  `node` is a box id on it, such as `view:Orders`, `cmd:postTweet`, `sys` or `flow:PlaceOrder:2`; leave it out to open the whole diagram.
- `url` is an address instead, and `label` is the tooltip.
- A box with several links shows one arrow badge for each and opens the first.

[`link-target`](./RULES.md#link-target) and [`link-url`](./RULES.md#link-url) check them.

### Outside facts: deduplication and correlation keys

A command that an outside system issues can arrive twice.
`@dedupe(scanId)` on the command, read model or policy that consumes it names the field that tells a repeat from a new one.
`@correlate(parcelRef)` names the field that ties the fact to something in your system.
For a command of your own that a caller sends again, see [Surviving a retry](./CONSISTENCY.md#surviving-a-retry).
Both can list several names ([`translation-no-dedupe`](./RULES.md#translation-no-dedupe), under `opinionated`).

### Accepting a finding, and open questions

`@accept(rule="many-events", reason="One fact told in two parts")` on a command, read model, policy, boundary or worker says the team knows a rule reports something there, and why.
The finding stays in the list with its reason and its severity.
`rule` may name [a namespace](../EVENTLINE-AXI.md#profiles-namespaces-and-tiers), as in `rule="arch.x"`.
[`accept-invalid`](./RULES.md#accept-invalid) and [`accept-unused`](./RULES.md#accept-unused) check it.

`@hotspot("Does the guest lose the deposit?", kind=assumption, category=rule)` records something the model does not answer yet.

- `kind` is `question` (the default), `assumption` or `request`; a request says what must change with `concerns="scenario"`.
- `category` is `action`, `data`, `next`, `rule`, `example`, `view`, `who` or `time`.
- `status` is `open` (the default) or `resolved`; `opinionated` hints at open ones ([`hotspot-open`](./RULES.md#hotspot-open)).

### Strings, comments and repeated blocks

- Inside a string, `\"` is a quote, `\\` is a backslash and `\n` is a line break.
- A comment starts at `//` when it begins a line or follows a space, so `https://example.com` is safe in a value.
- A block comment runs from `/*` to the first `*/`, also inside quotes, so use `//` on a line such as `cron "*/5 * * * *"`.
- Inside `( )`, `{ }` and `[ ]` a block comment opens only at the start of a line or after a space, `(`, `{`, `[` or `,`.
  In a context attribute value it opens only at the start or after a space, so `paths: src/*.dsl` stays a value.
- It never opens inside a quoted string, and one that is never closed stops the parse where it opened.
- Scenario prose keeps its comments; inside a typed step's brackets a block comment closes on its own line.

A command name written in several blocks, by one actor or several, is one command with one parameter list ([`command-signature-mismatch`](./RULES.md#command-signature-mismatch)).

- The board draws one command box, with an actor box for each caller: `actor:<name>`, then `actor:<name>@<actor>`, such as `actor:save@bob`.
  Names that differ only by case are one caller.
- The box takes its parameters and slice from the first block, and its boundary from the first block that names one.
  A caller with other parameters shows them on its arrow, such as `(other)`.
- `@planned` on any block marks the box, and a later `@description` replaces an earlier one.
  Rules read each block's own `@slice`.

### Layout

`eventline-axi format` and the Format button in the app lay a model out this way, and change nothing else.

- Each level is indented two spaces.
- A line inside `{ }`, `( )` or `[ ]` sits one level inside the line that opened the bracket, and a closing bracket at that line's level.
- The further lines of a statement, such as `on [...]` or a branch, sit one level inside its first line.
- A comment on a line of its own sits at the level of the code line after it, or at its body's level before a closing bracket or at the end of the file.
- A run of blank lines becomes one, and the file ends with one line break.
- Line breaks, spacing inside a line, and any text that [the parser keeps as written](../EVENTLINE-AXI.md#formatting-a-model) stay.

### Conventions that need no syntax

Tools can rely on these plain attributes:

- `ports: a, b` and `implements: a` on a context are the ports a core declares and an adapter implements; `validate` does not check them yet.
- `language: 1.2` in the `system` block is the version of the language that wrote the file, so a tool can refuse a newer one than it knows.

---

## Read models and screens

"View" means a screen to many Event Modeling practitioners, so eventline keeps the two apart.

- A **read model** is data folded from events, whether or not a screen shows it.
- A **screen** is where a person sees a read model or starts a command, written as `@trigger(type=ui, name="CartScreen")`.
  The board shows it on the arrow from the actor, or as `read in CartScreen` under a read model.
- An endpoint, a command line tool or an agent is a place too, never a read model.

```eventline
readmodel CartSummary(cartId: id) = [item-added*(cartId)] => { items: list[text], total: number }
  @trigger(type=ui, name="CartScreen", part="Cart summary")

customer -> checkout(cartId: id)
  @trigger(type=ui, name="CartScreen", part="Checkout button")
  from [CartSummary(cartId)]
  --[default]--> [order-placed]
```

`CartSummary` is the read model and `CartScreen` is the screen.
