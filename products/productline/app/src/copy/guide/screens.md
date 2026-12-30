# The screens in short

The screens are drawn from the model: every `@trigger(type=ui, name="BookPage")` puts its command or read model on that screen.
These notes stand where the other notes stand, and say what people read there.

```eventline
system Library { external: desk (lends the books) }
actor Member { auth: session }
boundary Book(bookId)

desk -> lendBook(bookId: id, memberId: id) in Book(bookId)
  @trigger(type=endpoint, name="DeskApi")
  --[default]--> [book-borrowed { bookId, memberId }]

readmodel Loans(memberId: id) = [book-borrowed*(memberId), book-returned*(memberId)] => { bookId: id }
  @query(returns=list) @trigger(type=ui, name="LoansPage", part="Loans")
  @front.empty("You have no books at home.") @front.session(memberId)

Member -> returnBook(bookId: id, memberId: id) in Book(bookId)
  @trigger(type=ui, name="LoansPage", part="Return button")
  @front.message(NOT_BORROWED="This book is back already.") @front.session(memberId)
  on [book-borrowed(bookId), book-returned*(bookId)]
  from [Loans(memberId)]
  --[the book is back already]--> reject NOT_BORROWED
  --[default]--> [book-returned { bookId, memberId }]

flow GiveBack "A member brings a book back" { Loans, returnBook }
```

`returnBook` is a button on each row of `Loans`: both are on one screen, and the row gives the `bookId`.
Without such a list a person has to type an id.

- `@front.message(CODE="...")`: what people read when the command refuses with this code; every `reject` on a screen needs one.
- `@front.empty("...")`: what a list says when it has no rows; every list on a screen needs one.
- `@front.session(memberId)`: the signed-in person gives this, so nobody types it.
- `@front.opens("BookPage")`: each row opens that screen.
- `@front.cards`: a list of cards and not a table.
- `@front.aside`: the part stands in a side column.
- `@front.old(5m)`: the data can be this old, and the screen says so.

A read model that no screen should show gets `@projection`.
