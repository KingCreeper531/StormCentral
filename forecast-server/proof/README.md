# How good our own forecast is

**Days.** Fitted on 82 issue times from December 2024 to December 2026, chosen on 41 others (`choice-days.txt`), and proved once on 31 more that nothing here was fitted to or chosen on (`proof-days.txt`). All at 02:30 or 14:30 UTC, at 177 airports, with the runs that were out by then: the Blend and the HRRR of 00 or 12 UTC, the GFS of 18 or 06 UTC. What is scored is the server's own code (`place.ts`, `correct.ts`), fed with those runs.

**Against what.** Open-Meteo's best match, rebuilt from the HRRR and the GFS (within 0.15 °C of an archived one in the first two days, 0.4 to 0.7 °C after); the app's mix of that with the Blend (`src/lib/us-mix.ts`, its own code); the Blend as it comes; and the National Weather Service's forecast (NDFD). The truth is the airports' reports and official daily figures from the Iowa Environmental Mesonet. Ranges are 90 %, drawing whole days again, not airports.

**On the 31 proof days**, average miss:

| | ours | the app's mix | best match | Blend, raw | NWS |
|---|---|---|---|---|---|
| Tomorrow's high, °F | 2.15 | 2.18 | 2.76 | 2.67 | 2.38 |
| Tomorrow's low, °F | 2.54 | 2.53 | 3.33 | 2.87 | 2.86 |
| High in 6 or 7 days, °F | 4.49 | 4.55 | 5.75 | 5.09 | 4.54 |
| Temperature, 6 to 24 hours ahead, °F | 2.39 | 2.45 | 2.76 | 2.41 | 2.50 |
| Tomorrow's strongest gust, mph | 4.1 | 5.4 | 5.7 | 8.3 | 7.9 |
| Tomorrow's chance of rain, Brier score | 0.081 | 0.081 | 0.109 | | 0.098 |

- Clearly nearer than the best match on everything measured, and level with the mix for highs and lows: 0.13 °F nearer for today's high, 0.05 behind for the day after tomorrow's.
- The day's wind and gusts are fitted to the official daily maximum. Against the largest hourly report the mix is nearer in wind, 2.5 to 3.0 mph.
- Behind the mix in highs of 95 °F and more four to seven days ahead, in lows of 0 °F and less, and at the five airports 50 m or more off the grid's height. Behind the NWS in snow of an inch or more.
- Gusts of 58 mph and more are foreseen some 20 mph too low, by every source here.

**An old run.** From how the miss grows with the hours (`age.py`), the lead over the mix is gone when a run is some 6 to 7 hours old. Runs that old weren't tested themselves. The server stops at nine.

**Not tested:** places away from airports, ice, snow of six inches or more, visibility, the weather codes, and the values taken or worked out from elsewhere. The Blend changed version in May 2025, May 2026 and November 2026; the corrections are fitted across all of them.

**Scripts** (`scripts/`) are kept as they were run, for the method rather than for use: `obs.py`, `daily.py`, `ndfd.py`, `jobs.py` and `pts` fetch; `prep.py` puts everything on the same hours; `fit.py`, `choose.py`, `var.py` and `coef2.py` fit and choose; `score.py` prints the results.
