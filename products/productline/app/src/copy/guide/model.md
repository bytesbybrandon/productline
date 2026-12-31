# eventline in short

eventline is a text language that describes a system as commands, events and read models.
Statements may stand in any order, and `//` starts a comment.

## The statements

| Statement | Form |
| --- | --- |
| Actor: who starts commands | `actor Member { auth: session }` |
| Command: a decision | `Actor -> doIt(id: id, note?: text) in Boundary(id)`, then what it reads, then its branches |
| Read model: data folded from events | `readmodel Name(key: id) = [event-a*(key), event-b*(key)] => { field, other: number }` |
| Policy: work that starts by itself | `policy Name = from [ReadModel] -> worker -> command(id)` |
| Boundary: where decisions stay consistent | `boundary Order(orderId)` |
| Context, optional: a part with its own names | `context Sales { ... }`, with `description:` and `publishes:` lines |
| System: what is outside, all on one line | `system Shop { external: stripe (payments), post-office (email) }` |
| Flow: steps that make one idea | `flow Buy "Why" { firstCommand, ReadModelOrPolicy, nextCommand }` |

Commands are named `doIt`, read models, policies and contexts `LikeThis`, and events `thing-happened`, in the past tense.
`system` and `flow` stand outside every context, and a context holds no other context.
Types are free words, usually `text`, `number`, `id`, `datetime`, `yesno` or `list[text]`.

## A whole model

```eventline
system Library {
  external: post-office (email)
  event-naming: kebab
}

actor Member { auth: session }

context Lending {
  description: Who has which book
  publishes: book-borrowed

  boundary Book(bookId)

  Member -> borrowBook(bookId: id, memberId: id) in Book(bookId)
    @trigger(type=ui, name="BookPage", part="Borrow button")
    on [book-borrowed*(bookId), book-returned*(bookId)]
    --[the book is out]--> reject BOOK_IS_OUT
    --[default]--> [book-borrowed { bookId, memberId, borrowedAt: clock.wall() }]
    scenario "a book that is out cannot be borrowed" {
      given [book-borrowed { bookId: 1, memberId: 7 }]
      when borrowBook(bookId: 1, memberId: 8)
      then reject BOOK_IS_OUT
    }

  Member -> returnBook(bookId: id, memberId: id) in Book(bookId)
    @trigger(type=ui, name="LoansPage", part="Return button")
    on [book-borrowed(bookId), book-returned*(bookId)]
    --[the book is back already]--> reject NOT_BORROWED
    --[default]--> [book-returned { bookId, memberId }]

  readmodel Loans(memberId: id) = [book-borrowed*(memberId), book-returned*(memberId), reminder-sent*(memberId)] => { bookId, memberId, borrowedAt }
    @query(returns=list) @trigger(type=ui, name="LoansPage")

  policy RemindLate = every 1 days
    from [Loans]
    --[a loan is older than 30 days]--> reminder -> sendReminder(bookId, memberId)

  reminder -> sendReminder(bookId: id, memberId: id) in Book(bookId)
    on [reminder-sent*(bookId, window: 7d)]
    --[a reminder went out this week]--> reject REMINDED_ALREADY
    --[default]--> [reminder-sent { bookId, memberId }]
}

context Mail {
  description: Letters to members

  boundary Receipt(bookId, memberId)

  readmodel ReceiptsToSend(bookId: id) = [book-borrowed*(bookId), receipt-sent*(bookId)] => { bookId, memberId }

  policy SendReceipts = from [ReceiptsToSend] -> mailer -> sendReceipt(bookId, memberId)

  mailer -> sendReceipt(bookId: id, memberId: id) in Receipt(bookId, memberId) @planned
    @note("Goes out through the post office")
    on [receipt-sent*(bookId, memberId, window: 1d)]
    --[this receipt went out today]--> reject SENT_ALREADY
    --[default]--> [receipt-sent { bookId, memberId }]
}

flow BorrowABook "A member takes a book home and gets a receipt" {
  borrowBook,
  SendReceipts,
  sendReceipt
}
```

## How a command reads

1. `on [...]` lists the events that the decision looks at, and only events.
   `book-borrowed(bookId)` must have happened; `book-borrowed*(bookId)` means all of them, perhaps none.
   To refuse because something has not happened yet, read it with `*` and write a branch for it.
   `window: 7d` looks at the last seven days only.
2. `from [...]` lists read models, and only read models.
   A read model can lag, so take a decision that must be right from `on [...]`.
3. The branches follow, and the first one that fits runs.
   The guard is plain words, or an expression such as `count(book-borrowed) - count(book-returned) >= 8`, which counts only what `on` read.
   Write `--[default]-->` once, as the last branch.
4. A branch records events, `[thing-happened { field }]`, or refuses with `reject CODE`.
   A refusal records nothing, so it is not an event.

`in Book(bookId)` keeps decisions about one book consistent: a write fails when another one for that book came in after the decision read.
It names a declared boundary and gives one value for each of its keys.

## Work that starts by itself

A policy starts from a read model, `from [ReadModel]`, or at a time, such as `every 1 hours` or `cron "0 8 * * *"`.
The read model is a list of the work that waits, and the worker works through it.
A guard may stand before the worker, such as `--[older than 14 days]-->`, and needs no default.

A plain field of a read model is copied from an event; a total is computed, such as `loans: count(book-borrowed*(bookId))`.
Count events with `count(seats-sold*(showId))` and add up a field, named after a dot, with `sum(seats-sold*(showId).seats)`; list the event among those the read model or command reads.
A read model cannot leave events out by their values.
An event among its sources takes a row off the list: "finished but not paid" is `[repair-finished*(id), repair-paid*(id)]`.
A parameter with a question mark, `status?` or `amount?: range`, is a filter that whoever reads may leave out; the others are the key.

Write the command that the worker runs too, with the worker as its actor.
An outside system that calls yours is the actor of its command, by the same name as under `external:`.
Neither of them needs an `actor` line.

## Notes on a statement

In a command they stand after its first line, before `on` and the branches; only a `scenario` may follow the branches.
In a read model they stand after `{ fields }`, and in a policy right after what starts it.

- `@trigger(type=ui, name="BookPage", part="Borrow button")`: the screen where it happens; `type` is `ui`, `endpoint`, `cli` or `agent`.
- `@planned`: decided, but not built.
- `@note("...")`: anything that the language has no word for.
- `@hotspot("Does a late member pay?")`: a question that is still open.

A model can hold other `@name(...)` notes, `@arch.` or `@front.` notes, and `extension` blocks.
Keep them as they are.

## Common things the checks report

- A name in `in`, `from` or a flow that nothing declares.
- A read model in `on [...]`, or a read model that is made from another one.
- A command without a default branch, or with a branch after it.
- An event that is read, but that no command records.
- A field that nothing supplies: an event takes its fields from the parameters of its command, from what the command reads, or from an expression such as `at: clock.wall()`, and a read model from its events.
- An event that another context reads, and that is missing from the `publishes:` line of its own context.
- A policy that starts straight from an event, which is valid and gives a hint.
- A flow step that the step right before it does not lead to, by an event that it reads, whoever does it, or by a policy that runs it.
- A note after the branches, or a flow inside a context: the whole model is then not read.

The checks do not report all of these, so look for them yourself:

- A refusal such as "taken already" that is decided from a read model in `from`: read its events in `on [...]` instead.
- A command in `Boundary(key)` that does not receive that key, unless it creates it.
- An `@append(...)` without `on [...]`, or without every event that a rule decides from.
