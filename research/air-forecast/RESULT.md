# Does the air forecast get better when it's moved toward what is measured now?

Yes, for the first day. December 24, 2026. `get.py` loads AirNow's official hourly indexes and Open-Meteo's forecast at the
same stations, `judge.py` and `fade.py` choose and compare, `fresh.py` is the check on periods nobody had looked at.

**The rule:** each hour of the model is moved by 0.8 of the difference between station and model, less with every hour and
nothing after 24. The station is never the one that is judged, but the nearest other within 25 miles, two hours old, as on
the page. Judged is the index of the worst pollutant, every third hour as a start.

Six periods of eight days (Midwest: seven), about 50 to 220 stations each. The weight was chosen on the even days, the
numbers are from the odd ones. That the fade ends after 24 hours was decided after seeing those, hence the check below.

| Off by, on average (index points): model → moved | 0 to 6 h | 6 to 12 h | 12 to 24 h | 24 to 48 h |
|---|---|---|---|---|
| Northeast smoke, June 2023 | 36.7 → 22.3 | 34.2 → 30.1 | 31.9 → 30.9 | 36.7 → 36.7 |
| Midwest smoke, June 2023 | 41.9 → 21.9 | 37.3 → 29.6 | 33.9 → 32.0 | 44.0 → 44.0 |
| Western fires, July 2024 | 19.0 → 15.9 | 19.2 → 18.5 | 19.6 → 18.9 | 19.2 → 19.2 |
| Los Angeles fires, January 2025 | 26.3 → 19.6 | 28.8 → 24.3 | 31.4 → 29.5 | 27.7 → 27.7 |
| April 2026 | 16.6 → 12.4 | 16.8 → 14.7 | 17.0 → 15.6 | 18.3 → 18.3 |
| December 2026 | 17.4 → 11.6 | 17.4 → 14.5 | 17.2 → 16.1 | 16.2 → 16.2 |
| **Check:** Plains and lakes smoke, June 2025 | 25.7 → 15.6 | 25.7 → 20.9 | 25.4 → 23.7 | 23.9 → 23.9 |
| **Check:** October 2025 | 14.4 → 11.4 | 14.4 → 13.0 | 14.5 → 13.5 | 14.4 → 14.4 |

- In the check it was closer on 14 of 14 days, and in 61 and 70 of 100 single forecasts: not in every one.
- Hours over 100 that were called 100 or less, first six hours: 88 → 37 in 100 in the June 2025 smoke, 39 → 20 and 42 → 15 in
  the two of 2023, 91 → 56 in the western fires, 56 → 54 in Los Angeles, where the fires were local.
- Good air (50 or less) called over 100: mostly rarer. From 6 to 12 hours in the Northeast smoke 0.9 → 1.7 in 100, in April
  0.5 → 1.0.
- A slower fade was as close at first and gave more false alarms on the second day of smoke (4.1 → 6.9, 15 → 19 in 100).
- Past hours of Open-Meteo's archive are the newest runs', so the model looks better here than a forecast made a day ahead.
- Not looked at: places without a station within 25 miles (nothing is moved there), Canada and Mexico.
