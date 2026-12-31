# Event storming, Event Modeling and DCB

Three ideas come up together when people design event-driven systems: event storming, Event Modeling and Dynamic Consistency Boundaries (DCB).
They solve different problems, and they fit together.
This page says what each one is for, where eventline sits, and how eventline differs from Event Modeling.

## Event storming: finding out what happens

Event storming is a workshop format created by Alberto Brandolini.
People who know different parts of a business put orange sticky notes on a long wall, one for each thing that happens, such as "order placed" or "payment failed".
They add the commands that cause those events, the people involved, and the rules they find along the way.

The result is shared understanding and a list of questions.
It is made to explore a domain quickly, with everyone in the room, and it does not need tools.
It is not meant to be a design you build from.
The notes are loose, they are not strictly ordered, and the wall is usually photographed and left behind.

## Event Modeling: turning that into a design

Event Modeling was developed by Adam Dymitruk, and it grew out of the same family of workshops.
It keeps the idea that a system is a series of events, and it adds what a team needs to build from them.

An Event Modeling board is a timeline, read from left to right:

- **Screens** at the top, drawn as wireframes: what a person sees and uses.
- **Commands**: the requests to change something.
- **Events**: the facts that are recorded as a result.
- **Read models**, also called views: what a screen shows, built from events.
- **Automations**, also at the top: a processor that works through a to-do list, without a person.
- **Translations**: information that crosses from one system to another, put into words the receiving system uses.

Every piece connects to the next one, so a gap shows up as a missing arrow.
A team can work through the board one slice at a time, and each slice is small enough to build and test on its own.
The model is detailed enough to build from, which an event storm usually is not.

Teams often do both.
They storm to find the events and the questions, and then they model to settle the design.
If you have run an event storm and asked "now what do we build from this?", Event Modeling is the usual next step.
The [eventline language](./LANGUAGE.md) draws on Event Modeling, and [some things differ](#how-eventline-differs-from-event-modeling).

## How eventline draws the board

`eventline-axi diagram eventmodel` draws the board with three rows, read left to right in time:

| Row | What sits there |
| :--- | :--- |
| `ACTOR` | Actors, timers and processors; a screen or other trigger names the actor's arrow |
| `COMMAND · READ MODEL` | Commands and read models, side by side in time |
| `EVENT` | Events |

- Event Modeling starts an automation from a to-do read model, so pending work is visible and resumable.
  When the model names none, the board draws a dashed one labelled `implied read model` under `--profile eventmodeling`, `opinionated` or `slicerm`.
  Under the default `core` the event's arrow runs straight into the processor, because the model states no read model.
- An event from outside, which nothing in the model records, goes straight into the processor under every rule set, as in a translation.
- A dotted arrow runs from each event a command reads in `on [...]` to that command.
  A fact whose event has no box on the board is written on the command instead, as a `checks ...` note, such as `checks cart-opened (assumed)` when nothing in the model records it.
  A star beside the arrow's head means that the command reads every matching event, perhaps none, as `item-added*` does.
- An event from outside that a read model uses has a box of its own, with a dashed outline.
- The dashed arrow means "read model read".

### Starting with the events

Event Modeling starts by writing down the events that come to mind.
In eventline that is a list of `event` lines:

```eventline
system Hotel {}

event room-added
event room-booked
event guest-checked-in
```

The board draws them in the order they are written, each marked `declared`, because nothing records them yet.
When a command records one, as in `Guest -> bookRoom(roomId)` with `--> [room-booked]`, its box moves under that command and loses the mark.
The others wait after everything else.

### Words for the same thing

Event Modeling, SliceRM and eventline do not always use the same word.
This table maps them.

| Classic Event Modeling | SliceRM | eventline |
| :--- | :--- | :--- |
| Read model | Read model, labelled "Query" in DCB mode and "View model" in classic mode | `readmodel` (`view` is the short form) |
| Screen | Trigger, the generic element for a screen, endpoint, CLI or agent | `@trigger(type=ui)` |
| Automation | Automation | The board draws a processor; the text writes a policy with a worker |
| Translation | Translator | Translation, with the translator declared in `system` |

Many practitioners say "view" for a screen, which is why eventline says read model for the data and screen for where it is shown.
See [Read models and screens](./LANGUAGE.md#read-models-and-screens).

## How eventline differs from Event Modeling

eventline draws on Event Modeling and is not an implementation of it.
It borrows from Dynamic Consistency Boundaries too, and is not affiliated with or endorsed by the people behind either.
This section describes eventline as it is today.
What it says about Event Modeling comes from two pages on eventmodeling.org: [What is Event Modeling?](https://eventmodeling.org/posts/what-is-event-modeling/) and the [cheat sheet](https://eventmodeling.org/posts/event-modeling-cheatsheet/).

### What is the same

- A system is described as commands, events and read models, on a timeline read from left to right.
- The four patterns of Event Modeling can each be written; [the language reference](./LANGUAGE.md#2-event-modeling-patterns-in-eventline) shows how.
- Information needs an origin.
  Where a model writes fields, `validate --profile eventmodeling` hints at a field of an event or a read model that nothing supplies.
- Behaviour is specified with examples in the form given, when, then.

### What is different

| | Event Modeling | eventline |
| :--- | :--- | :--- |
| Form | A visual blueprint that a group builds together | Text, from which the board is drawn |
| Slice | Each pattern on the board, such as one command or one view, can be seen as a slice, the smallest work to hand to a developer | `@slice("name")` is an optional label on a command, a read model or a policy; one label can hold a command and a read model, and the board is drawn the same without it; `diagram timeline` draws a frame for each slice |
| Screens | Wireframes across the top, which can be split into swimlanes for different people | The board has no row of screens: a screen is a name on the actor's arrow to a command, or the note `read in CartScreen` under a read model. The timeline draws a small screen above a person's command, and above a read model that states one |
| Paths | An example from start to finish, with no branching | A command has a branch for each outcome, each behind a guard, rejections included |
| Order | The events are arranged in a line that tells a plausible story | The order is worked out from what each command, read model and policy uses |
| Events | Arranged in swimlanes, for parts of the system that separate teams can own | One row of events; such parts are `context` blocks, with a diagram of their own (`contextmap`) |
| Automations | A processor works through a to-do view, and the event it causes ticks the row off | A policy can read a to-do read model, and can also start straight from an event or on a schedule; the event it causes can tick the row off in the same read model |
| Translations | The same chain as an automation: events of one other system, a view, a processor, a command | A call from an outside system can go straight to a command; a processor that starts from an outside event, with or without a read model between them, can be written too, and the board labels it an automation |
| Consistency | The two pages do not describe Dynamic Consistency Boundaries | A command can state its boundary, and the board draws a bracket around it |

### What `--profile eventmodeling` checks

This rule set holds what the two pages ask for and a program can see.
Every finding is a hint, because a model may still be on its way, and a model with names only can pass without one.

| What Event Modeling says | Source | Rule |
| :--- | :--- | :--- |
| A command records one or more events | [Command Pattern](https://eventmodeling.org/posts/event-modeling-cheatsheet/#command-pattern) | [`no-events`](./RULES.md#no-events) |
| A view is fed by events | [View Pattern](https://eventmodeling.org/posts/event-modeling-cheatsheet/#view-pattern) | [`view-sources`](./RULES.md#view-sources) |
| All information has an origin | [Completeness Check](https://eventmodeling.org/posts/what-is-event-modeling/#completeness-check) | [`unsourced-event-field`](./RULES.md#unsourced-event-field), [`unsourced-view-field`](./RULES.md#unsourced-view-field), [`unsourced-boundary-key`](./RULES.md#unsourced-boundary-key), [`assumed-events`](./RULES.md#assumed-events) |
| An automation works through a to-do view | [Automation Pattern](https://eventmodeling.org/posts/event-modeling-cheatsheet/#automation-pattern) | [`automation-reads-event`](./RULES.md#automation-reads-event) |
| A translation reads the events of one system | [Translation Pattern](https://eventmodeling.org/posts/event-modeling-cheatsheet/#translation-pattern) | [`translation-many-systems`](./RULES.md#translation-many-systems) |
| A slice is one pattern, so it holds at most one command and one view | [Slicing](https://eventmodeling.org/posts/event-modeling-cheatsheet/#slicing) | [`slice-multiple-commands`](./RULES.md#slice-multiple-commands), [`slice-multiple-views`](./RULES.md#slice-multiple-views) |

Under every rule set, eventline also hints at a loop: steps that wait on each other while nothing in the model starts them ([`dependency-cycle`](./RULES.md#dependency-cycle)).
Often a first step is missing, or one of the events comes from outside.
A to-do view that the outcome of its own automation ticks off is no such loop.

### What eventline adds as its own opinion

`--profile opinionated` includes the rules above, raises five of them and the hint on loops to a warning, and adds eventline's own view of a good model.
Event Modeling asks for none of what it adds, such as:

- **Consistency**: each command says what its decision depends on, and each read of a read model says how current it must be.
- **Outside facts**: the field that tells a repeated delivery from a new one.
- **Contexts**: a context reads published events, and not another context's read model.
- **Scenarios**: every command and read model has one.
- **Loose ends**: open hotspots, unused events, undeclared processors and missing ids.

`--profile slicerm` goes further, for tools in which a slice is one unit of delivery.
The [rules reference](./RULES.md) lists every rule with its set.

### What eventline leaves out on purpose

An eventline model is light by choice.
Its job is to settle requirements and reach agreement quickly.
Every extra detail distracts from that, and is one more thing to change.
So where Event Modeling asks for wireframes, and for the origin and destination of every field, eventline asks for neither:

- **Screens** are not drawn on the board.
  A model can name a screen and the part of it that is used, and does not have to.
- **Event properties** are not needed: `[order-placed]` is a complete event.
  Fields can be written where they matter, as in `[order-placed { orderId, item }]`, and the check for an origin looks only at fields that are written.
- **Table schemas** are not part of the language.
  How events and read models are stored is settled elsewhere.
- **The destination of information** is not checked: no rule reports a written field that nothing reads.

### What eventline does not cover today

- The workshop: Event Modeling has seven steps, from brainstorming to scenarios, and eventline does not say how a group should work.

## DCB: how big a decision is

A system that records events still has to decide which events a command may rely on, and what must not change while it decides.
The classic answer is the aggregate: one object owns a group of events, and a command locks the whole group.

Dynamic Consistency Boundaries, conceived by Sara Pellegrini and Milan Savic and described at [dcb.events](https://dcb.events/), scope a decision by what it reads instead.
A command names the events that matter to it, by a key such as `userId`.
It checks that nothing relevant to that key has changed, and it records its own events.
Two commands for different keys never contend, and one command can use facts from more than one kind of entity without a fixed aggregate in the way.

In eventline, a command states its boundary with `in Boundary(key)`, or with tag queries.
The board draws a bracket around a command that states `in Boundary(key)` and its events.

- **Tags**: an event declaration can state the tags a DCB store keeps for it, such as `@tags(pair: sorted(swiperId, targetId))`.
  A command reads events by those tags in `on [...]`, such as `swiped-right*(#pair: sorted(swiperId, targetId))`, and the tag queries a decision reads are its boundary.
- **Append condition**: it checks the write against that read, so two decisions on the same pair cannot both succeed on stale facts.
  A command states it with `@append(#pair)`, and what it does on a conflict with `@conflict(retry=3)`.
- **Response**: the write knows its result at once, so a command can return it to its caller with `@returns(...)`, such as the match, without waiting for a read model.
- **Position**: a command can also return its position with `@position`, and a read model with `@awaits(...)` lets the caller's next query wait for it, so the caller reads its own write.

See [the glossary entry on boundaries](./GLOSSARY.md#boundary-dynamic-consistency-boundary).

## Where eventline fits

| Idea | What it gives you | In eventline |
| :--- | :--- | :--- |
| Event storming | A shared view of the domain | The events and commands you find become the first lines of a model |
| Event Modeling | A blueprint you can build from | Commands, events, read models and policies, drawn as a board by `eventline-axi diagram eventmodel` |
| DCB | A decision scoped by what it reads | `in Boundary(key)` on a command, bracketed on the board, or tag queries in `on [...]`, shown on its decides-from arrows; the append condition from `@append(...)` and `@conflict(...)`, noted on the command; all checked by `validate` |
| System design | A design you can explain and defend | The same model, plus a context diagram derived from it |

eventline is a notation and a command line tool.
It does not run your system and it does not replace the workshop.
It gives you a text form of the design, so it can be reviewed, kept in git and checked.

## Where to go next

- If you want to write a first model, read the [language reference](./LANGUAGE.md) and then the [worked examples](./EXAMPLES.md).
- If you are preparing for a system design interview, start with the [thinking guide](./THINKING-GUIDE.md).
- To look up a term, use the [glossary](./GLOSSARY.md).
- Event Modeling itself is described at [eventmodeling.org](https://eventmodeling.org).
- Dynamic Consistency Boundaries are described at [dcb.events](https://dcb.events/).
