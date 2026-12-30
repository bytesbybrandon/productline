// A small model that uses the newer syntax: contexts, reject, typed parameters,
// notes, planned work, and a scheduled automation that reads a read model.

system BillingPlatform {
  external: stripe (payments)
  event-naming: kebab
}

actor Customer { auth: session }
actor Admin { auth: oauth }

context Billing {
  description: Invoices, refunds and reminders
  role: core
  publishes: invoice-opened, invoice-refunded

  boundary Invoice(invoiceId)

  Customer -> openInvoice(accountId: id, amount: number) in Invoice(invoiceId)
    @trigger(type=ui, name="InvoicesPage", part="Open button", route="POST /invoices")
    @front.message(AMOUNT_INVALID="Enter an amount above zero") // frontline variant
    --[the amount is not positive]--> reject AMOUNT_INVALID
    --[default]--> [invoice-opened { invoiceId, accountId, amount }]

  stripe -> recordPayment(invoiceId: id) in Invoice(invoiceId)
    @trigger(type=endpoint, name="StripeWebhook") @dedupe(invoiceId)
    on [invoice-opened(invoiceId), invoice-paid*(invoiceId)]
    --[the invoice was paid before]--> reject ALREADY_PAID
    --[default]--> [invoice-paid { invoiceId, accountId }]

  Admin -> refundInvoice(invoiceId: id, amount: number) in Invoice(invoiceId) @slice("Refund an invoice") @planned
    on [invoice-paid(invoiceId), invoice-refunded*(invoiceId)]
    --[the invoice was refunded before]--> reject ALREADY_REFUNDED
    --[default]--> [invoice-refunded { invoiceId, amount }]

  readmodel InvoiceStatus(invoiceId: id) = [invoice-opened(invoiceId), invoice-paid*(invoiceId), invoice-refunded*(invoiceId)] => { state: text }

  // A paid invoice leaves this list, and with it a refunded one, because only a paid invoice can be refunded.
  readmodel OverdueInvoices(accountId: id) = [invoice-opened*(accountId), invoice-paid*(accountId), reminder-sent*(accountId)] => { invoiceId: id, daysLate: number, remindedAt: time }

  every 1 hours
    from [OverdueInvoices(accountId) @fresh<5m>]
    --[no reminder in the last 7 days]--> reminder-sender -> sendReminder(accountId)

  reminder-sender -> sendReminder(accountId: id) @append(reminder-sent)
    on [reminder-sent*(accountId, window: 7d)]
    --[a reminder went out in the last 7 days]--> reject REMINDED_THIS_WEEK
    --[default]--> [reminder-sent { accountId, remindedAt: clock.wall() }]
}

context Notifications {
  description: Messages to customers
  role: adapter
  infrastructure: Email provider

  invoice-opened { invoiceId, accountId }
    -> mailer -> sendInvoiceEmail(invoiceId)

  mailer -> sendInvoiceEmail(invoiceId: id) @append(invoice-email-sent)
    on [invoice-email-sent*(invoiceId)]
    --[the email for this invoice was sent before]--> reject ALREADY_SENT
    --[default]--> [invoice-email-sent { invoiceId }]
}
