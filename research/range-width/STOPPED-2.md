# The second part: stopped before the test, at the check of the days

December 28, 2026. The forecasts from May 6 to November 30, 2026 (run of 00 UTC) are downloaded, no request failed. **`width.py second` hasn't been run: nothing is known of how many days lie inside any range, nor of a score.**

- **Denver** had 432 rows twice in the archive, exact copies (days May 12 to July 2). The second copies were dropped before anything else; every airport now has 1,952 rows. Nothing else was changed.
- Cases: the high of day 8 exists for 153 days, of days 9 and 10 for 200 and 199; lows for 201, 200, 199.
- **The check (step 0) said "wrong":** what came, moved by -1, 0, 1 day: highs of day 9 4.90, 4.91, 5.18 °F off, lows of day 8 3.93, 3.94, 4.37.

**It's the check that can't tell, most likely not the days.** The same check on the same months of the years whose days are known to be right:

| | highs, day 9 (-1, 0, 1) | highs, day 7 | lows, day 8 | lows, day 7 |
|---|---|---|---|---|
| 2021 | 4.81, 4.87, 5.45 | 4.24, **4.04**, 5.07 | 3.65, 3.65, 4.29 | 3.46, **3.31**, 4.19 |
| 2022 | 4.83, 4.83, 5.41 | 4.45, **4.04**, 5.09 | 3.72, **3.65**, 4.36 | 3.61, **3.36**, 4.33 |
| 2023 | 4.71, 4.76, 5.22 | 4.21, **3.89**, 4.76 | 3.56, **3.36**, 3.92 | 3.46, **3.12**, 3.83 |
| 2024 | 4.42, 4.47, 4.96 | 4.09, **3.64**, 4.63 | 3.59, **3.41**, 4.04 | 3.48, **3.14**, 3.96 |
| 2025 | 4.56, 4.59, 5.02 | 4.14, **3.73**, 4.62 | 3.49, **3.41**, 3.96 | 3.40, **3.16**, 3.90 |
| 2026 | 4.90, 4.91, 5.18 | 4.31, **4.22**, 4.88 | 3.93, 3.94, 4.37 | 3.76, **3.67**, 4.23 |

On day 9 it says "wrong" in no year's favour: in none of the five is the right day the best one. On day 7 the right day is the best one in every year, 2026 too, but in 2026 by less (0.09 against 0.15 to 0.45).
So it isn't proven yet that the days are right in the new version. A forecast for tomorrow would tell: there a shift of a day shows at once.

**Proposed, not done:** the bulletins of days 1 and 2 (highs and lows alone) for 8 airports, May 6 to November 30, for this check only: the right day has to be the best one at each of them. If it is, `width.py second` runs once,
unchanged. If not, the mistake is found first.
