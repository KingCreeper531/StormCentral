# How close is the app's air quality index to what the EPA measures?

Compared with the official hourly PM2.5 index of AirNow's stations (`HourlyAQObs` files, EPA's NowCast), December 24, 2026.
`get.py` loads both sides, `judge.py` compares them. Three times: the Canadian smoke over the Northeast (June 5 to 9, 2023,
150 stations, 17,123 station hours), the Los Angeles fires (January 7 to 11, 2025, 44 stations, 4,931) and an ordinary week
(December 18 to 22, 2026, 200 stations drawn at random, 23,255). For "nearest station" the station itself was left out.

| Off by, on average (index points) | June 2023 | Jan 2025 | Dec 2026 |
|---|---|---|---|
| App today: model, mean of 24 hours | 36.9 | 31.6 | 18.8 |
| The same model by the EPA's NowCast | 36.7 | 33.6 | 17.7 |
| Nearest other station, an hour old | 16.6 | 21.5 | 12.1 |

| When the air was unhealthy (151 or more) | June 2023 | Jan 2025 |
|---|---|---|
| App today said 100 or less | 14% | 45% |
| Nearest station, an hour old | 3% | 54% |

- The model is the weak part, not the formula: the EPA's NowCast doesn't help it.
- The nearest station is closer at every distance looked at, up to 80 km. In a city's fires no neighbor tells it all either:
  half of the few unhealthy hours in Los Angeles (94) were local.
- Not looked at: ozone, coarse dust, low-cost sensors, places far from any station.

AirNow's rules for its data: name the federal, state, local and tribal agencies and EPA AirNow, say that the values are
preliminary, don't alter them, and let AirNow and the agencies know about a product that shows them.
