# Correcting the temperature now with nearby airports

A study, not in the app: on a phone it takes two more requests in a row at every refresh. It fits where the forecast is already held for every place and all airport reports are at hand.

**Method.** For each airport with a report less than an hour old: how far the mixed forecast (National Blend and HRRR, as `src/lib/us-mix.ts` mixes the hours) is off there. A place gets the weighted average of those errors:

- weight `exp(-(d / 90 km)^2 - (dz / 300 m)^2)`, `d` the distance and `dz` the difference in height;
- divided by the sum of the weights + 0.6, so few or far airports correct less;
- the forecast at each airport is first moved to its height with 0.65 °C per 100 m;
- an airport is left out when it is off by more than 25 °F, or by more than 9 °F from the median of its neighbours within 150 km and 400 m of height (three or more): 0.26% of the reports;
- share of the correction 0, 1, 2, 3, 4 and 6 hours ahead: 1.1, 1.1, 0.9, 0.7, 0.6, 0.5.

**Data.** 2,481 US airports, about 2,300 with a report in the last hour, the nearest neighbour 30 km away at the median. Limits and shares were chosen on 41 older days and checked on 31 newer ones; the days are in `dense_days.py` and `dates.py`. Every airport is predicted from the others only. Reports are Iowa Environmental Mesonet's; the scripts fetch them and the forecasts again (HRRR and National Blend, AWS Open Data).

**Gain** in the average miss, °F, with the 90% range over days:

| | older days | newer days |
|---|---|---|
| now, all airports near | 0.24 (0.22 to 0.26) | 0.31 (0.28 to 0.35) |
| 1 hour ahead | 0.21 | 0.30 |
| 2 hours | 0.14 | 0.25 |
| 3 hours | 0.09 | 0.19 |
| 4 hours | 0.06 | 0.15 |
| 6 hours | 0.04 | 0.11 |
| now, the best 6 airports | 0.24 | 0.30 |
| now, the best 4 | 0.22 | 0.29 |
| now, the best 3 | 0.21 | 0.27 |
| now, the best 2 | 0.18 | 0.24 |
| now, reports only, no forecast at the airports | 0.14 | 0.18 |

Six airports are enough; ten add nothing. Beyond 60 km from the nearest airport the gain is 0.14 and 0.18. At an airport with its own report the miss falls from 1.67 to 1.08 and from 1.86 to 1.08.

**Not tested:** wind, humidity and the day's high and low; how it does by season or in mountains; reports that come later than their time says.

**Files.** `results.txt` and `results-few-stations.txt` are what `thermo.py` and `thermo2.py` print. The scripts are as they were run, with `code/` and `data/` folders beside them; `densefc.py` and `denseobs.py` fetch, `grids.py`, `getobs.py` and `dates.py` are shared. The list of airports (`data/dense/st.json`) is here as `airports.json`.
