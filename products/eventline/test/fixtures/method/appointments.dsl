actor role1
actor role2

role1 -> addAppointment()
  --[default]--> [appointment-added]

role2 -> addAppointment()
  --[default]--> [appointment-added]

readmodel Calendar() = [appointment-added*] => {}

readmodel AppointmentsWithoutForecast() = [appointment-added*, weather-predicted*] => {}

from [AppointmentsWithoutForecast] -> weatherProcessor -> addWeatherForecast()

weatherProcessor -> addWeatherForecast()
  --[default]--> [weather-predicted]

event weather-forecast-changed

readmodel ChangedPredictions() = [weather-forecast-changed*] => {}

from [ChangedPredictions] -> translator -> translateChangedWeather()

translator -> translateChangedWeather()
  --[default]--> [weather-prediction-updated]
