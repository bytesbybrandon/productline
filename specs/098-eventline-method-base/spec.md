# Feature Specification: a faithful Event Modeling base, with eventline's opinions as a layer on top

**Branch**: `feat/eventline-method-base` | **Created**: 2026-12-29 | **Status**: Draft, waiting for the answers under Questions

**Input**: [Issue 479](https://github.com/bytesbybrandon/productline/issues/479), first in the order of [issue 486](https://github.com/bytesbybrandon/productline/issues/486).
[Issue 478](https://github.com/bytesbybrandon/productline/issues/478), the optional board view with slices as columns, stays its own work.

## The goal

A person who knows Event Modeling writes a model from it in eventline, and nothing in it is called wrong.
What eventline adds to the method is a layer that the person chooses.

The owner's bounds:

- The rule set for the method keeps the name `eventmodeling`.
- The language stays light: screens, event properties and table schemas are never required.
- eventline must never look like Event Modeling done badly.
- Nothing has to stay compatible with older versions.

## The problem, measured

I wrote the method's two published models in eventline with names only, and ran today's rules on them.
They are the appointments board of the cheat sheet and the hotel of "What is Event Modeling?", and [both are below](#the-two-published-models).

| Model | `core` today | `eventmodeling` today | `eventmodeling` after |
|---|---|---|---|
| Appointments | 6 findings | 8, one a warning | 0 |
| Hotel | 15, one a warning | 18, two of them warnings | 0 |

"After" is today's output with the changes of this spec applied by a script, not a run of finished code.

Four causes:

1. **Our opinions run under every rule set.**
   `core` always runs, and it holds rules such as `command-inputs` and `boundaries`.
   Moving rules out of `eventmodeling` alone would leave 6 and 15 findings.
2. **The to-do list is called a loop in which nothing can start.**
   That is the method's own automation pattern.
3. **The rules ask for detail that the model does not have.**
   A read model with fields over an event without fields gets an `unsourced-view-field` warning, although the model never said what the event carries.
4. **The grammar asks for detail too.**
   A read model needs `()` and a shape, and a command needs `()` and a named outcome.
   Our docs say that detail is optional.

## The rule sets after the change

| Set | Holds | Includes | Rules of its own |
|---|---|---|---|
| `core` | What makes the text contradict itself, or a part of our layer that is written wrongly | | 66 |
| `eventmodeling` | The method, every finding a hint | | 8, and 1 new |
| `opinionated` | How we think a good model looks | `eventmodeling` | 16 |
| `slicerm` | A slice is one unit of delivery | `opinionated` | 2 |
| `workshop` | Everything in `opinionated`, as hints | `opinionated` | 0 |

`core` still runs under every set.
Today there are 93 rules: 75 in `core`, 16 in `eventmodeling` and 2 in `slicerm`.
One is removed, one is new, and 20 move.

The method's rules are hints in `eventmodeling`.
From `opinionated` on, those that are warnings today are warnings again.

## 1. The rules of the method

Sources, all read for this spec:

- **CS**: the [cheat sheet](https://eventmodeling.org/posts/event-modeling-cheatsheet/)
- **WI**: [What is Event Modeling?](https://eventmodeling.org/posts/what-is-event-modeling/)
- **TS**: [Event Modeling and traditional systems](https://eventmodeling.org/posts/event-modeling-traditional-systems/)

The site has no separate article on slices or on translation: both are sections of CS and WI.

| # | The method says | Source | eventline today | Gap, and what this spec does |
|---|---|---|---|---|
| 1 | Four blocks: trigger, command, event, view | CS | An actor or processor, a command, an event, a read model | None |
| 2 | A trigger may be an empty box with a name | CS | The actor's name is enough, and `@trigger` is optional | None |
| 3 | Each box starts as a name, and detail comes later | CS | Parentheses, a shape and a named outcome are required | **Gap.** They become optional, see [Shorter writing](#shorter-writing) |
| 4 | An event is a business fact that changed state, in business words | CS, WI step 1 | `event-naming` warns by default about a name of one word, such as the hotel's `registered` | **Gap.** The check runs only when the model sets `event-naming` |
| 5 | Command pattern: trigger, command, one or more events | CS | `no-events` | It moves from `core` to the base |
| 6 | View pattern: events, view | CS | `view-sources`, `view-from-view` | `view-sources` moves to the base, and `view-from-view` stays an error of the language |
| 7 | A view is passive and cannot refuse | WI | A read model has no refusal | None |
| 8 | Automation: events, view, processor, command, events. The view is a to-do list, and the new event ticks the row off | CS, WI | `automation-reads-event` asks for the view, and `dependency-cycle` warns about the tick | **Gap.** The warning goes, see [Loops](#loops) |
| 9 | There is no business logic in the processor | CS | `policy-guard` asks for a condition in it | **Contradiction.** `policy-guard` is removed |
| 10 | Translation: another system's events become ours, or ours go to it | CS, WI | An outside actor and a command, or a processor that starts from an outside event | **Gap.** `automation-reads-event` no longer reports a start from an outside event |
| 11 | The read side of a translation reads the events of one system | CS | Not checked, and `@source` on an `event` line is accepted and then dropped | **Gap.** New rule `translation-many-systems`, and `event` keeps its `@source`, see [question 8](#6-questions-for-the-owner) |
| 12 | All information has an origin | WI, completeness check | `unsourced-event-field`, `unsourced-view-field`, `assumed-events` | **Gap.** The two field rules stay silent where the source states no fields |
| 13 | All information has a destination | WI, completeness check | Not checked | Left out, see [question 6](#6-questions-for-the-owner) |
| 14 | Commands are specified with given, when, then | WI step 7 | Checked | None |
| 15 | Views are specified with given, then | WI step 7 | A step scenario on a read model gets a warning | **Gap.** `given [...]` and `then ReadModel` are accepted |
| 16 | An automation is specified as given a view, when a command, then events | WI, its picture | `given [ReadModel]` gets a warning about an unknown event | **Gap.** `given` accepts a read model |
| 17 | Each specification belongs to exactly one command or view | WI step 7 | The grammar ensures it, and `slice-no-scenario` reports the missing ones | A first draft has none, so `slice-no-scenario` moves to `opinionated`, see [question 1](#6-questions-for-the-owner) |
| 18 | Each pattern on the board can be seen as a slice, the smallest work to hand over | CS | Each command and read model counts as one, `@slice` names it, and `slice-multiple-commands` and `slice-multiple-views` check the names | None |
| 19 | Events stand in lanes for the parts that teams own | WI step 6 | `context` blocks, not drawn as lanes. Reading an event across them warns that it is not in `publishes` | **Gap.** `unpublished-event` reports only a context that has a `publishes` list. Lanes on the board belong to issue 478 |
| 20 | One timeline from start to finish, without branches | WI | The board has one order. Guards and refusals are our layer | None |
| 21 | No code or logic in the model | TS | Guards and expressions are optional | None. The docs name them as our layer |
| 22 | A step that returns in a workflow is the same command or view | WI | One command, and the board repeats a box and marks it | None |
| 23 | Screens stand at the top, in lanes for each person or system | WI steps 2 and 3 | Actors stand at the top, and a screen is an optional `@trigger` | On purpose, see [part 5](#5-left-out-on-purpose) |

The method's two pages differ on translation.
CS puts a view between the outside events and the translator, and the hotel picture in WI lets the translator read the events directly.
The base accepts both, and also our short form with an outside actor.

## 2. Every rule, marked

- **Method**: the method says it, with the row of the table above.
- **Opinion**: our own view of a good model.
- **Language**: the text contradicts itself, names something that does not exist, or uses a part of eventline wrongly.
  These rules are ours too, but say nothing about how to model.

### Method: the set `eventmodeling`

| Rule | Row | From | Change |
|---|---|---|---|
| `no-events` | 5 | `core` | A hint |
| `view-sources` | 6 | `core` | A hint |
| `assumed-events` | 12 | `core` | None: an event declared with `event name` is already silent |
| `unsourced-event-field` | 12 | here | A hint. Silent when the command, or a fact it needs, states no fields |
| `unsourced-view-field` | 12 | here | A hint. Silent when an event it reads states no fields |
| `automation-reads-event` | 8, 10 | here | Silent when the event comes from outside |
| `slice-multiple-commands` | 18 | here | A hint |
| `slice-multiple-views` | 18 | here | None |
| `translation-many-systems` | 11 | new | A hint when one read model or processor of a translation reads events of two outside systems |

### Opinion: the set `opinionated`

| Rule | From | Why it is ours |
|---|---|---|
| `command-inputs` | `core` | The method does not ask which facts a command needs |
| `command-boundary`, `boundaries` | `core` | Consistency boundaries are not part of the method |
| `freshness` | `core` | Nor is how current a read model is |
| `command-trigger` | `core` | A name is enough for a trigger |
| `rejection-as-event` | `core` | The method does not forbid a failure as an event, and its own example records `Notification Failed` |
| `dependency-cycle` | `eventmodeling` | The method has no such check. It changes, see [Loops](#loops) |
| `event-declared-unused` | `eventmodeling` | Step 1 of the method lists events before anything uses them |
| `hotspot-open` | `eventmodeling` | Hotspots come from Event Storming |
| `translation-no-dedupe` | `eventmodeling` | A matter of delivery, not of the method |
| `many-events` | `eventmodeling` | The method allows several events |
| `view-many-sources` | `eventmodeling` | The method sets no limit |
| `cross-context-read` | `eventmodeling` | The method draws such arrows freely |
| `worker-undeclared` | `eventmodeling` | A name is enough for a processor |
| `slice-no-scenario` | `eventmodeling` | Specifications are the method's last step. Asking for them in every model is ours |
| `id-coverage` | `eventmodeling` | Ids are for tools |

The set `slicerm` keeps its own two, both opinions: `rejection-uncovered` and `route-duplicate`.

`policy-guard` is removed and not moved, because it asks for what row 9 forbids.

### Language: `core`

These 25 can report on any model:
`on-facts`, `from-facts`, `view-from-view`, `command-signature-mismatch`, `unknown-actor`, `duplicate-id`, `id-conflict`, `ambiguous-name`, `unknown-context`, `unknown-annotation`, `unchecked-namespace`, `accept-invalid`, `accept-unused`, `event-contract-mismatch`, `event-naming`, `link-target`, `link-url`, `schedule-invalid`, `scenario-name`, `scenario-empty`, `scenario-duplicate`, `scenario-steps`, `scenario-unknown-event`, `scenario-then-mismatch`, `scenario-unknown-field`.

Five of them change:

- `unknown-actor` is silent for a processor that a policy already runs.
- `event-naming` runs only when the model sets it.
- `event-contract-mismatch` comes from `eventmodeling`, because the two texts contradict each other.
- `scenario-steps` and `scenario-unknown-event` accept rows 15 and 16.

These 41 report only on a part of our layer that the model uses:

| Part | Rules |
|---|---|
| Boundaries, tags and consistency (16) | `unknown-boundary`, `boundary-arity`, `lagging-guard`, `list-read-guard`, `unsourced-tag-value`, `tags-on-recording`, `unknown-tag-query`, `unsourced-tag-query`, `unknown-append-item`, `split-guard`, `guard-outside-append`, `strong-async-read`, `inline-foreign-event`, `unknown-await`, `unrelated-await`, `inline-await` |
| Outcomes and guards (8) | `missing-default`, `always-repeated`, `default-rejects`, `duplicate-default`, `default-not-last`, `empty-guard`, `duplicate-guard`, `optional-on` |
| Contexts, services, workers and flows (6) | `unpublished-event`, `service-kind`, `worker-kind-conflict`, `worker-unused`, `flow-step`, `flow-gap` |
| Returns and queries (4) | `unknown-return`, `unsourced-return-field`, `query-returns`, `projection-trigger` |
| Sources, confidence and hotspots (4) | `source-system`, `confidence-placement`, `confidence-level`, `hotspot-invalid` |
| Triggers (3) | `trigger-name`, `trigger-type`, `trigger-route` |

Of these, only `unpublished-event` changes, as row 19 says.

## 3. What changes for a user

### The to-do list

```text
actor guest

guest -> pay()
  --[default]--> [payment-requested]

readmodel PaymentsToProcess() = [payment-requested*, payment-succeeded*] => {}

from [PaymentsToProcess] -> paymentProcessor -> processPayment()

paymentProcessor -> processPayment()
  --[default]--> [payment-succeeded]
```

| Rule | `eventmodeling` today | `eventmodeling` after | `opinionated` after |
|---|---|---|---|
| `dependency-cycle` | Warning: "wait on each other in a loop, so no order of work can start" | | |
| `unknown-actor` on `paymentProcessor` | Hint | | |
| `command-inputs`, on both commands | Hint | | Hint |
| `boundaries` | Hint | | Hint |
| `slice-no-scenario` | Hint | | Hint |

### Loops

Today every loop is reported.
After the change, `dependency-cycle` reports a loop only when nothing in it can ever start:

- A command that a processor sends can start only when such a processor can.
- Every command also needs each plain fact in its `on [...]` to be possible.
  A fact with `*` may read none, so it is no reason to wait.
- A processor can start when its event can happen, or an event of its read model.
- An event can happen when something that records it can start, or when nothing in the model records it.

A command that needs only its own event is not reported, as today, because a loop has at least two members.

| Loop | Today | After |
|---|---|---|
| The to-do list, which its own outcome ticks off | Warning | Silent |
| A renewal: the outcome of a round starts the next one, and a person starts the first | Warning | Silent |
| Book and cancel, where booking reads earlier bookings and cancellations with `*` | Warning | Silent |
| Two commands that each need the other's event | Warning | Warning |
| Two processors that each start from the other's event, and nothing else starts them | Warning | Warning |
| A to-do list that only its own outcome fills | Warning | Warning |

I tried this test in a scratch script on these six, on the 59 `.dsl` files of the repository and on the two published models.
Four of those 61 models get the warning today, and in all four the loop can start.

### Fields only where the model has them

```text
actor guest

guest -> pay(amount)
  --[default]--> [payment-made]

readmodel Sales() = [payment-made*] => { total, day }
```

Today: a warning that no event carries `total` and `day`.
After: silent, because `payment-made` states no fields.
With `[payment-made { amount }]` the finding returns, as a hint in the base and as a warning in `opinionated`.

### Shorter writing

| Today | Also accepted after |
|---|---|
| `readmodel Calendar() = [appointment-added*] => {}` | `readmodel Calendar = [appointment-added*]` |
| `guest -> addRoom()` | `guest -> addRoom` |
| `--[default]--> [room-added]` | `--> [room-added]` |

The short and the long form mean the same.
A command still needs an outcome, because the command pattern ends in an event.

### The examples we ship

| Example | `eventmodeling` today | `eventmodeling` after | `opinionated` after |
|---|---|---|---|
| `billing` | 7 | 3 | 6 |
| `payment-webhook` | 4 | 2 | 4 |
| `rate-limiter` | 6 | 3 | 5 |
| `swipe-right-pair-stream` | 1 | 0 | 1 |
| `swipe-right` | 2 | 1 | 2 |
| `twitter-pure` | 11 | 4 | 10 |
| `username` | 1 | 0 | 1 |

"Today" is measured, and "after" is the same filter as above.
None of the seven has a scenario, so each keeps the `slice-no-scenario` hint in `opinionated`.

### What else the change reaches

- **eventline**: the list of rule sets in the command line, the playground and the app.
- **eventline's docs**: `EVENT-MODELING.md`, `LANGUAGE.md`, the generated `RULES.md` and the docs site.
- **eventline's board**: a processor that starts from an outside event no longer gets an implied read model.
- **productline**: the list of rule sets in `findings.ts`, with their names and descriptions.
- **archline**: its set `arch:design` includes `eventline:eventmodeling`, and has to include `eventline:opinionated` to keep what it reports today.
- **frontline**: its recorded reports hold `policy-guard` and other findings of `core`, and get shorter.
- **The kernel**: its README, example and tests name `eventline:eventmodeling`, which still exists.

## 4. How we prove the base

1. **The two published models are test files.**
   Each passes with no finding, hints included, under `core` and under `eventmodeling`, in the short and the long form.
2. **They are complete.**
   The hotel also has its lanes as contexts.
   The four example specifications beside it are step scenarios in a third file, because they use names that are not on its board, such as `Paid` and `Entered Hotel`.
   That file passes with no finding too.
3. **Each pattern has a pair of tests.**
   One model follows it and gets no finding, and one breaks it and gets exactly the hint of its rule.
4. **Detail is never asked for.**
   A test removes all fields and scenarios from every example we ship, and expects no finding about either under `core` and `eventmodeling`.
5. **The board shows the same things.**
   A test compares the boxes and arrows of both models with a list written down from the published pictures.
6. **People who know the method try it.**
   Two or three practitioners write a model of their own.
   Until then our texts say that eventline draws on Event Modeling, and not that it is built on it.

What I saw on today's board of the two models, beside the published pictures:

| The method | Our board | Where it goes |
|---|---|---|
| One gear for a processor | The processor twice: as an automation, and as the actor of its command | [Question 5](#6-questions-for-the-owner) |
| The outside events go straight to the hotel's translator | An implied read model between them | This spec |
| Outside events are drawn in their lane | An outside event that only a read model uses is a line of text under it | This spec: it becomes a box |
| Lanes for the parts that teams own | One row for all events | Issue 478 |
| Screens at the top | Actors at the top | Issue 478, optional |

### The two published models

Appointments, from the [cheat sheet](https://eventmodeling.org/posts/event-modeling-cheatsheet/):

```text
actor visitor

visitor -> addAppointment()
  --[default]--> [appointment-added]

readmodel Calendar() = [appointment-added*] => {}

readmodel AppointmentsWithoutForecast() = [appointment-added*, weather-predicted*] => {}

from [AppointmentsWithoutForecast] -> weatherProcessor -> addWeatherForecast()

weatherProcessor -> addWeatherForecast()
  --[default]--> [weather-predicted]

event weather-forecast-changed

readmodel ChangedPredictions() = [weather-forecast-changed*] => {}

from [ChangedPredictions] -> translator -> translateChangedWeather()

translator -> translateChangedWeather()
  --[default]--> [weather-prediction-updated]
```

The hotel, from [What is Event Modeling?](https://eventmodeling.org/posts/what-is-event-modeling/):

```text
actor manager
actor guest

guest -> register()
  --[default]--> [registered]

manager -> addRoom()
  --[default]--> [room-added]

readmodel RoomAvailability() = [room-added*] => {}

guest -> bookRoom()
  --[default]--> [room-booked]

readmodel CleaningSchedule() = [room-booked*] => {}

manager -> readyRoom()
  --[default]--> [room-readied]

guest -> checkIn()
  --[default]--> [checked-in]

event gps-updated

gps-updated -> hotelProximityTranslator -> translateToLocation()

hotelProximityTranslator -> translateToLocation()
  --[default]--> [guest-left-hotel]

readmodel GuestRoster() = [checked-in*, guest-left-hotel*] => {}

from [GuestRoster] -> checkoutProcessor -> checkOut()

checkoutProcessor -> checkOut()
  --[default]--> [checked-out]

guest -> pay()
  --[default]--> [payment-requested]

readmodel PaymentsToProcess() = [payment-requested*, payment-succeeded*] => {}

from [PaymentsToProcess] -> paymentProcessor -> processPayment()

paymentProcessor -> processPayment()
  --[default]--> [payment-succeeded]

readmodel SalesReport() = [payment-succeeded*] => {}
```

The four GPS cards of the picture are four occurrences of one event, which its example specification calls `GPS Update`.
The event names follow our spelling.

## 5. Left out on purpose

- **Screens.** A trigger is a name.
  Screens belong to frontline, and to the optional view of issue 478.
- **Required fields.**
  The method checks every field before the work is done.
  It also describes a variation that skips this last check and accepts the rework, and that is our default: agreement on the requirements comes first.
  Whoever writes fields gets the check.
- **Table schemas.**
  They are not part of a model.
- **The workshop.**
  eventline writes down what comes out of the seven steps, and does not lead a group through them.
- **A new concept for slices.**
  Each command and each read model already counts as one, and `@slice` names it.
- **Commands without outcomes.**
  The method allows a box that is only a name.
  In eventline, the first draft of a command names its event too.

The docs say each of these next to what the method asks for.

## 6. Questions for the owner

1. **Does a hint count as a finding in "the published example passes with no finding"?**
   Recommendation: yes.
   The published boards have few specifications or none, so `slice-no-scenario` can then not be in the base, and moves to `opinionated`.
   If hints do not count, it stays in the base, and both published models get one hint.
2. **Is `opinionated` the right name, and does `slicerm` include it?**
   Recommendation: yes to both.
   The apps would then offer Language, Event Modeling, Opinionated and Stricter, and Workshop as today.
3. **Which set do the command line and the apps start with?**
   Recommendation: `core`, as today.
   With `eventmodeling` as the start, boards would also draw implied read models by default.
4. **Do we add the shorter writing?**
   Recommendation: yes.
   Without it a names-only model needs `()` and `=> {}` everywhere, and that is detail the owner did not want to require.
   It reaches the parser, completion and the language docs.
5. **Is a processor drawn once?**
   Recommendation: yes, as the last pull request of issue 479.
   It is the most visible difference from the method's pictures, but it changes every board with an automation.
6. **Do we check that all information has a destination?**
   Recommendation: no.
   A rough count finds 40 of the 66 event fields in our seven examples that nothing in the model reads, such as the time of a tweet.
   Most are there for good reason, so the hint would be noise.
   The docs would name it as a check we do not make.
7. **Do we remove `policy-guard`, or keep it in `opinionated`?**
   Recommendation: remove it.
   It asks for a condition in the processor, and the method says that the processor has none, so our layer would call the method wrong.
8. **Do we add the rule `translation-many-systems`?**
   Recommendation: yes.
   The cheat sheet states it as a limit, and it is the only such limit that we do not check.
   It reports only on events with `@source(system="...")`, so a light model never meets it.
