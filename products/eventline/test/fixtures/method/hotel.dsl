actor manager
actor guest

guest -> register()
  --[default]--> [registered]

manager -> addRoom()
  --[default]--> [room-added]

readmodel RoomAvailability() = [room-added*] => {}

guest -> bookRoom()
  from [RoomAvailability]
  --[default]--> [room-booked]

readmodel CleaningSchedule() = [room-booked*] => {}

manager -> readyRoom()
  from [CleaningSchedule]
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
