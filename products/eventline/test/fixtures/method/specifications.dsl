actor guest
actor manager

guest -> register()
  --[default]--> [registered]

manager -> addRoom()
  --[default]--> [room-added]

guest -> bookRoom()
  --[default]--> [room-booked]
  scenario "state change" {
    given [registered, room-added]
    when bookRoom()
    then [room-booked]
  }

guest -> pay()
  --[default]--> [paid]

readmodel SalesReport() = [paid*] => {}
  scenario "state view" {
    given [paid, paid]
    then [SalesReport]
  }

event gps-updated

gps-updated -> locator -> translateToLocation()

locator -> translateToLocation()
  --[default]--> [entered-hotel, exited-hotel]
  scenario "external state input" {
    given [gps-updated, gps-updated, gps-updated, gps-updated]
    when translateToLocation()
    then [entered-hotel, exited-hotel]
  }

readmodel StayNotificationsToSend() = [entered-hotel*, exited-hotel*, notification-sent*] => {}

from [StayNotificationsToSend] -> notifier -> sendNotification()

notifier -> sendNotification()
  --[delivered]--> [notification-sent]
  --[default]--> [notification-failed]
  scenario "external state output" {
    given [StayNotificationsToSend]
    when sendNotification()
    then [notification-sent]
  }
  scenario "external state output, failed" {
    given [StayNotificationsToSend]
    when sendNotification()
    then [notification-failed]
  }
