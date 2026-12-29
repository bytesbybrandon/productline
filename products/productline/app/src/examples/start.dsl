actor Customer { auth: session }

Customer -> placeOrder(orderId: id)
  --[default]--> [order-placed { orderId }]
