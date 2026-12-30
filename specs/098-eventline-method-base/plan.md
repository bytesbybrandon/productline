# Implementation Plan: a faithful Event Modeling base

**Spec**: [spec.md](./spec.md) | **Date**: 2026-12-29 | **Status**: Approved on 2026-12-29

Twelve parts and one release of `eventline-axi`.
The owner said yes to questions 3, 4 and 5, so 10, 11 and 12 are built.

Parts that touch the same docs share a pull request, one commit for each part:

- the first has 1, 2, 3 and 5;
- the second has 4 and 6;
- the third has 7;
- every other part has its own.

9 is built by the lane that works on the app's address.
11 and 12 are built before release A, so one release and one new pin are enough.
A second release, and a part 13 that took it over, fell away.

## Why there are releases in it

productline, frontline and archline do not use the eventline of this repository.
They pin the published `eventline-axi` 1.33.0, and see a changed rule only after a release and a new pin.
productline also takes completion and a few other files of eventline's app straight from the repository.
So eventline changes first, the lead releases it, and one pull request moves the pins together with everything that names the sets.
In between, productline still offers the four old sets with the old engine, which fits together.

## What holds for every pull request

- **Tests first.** A failing test for each changed rule, then the change.
- **Stored results change only on purpose.** `guarantee`, `diagram-goldens`, `rules-1.22.json` and frontline's goldens are written again only where the spec says so, and the pull request lists what differs.
- **Built files move along.** `docs/RULES.md` comes from the catalogue, and `site/eventline.js` from `scripts/build-site.js`.
- **Docs move in the same pull request**, each with a docs-steward plan that the lead approves.
- **Suites.** eventline's `npm test` and `npm run measure`, and those of the products and the kernel when the change reaches them. Budgets for bundles stay as they are.
- **No version change.** A release is the lead's step.

## Order

| # | Part | Needs |
|---|---|---|
| 1 | productline's tests compare with the engine that it uses | |
| 2 | Rules stop calling a right model wrong | 1 |
| 3 | An outside event goes straight to its processor | 1 |
| 4 | The sets: method, opinion, and no workshop | 2 |
| 5 | Specifications for views and automations | 1 |
| 6 | A translation reads one system | 4 |
| 7 | The proof | 2 to 6 |
| 11 | Shorter writing | 7 |
| 12 | A processor drawn once | 7 |
| | **Release A, by the lead**: 2.0.0, because a set and a rule go away | 11, 12 |
| 8 | The products take release A | A |
| 9 | A chosen set survives a reload | |
| 10 | The start set | 8, 9 |

After each of them `main` is consistent: 2, 3 and 5 correct rules inside today's sets, 4 changes all names inside eventline in one step, and 8 does the same for the products.

## 1. productline's tests compare with the engine that it uses

`e2e-productline/findings.spec.ts` checks the page, which has the published engine, against the command line of this repository.
The first changed rule would make it fail although nothing is wrong.
It takes the command line of the `eventline-axi` that the app is built with.
Other tests that mix the two in the same way get the same fix, and no test gets weaker.

## 2. Rules stop calling a right model wrong

In `lib/rules/profile.js`:

- `dependency-cycle` reports a loop only when nothing in the model starts it.
  The test in the spec becomes one function that collects the events that can happen until no more are found.
  The loops are found as today, and one is kept only when none of its members can start.
- `unsourced-view-field` is silent when an event it reads states no fields, and `unsourced-event-field` when the command or a fact it needs states none.

In `lib/rules/core.js`:

- `unknown-actor` is silent for a processor that a policy runs.
- `unpublished-event` reports only a context that has a `publishes` list.
- `event-naming` runs only when the model sets it.

**Tests**: the six loops of the spec, one test on each side of every other change, and the two published models without their `dependency-cycle` warning.
**Speed**: the check stays inside the edit budget of 50 ms at 30 kB, measured with `npm run measure` and the 30 kB model.

## 3. An outside event goes straight to its processor

- `Model.needsImpliedReadModel` answers no for an event that nothing in the model records.
  The rule `automation-reads-event` and the board both ask it, so they change together.
- An outside event that only a read model uses becomes a box, instead of a line of text under the read model.

**Look**: pictures of the hotel, the appointments, `payment-webhook` and `rate-limiter`, before and after, sent to the lead before the review.
**Tests**: the board's goldens, and one test for each point.

## 4. The sets: method, opinion, and no workshop

One pull request, because the command line, the playground and eventline's app must agree on the names.

- `lib/rules/catalogue.js`: 20 rules move, `policy-guard` goes, and the sets are

  | Set | Includes | Raised to a warning |
  |---|---|---|
  | `eventmodeling` | | |
  | `opinionated` | `eventmodeling` | `no-events`, `view-sources`, `unsourced-event-field`, `unsourced-view-field`, `slice-multiple-commands`, `dependency-cycle` |
  | `slicerm` | `opinionated` | `slice-multiple-views`, `automation-reads-event` |

- `workshop` leaves the command line, the playground, eventline's app, the board's comments, the tests and the docs.
  productline follows in 8.
  The kernel keeps `demote` and its own test profile of that name.
- Names in the apps: Language, Event Modeling, Opinionated, Stricter.
- `EVENT-MODELING.md` gets the method's rules with their sources, our opinions as a layer, and what we leave out, the check for a destination included.
  It keeps saying that eventline draws on Event Modeling.
- archline's design document names `eventline:opinionated`.

A link with `p=workshop` opens with the start set, as any unknown name does.

**Tests**: every rule is in exactly one set, `slicerm` reports what `opinionated` reports and more, and no hint of the base is a warning in `eventmodeling`.
The finding counts of the seven examples become the table in the spec, now from a real run.
If a number differs from the table, I report it and correct the spec.

## 5. Specifications for views and automations

- `scenario-steps`: a scenario under a read model needs `given` and `then`, and no `when`.
- `then [...]` under a read model names that read model, and nothing else.
- `scenario-unknown-event`: a name in `given [...]` may be a read model when no event has that name.
- `scenario-unknown-field` checks the fields of the read model's shape, and is silent when there is no shape.

The parser does not change.
**Tests**: the two examples of the spec, and one broken example for each point.
**Docs**: "Scenarios as steps" in `LANGUAGE.md`.

## 6. A translation reads one system

`translation-many-systems` in `eventmodeling`, a hint.
It reports a read model that a processor starts from, or a processor itself, when its outside events name two systems with `@source(system="...")`.

**Tests**: one system, two systems, and events without `@source`, which stay silent.

## 7. The proof

- The appointments, the hotel with and without its lanes as contexts, and the four example specifications become test models.
- Each has no finding under `core` and `eventmodeling`.
- The names and arrows of the first two boards are compared with a list written down from the published pictures.
- For each method rule, one model that follows it and one that breaks it.
- Our seven examples without fields and scenarios get no finding about either.

The proof itself changes no behaviour.
If it finds a gap, the gap gets its own fix first.
It found two:

- `unsourced-return-field` asked for fields of an event whose fields the model does not state.
- A model or context without a box, such as a list of events alone, gave an error instead of an empty board.

It also moves `dependency-cycle` to `core` as a hint, see Loops in the spec.

The try-out by two or three people who know the method is the owner's to arrange, and the texts that say "draws on" wait for it.

## 8. The products take release A

- The pins of productline's app and project store, frontline and archline, and the lockfile.
  archline and frontline pin `@productline/kernel` 0.1.2 by its tarball, and move to 0.1.3 with `eventline-axi` 2.0.0.
  The lockfile holds a copy of kernel 0.1.2 for productline's `eventline-axi` 1.33.0, which goes away with that pin.
- productline's `findings.ts`: the four sets with their names and descriptions, without `workshop`.
- frontline's goldens lose the findings that leave `core`.
- Tests that name a set or a finding, and stored pictures where a board changed.
- The box of a processor above its own command has the id `actor:<command>` since 12, where it was `pol:<worker>`.
  productline builds `pol:` ids itself in `putPolicies` and `boxesIn` of `names.ts` and in `placeOf` of `contexts-view.ts`, and these follow.
- A saved link with `&n=pol:<worker>` must still find the processor's box, or open the model without an error.
- archline's boards of `contexts.dsl` and `same-names.dsl` are drawn differently.
  Which recordings and browser tests they reach is looked up before anything is written again.

**Suites**: all of productline, frontline and archline.

## 9. A chosen set survives a reload

The choice belongs to the project or model and stands in its address, as in a link.

- **productline**: the address of a project carries `&p=` beside `&side=`, in `side.ts` and `use-project.ts`, and the view opens with it.
- **eventline's app**: an untouched first draft has no address today.
  When a set is chosen, it gets the address that Share would give it, which holds the text and the set.
- A project opened from the list, without an address, opens with the start set.

**Tests**: for productline's saved project and untouched first draft, and for eventline's app: choose, reload, and see the same set.
Then open a second project, and see that it does not take the choice over.

[Spec 095](https://github.com/bytesbybrandon/productline/pull/423) proposes to retire eventline's app.
If the owner decides that first, its part here falls away.

## 10. The start set (question 3)

The apps start with `eventmodeling`, and Opinionated is one switch away:

- One constant in each of the playground, eventline's app and productline.
  This needs no release.
- A link and an address name the set whenever it is not that start, so `core` is then written and a link without a set means `eventmodeling`.
- The command line keeps `core`.

**Look**: pictures of the first screen of each app, because the board then draws implied read models.

## 11. Shorter writing (question 4)

- **Parser**: the three short forms of the spec, and `()` optional after the command that a processor sends.
  The next sign after `a -> b` decides, as in the spec's table.
- **The formatter keeps the form that was written.**
- **Completion and the coloured text** know the short forms.
  productline takes completion from the repository, so a suggestion that its engine cannot read must not reach it before 8.
  If completion cannot tell the two apart, its part moves to 8.
- **Messages**: a command without an outcome gets the text of the spec.
- **The slip** `room-added -> mailer`, then `--> [mail-sent]`.
  When the name before the first arrow is an event of the model and no declared actor, `unknown-actor` says first what was probably meant:
  `"room-added" is an event. To let it start the processor "mailer", write room-added -> mailer -> [mail-sent]. As written, "mailer" is a command that an actor called "room-added" sends`.
  This needs no guess, because the model itself says that the name is an event.
  When nothing else in the model mentions the name, eventline cannot know, and the usual message stays.

**Tests**: every row of the spec's table, the 59 models of the repository parsing to the same result, both published models equal in short and long form, and the slip with and without the event known.
The parse time at 30 kB is measured before and after.

## 12. A processor drawn once (question 5)

- `lib/diagram/board.js`: when a policy sends a command whose actor is its own processor, the actor's box above the command is the processor, and the policy gets no box of its own.
- A command that somebody else sends too keeps that actor's box beside it.
- A processor that sends two commands stands above each, as an actor does today.
- A named policy with several rules, and a processor that records events itself, are not covered by the mock.
  They keep today's drawing unless the pictures show a clear form for them.

**Look**: pictures of every example with an automation, before and after, sent to the lead before the tests are written again.
**Tests**: the board's goldens and order tests, the links from box to line, and the drawing time at 30 kB.
productline's stored pictures follow in 8.

## Risks

- **Pictures change** in 8, 10 and 12, and I look at each before it is stored again.
- **4 is the largest.** Its size is in names, goldens and docs, and the rules themselves change in 2.
- **Other lanes** may work in `findings.ts`, `use-project.ts` and the playground when 4, 8 and 9 are built. I check open branches before each and tell the lead.
