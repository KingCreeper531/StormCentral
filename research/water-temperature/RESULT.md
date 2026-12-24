# How close is Angler's water temperature?

Gauge readings from the 15th of each month of 2026 at 175 places in the 48 states, 1,620 cases (National Weather Service gauge
reports by way of the Iowa Environmental Mesonet; the air from the nearest airport's daily high and low). 61 of 623 gauges were left
out for their own year alone (`bad.py`): stuck, jumping, frozen in summer. December 24, 2026.

| Off by, °F | on average | half the time within | one time in ten by more than |
|---|---|---|---|
| Angler's estimate: 5 °C + 0.75 × the last day's air | 5.7 | 4.8 | 11.1 |
| The same with the last 8 days | 5.4 | 4.5 | 10.2 |
| The air of the last 15 days itself | 4.7 | 3.6 | 10.0 |
| Nearest other gauge, up to 65 km away | 3.7 | 2.0 | 9.1 |

- Another gauge was closer at every distance: to 10 km 2.8 against 5.3, 10 to 25 km 4.4 against 6.3, 25 to 40 km 4.3 against 5.6,
  40 to 65 km 3.3 against 5.5.
- The bite index got the points the measured water would have given in 66 of 100 cases by the estimate, in 81 by the other gauge.
- So a gauge nearby is used before the estimate, and the estimate says how rough it is. The 15 days would help by a degree; not done.
- Not separated: rivers, lakes, reservoirs and salt water. The app estimates from hourly air, here it was the day's high and low.
- Not measured: waves (the buoys and the wave model couldn't be reached), tides (the app has none).
