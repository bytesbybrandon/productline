system PayrollSystem {
  external: paychex (payroll-system)
}

actor admin

service Paychex { team: payments }

boundary Payee(payeeId)

context PayeeManagement {
  admin -> addPayee(payeeId, type) in Payee(payeeId)
    @trigger(type=ui, name="Add Payee Page", part="Add button", route="PUT /payees/{payeeId}")
    on [payee-added*(payeeId)]
    -[default]-> [payee-added { payeeId, type }]

  readmodel Payees(payeeId) = [
    payee-added*(payeeId),
    payroll-configured*(payeeId)]
    => { payeeId, payrollDetails? } @query(returns=page) @projection
}

context PayrollConfiguration {
  publishes: payroll-configured

  admin -> configurePayrollForPayee(payeeId, payrollDetails) in Payee(payeeId)
    @trigger(type=ui, name="Payee Configuration Page", part="Configure button", route="PUT /payees/{payeeId}/config")
    from [PayeeManagement.Payees(payeeId) @eventual as payee]
    -[default]-> [payroll-configured { payeeId, payrollDetails }]
}

context Payments {
  publishes: payment-queued, payment-disbursed

  boundary Payment(txId)
  boundary PaymentHistory(payeeId)

  policy BiweeklyPaymentSchedule = every 14 days
    from [PayeeManagement.Payees @strong as payees]
    -[default]-> [payment-queued { payeeId, txId, amount, bin }]

  readmodel Payments(payeeId) = [
    payment-queued*(payeeId),
    payment-disbursed*(payeeId)]
    => { payeeId, txId } @query(returns=page) @projection

  policy PayPeriodPayments = from [Payees @strong, Payments @strong]
    -> Paychex -> payPayee(payeeId, txId)

  Paychex -> payPayee(payeeId, txId) in Payment(txId)
    on [
      payment-queued*(payeeId),
      payroll-configured*(payeeId),
      payment-disbursed*(payeeId, txId)]
    from [PayeeManagement.Payees(payeeId) @strong]
    -[default]-> [payment-disbursed { txId }]
}

flow PayPayees "Allow the payment system to pay employees via Paychex so they can view their payments and payment history" {
  addPayee,
  PayeeManagement.Payees,
  configurePayrollForPayee,
  PayPeriodPayments,
  payPayee
}
