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

## The second proof: rules, written before it's opened

The first proof had no rule for what counts as better, and only tested runs 2.5 hours old. The second asks what decides whether ours can be everybody's first choice: is it at least as near as the app's mix at the ages it has in use?

**Days.** 31 issue times from December 2025 to December 2026, drawn with a fixed seed (`newdays.py`), each at least two days from any used before. A forecast a week ahead can still end on a day used before.

**What is tested**, with the server's own code. Also changed before opening: how temperatures are moved to a place's height, chosen at mountain stations (below). Nothing is changed after this was written:

- `A`: a whole run 2.5 hours old, the freshest in use;
- `C`: a whole run 8.5 hours old with the first 36 hours of one 2.5 hours old laid over it (its HRRR for 18 hours), the oldest in use;
- `D`: added before opening, after `C` had lost to the mix from the second day on, on the choice days: the server now loads a whole run every three hours. A whole run 5.5 hours old (an hour older than the oldest in use), the update of `C` over it, and the HRRR's second day from a run 8.5 hours old;
- `B`: the same old run without the update, to see what updates are worth. It doesn't count.

**Verdict for each row** (`verdict.py`), against `src/lib/us-mix.ts` on the same days, 90 % ranges by day:

- **win**: the whole range is above zero, and the gain is at least 0.05 °F, 0.1 mph (0.1 °F for hot and cold days) or 0.002 of the Brier score;
- **loss**: the same the other way round;
- **tie**: everything else.

Hot and cold days are picked by what was forecast (the mean of both), not by what came: picked by what came, the forecast that is always a little too warm looks best in heat.

**First choice** only if there is no loss, for `A` or `D`, in these rows: highs and lows up to day 7, temperature and wind by the hour, gusts, chance of rain, hot and cold days. The day's strongest wind is shown both ways and doesn't count, as each forecast is fitted to another meaning of it. **Stand-in** only at ages where highs, lows and gusts have no loss against the Weather Service, on the choice days.
