# Feature Specification: a screen can say its data may be old

**Branch**: `docs/frontline-old-data-spec` | **Created**: 2026-12-27 | **Status**: Waiting for an answer to the questions at the end

**Input**: M44 in [spec 078's parity list](../078-productline-model-diagrams/parity.md), and question 5 of spec 091.
The mock's productline warns "It can be 5 minutes old, and no screen says so" when Architecture caches a read model.
frontline has no fact with which a screen says that, so today the warning could never go away.

## The fact

```eventline
readmodel ToolCatalogue(category: text) = [tool-added*(category)] => { toolId, name }
  @query(returns=list)
  @trigger(type=ui, name="CataloguePage")
  @front.old(5m)
```

| Written | What the screens say |
|---|---|
| `@front.old(5m)` | This can be up to 5 minutes old. |
| `@front.old(1h)` | This can be up to 1 hour old. |
| `@front.old` | This can be out of date. |

- **FR-001**: `@front.old` MUST go on a read model, and nowhere else.
  Every screen that shows the read model then says it, so there is nothing to write for each screen.
- **FR-002**: Its value MUST be a whole number above zero with `s`, `m`, `h` or `d`, as in archline's `ttl 5m`, or nothing.
  Any other value is reported as a `front` finding and draws nothing, as for the other front facts.
- **FR-003**: frontline MUST write the sentence, in the words of the table.

**Why a time and not a sentence of one's own**, as `@front.empty("...")` has: productline can compare a time with the cache.
When someone changes the cache from five minutes to an hour, the screen's "5 minutes" is wrong, and a free text would hide that.

**What it is not:**

- `@update(async)` says that a read model lags behind its events, with no limit.
  It stays as it is, with its "not caught up" state.
- `@fresh<10s>` is on a command's read, and says how much lag that command accepts.
  No screen shows it.

## What is drawn

- **FR-004**: The wireframe MUST show the sentence under the read model's name, above its fields, in frontline's page and in the app.
- **FR-005**: The full design MUST show it in small, muted text between the read model's heading and its rows or fields, with enough space above that it does not read as help for a filter.
- **FR-006**: Both MUST show it in every state of the screen, the empty list included: an old list can be empty when a new one is not.
  It adds no state of its own, because the data can be old at any time and nobody can see when it is.
- **FR-007**: A suggested screen MUST show it too, as it shows the read model's other facts.

## What frontline checks

- **FR-008**: The five checks and their count MUST stay as they are, with or without the fact.
  frontline knows nothing of caches, so it cannot say that the fact is missing, and it MUST NOT ask for it.

## What productline reads

- **FR-009**: Each read model on a screen that `frontline()` returns MUST have `old`: `null`, or `{ age, text }`.
  `age` is the time as written, such as `"5m"`, or `null` when none is given; `text` is the sentence.

productline already holds these screens, so it needs no new function: it finds the read model by its name and context among the parts of the stated screens, and looks at `old`.
What it then says is productline's own, in the panel of spec 091, which keeps room for it:

| The cache | The screen | productline says |
|---|---|---|
| any | on no stated screen | Nothing here: the panel already says that it is on no screen |
| `ttl 5m` | no `old` | It can be 5 minutes old, and no screen says so. |
| no `ttl` | no `old` | It can be out of date, and no screen says so. |
| `ttl 1h` | `@front.old(5m)` | It can be 1 hour old, and its screens say 5 minutes. |
| no `ttl` | `@front.old(5m)` | It can be out of date for longer than the 5 minutes its screens say. |
| `ttl 5m` | `@front.old(5m)`, a longer time, or `@front.old` | Nothing |

A `ttl` in `ms` is under a second when it is below `1000ms`, which nobody notices on a screen; productline says nothing for those.
The correction "Say it on the screen" writes one line in the model, `@front.old(5m)`, with the cache's own time.
A cache is whatever archline draws as one, so `@arch.cache` in the model and a load line's `cache` count as well as a `cache` line.

## What a trial found

Tried in a scratch copy of the engine with `tool-library.dsl`; nothing in the repository is changed.

- `@front.old(5m)`, `@front.old(1h)` and `@front.old` give the three sentences.
- `@front.old(5 min)`, `("5m")`, `(0m)`, `(500ms)` and `()` each give one finding and draw nothing.
- On a command, the kernel says that it goes on a read model.
- The five checks find the same with the fact as without it.
- The sentence is in the wireframe, and in the full design in both the normal and the empty state of the list.
  On a phone it stood right under the filter's box and read like its help text, hence the space in FR-005.
- Today's frontline reports the fact as an error, "@front.old is not an annotation of front", and `check` then ends with 1.
  So productline must not offer the correction before it has the frontline that knows the fact.

## What changes

- `products/frontline/src/`: one entry in `annotations.js`, which also makes the editor offer it, a parser in `front.js`, `old` on the read model's part, and one line each in the two drawings; with tests.
- The app's own wireframe draws the same sentence, in `Screen.tsx`.
- The table of front annotations in frontline's README.
- A new minor version of `frontline-axi`, since it adds a fact.

productline's warning and its correction are a pull request of their own, after this one and after spec 091's panel.

## Out of scope

- A real time on the screen, such as "Updated 3 minutes ago", or a button to refresh: the model states neither.
- Different words for one screen, or words in another language.
- `cdn`: it keeps copies too, and the same fact would answer it, but the mock warns only about a cache.
- The mock docs' second check, a command that can time out.

## Questions

1. **A time that frontline puts in words, and not a free text?** Recommended: yes, because only a time can be compared with the cache.
2. **The name `@front.old`?** Recommended: yes. It is short and says what a person would say; `@front.delay` and `@front.stale` were the others, and "stale" already means something else in frontline's checks.
3. **Does productline also warn when the screen's time is shorter than the cache's?** Recommended: yes; it is the reason for a time, and a wrong promise is worse than none.
4. **Silent while the read model is on no stated screen?** Recommended: yes. The mock says both, but the second complaint cannot be answered before the first.
