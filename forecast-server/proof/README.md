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

**An old run** loses its lead over the mix; how soon, and what the server does about it, is in the second proof below.

**Not tested:** ice, snow of six inches or more, visibility, the weather codes, and the values taken or worked out from elsewhere. The Blend changed version in May 2025, May 2026 and November 2026; the corrections are fitted across all of them.

**Scripts** (`scripts/`) are kept as they were run, for the method rather than for use: `obs.py`, `daily.py`, `ndfd.py`, `jobs.py` and `pts` fetch; `prep.py` puts everything on the same hours; `fit.py`, `choose.py`, `var.py` and `coef2.py` fit and choose; `score.py` prints the results. `sparser.py` compares two ways of updating.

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

## The second proof: what came out

Opened once, on 24 December 2026, after the rules above (`second-proof.txt` has every row).

| | wins | ties | losses in rows that count |
|---|---|---|---|
| `A`, the freshest in use | 16 | 22 | 0 |
| `D`, the oldest in use now | 12 | 26 | 0 |
| `C`, the oldest with whole runs only every six hours | 9 | 24 | 5 |

So by the rules it may be the first choice, with whole runs every three hours and updates every hour. With whole runs every six hours it may not. (The server can be told to make only one update between two whole runs; what that costs is below.)

Average miss of `D`, ours / the app's mix / the Weather Service: tomorrow's high 2.02 / 2.06 / 2.21 °F, tomorrow's low 2.45 / 2.43 / 2.68, high in 6 or 7 days 4.36 / 4.43 / 4.41, temperature 6 to 24 hours ahead 2.37 / 2.43 / 2.50, tomorrow's strongest gust 4.1 / 5.3 / 8.0 mph. Highs where 92 °F or more is forecast are 0.16 to 0.20 °F nearer than the mix's. The one loss is in the row that doesn't count: the day's wind against hourly reports. Most rows are ties: it is as good as the mix, and better in gusts, in heat and in the mountains.

**In the mountains** (`mountains-*.txt`): 350 SNOTEL and RAWS stations away from airports, from NOAA's GHCN-Daily, days 1 to 3. The usual 0.65 °C for each 100 m makes lows worse, because at night the cold lies in the valleys, so lows aren't moved at all, highs by three quarters of it into a valley and a quarter up a ridge. That was chosen on the 41 choice days. On the 31 proof days ours is nearer than the mix by 0.09 to 0.16 °F in highs and 0.29 to 0.38 in lows; where the grid is 200 m or more off, by 0.7 to 1.0 and 1.5 to 2.0. The mix is worked out here with the station's own height and the full 0.65 °C, as Open-Meteo does it.

**Lows of 0 °F and less, highs of 95 °F and more**: picked by what came, the mix looks nearer. Its highs are about 0.5 °F too warm and its lows 0.3 too cold everywhere, which helps on such days and costs on all others. Picked by what was forecast, ours is as near in cold and nearer in heat. Bends in the corrections for either (`bend.py`, fit days only) didn't help, so there are none.

**As a stand-in** (`against-the-weather-service-by-age.txt`, choice days): without a loss against the Weather Service at 2.5, 8.5 and 14.5 hours of age, with several at 26.5. It stands in up to 14 hours.

## One update instead of two

Every update costs half a gigabyte, so on the 41 choice days, with the server's own code, `D` was made again with an update 3.5 hours old instead of 2.5 (`sparser.py`). That is a little worse than the oldest there is with one update between two whole runs, the one after two hours. The average miss gets larger by this much (90 % range):

| | |
|---|---|
| Today's high, °F | 0.009 (0.002 to 0.015) |
| Tomorrow's high, °F | 0.006 (0.003 to 0.010) |
| Tomorrow's low, °F | 0.004 (0.001 to 0.008) |
| Strongest gust, today and tomorrow, mph | 0.002, 0.000 (−0.04 to 0.04) |
| Temperature 0 to 6, 6 to 24, 24 to 48 hours ahead, °F | 0.025, 0.006, 0.001 |
| Wind 0 to 6, 6 to 24, 24 to 48 hours ahead, mph | 0.016, 0.005, 0.000 |

No row's win, tie or loss against the app's mix changes on those days. The second proof wasn't run again with it: its days are used up. Not loaded any more, because no page shows it or nothing is changed by it: CAPE, the 12-hour chance of rain, and direction, visibility and the wind at 80 m after two days.

## Before it becomes everybody's first choice: the condition

Written on 29 December 2026, before the server that will carry it gave its first number. It doesn't move from here on.

The proofs above were against a mix whose best match was made from the HRRR and the GFS. Asked on 29 December 2026, Open-Meteo's best match in the US was still made that way, though its documentation names the RRFS in place of the HRRR (this said until then that it had changed on 3 November). Whichever it is on a day, ours has to beat, or be level with, the mix people get on that day, and on the machine that will really give it.

1. **28 days in a row on that server**, against the app's mix as it is shown on the same days, at the same airports, judged as in the second proof (`scripts/verdict.py`: a loss is a whole 90 % range on the wrong side and at least 0.05 °F, 0.1 mph, 0.1 °F for hot and cold days, or 0.002 of the Brier score). One loss in a row that counts, and it stays a choice in the list.
2. **Fresh:** in 95 of 100 hours of those days the run in use is at most 5.5 hours old, the oldest the proof tested. The server notes it every hour (`log/hours.jsonl`).
3. **When the server is off, silent, slow, cut off halfway or has an old file:** the app's mix, said once, no later than it comes today. The limits stay: 7 hours old as the first choice, 14 as a stand-in.
4. **The same words from the same numbers** as with the mix: snow, wet snow, valleys, warnings, and no promise of a dry day.
5. **Outside the 48 states nothing changes.**

Until then it can stand in the list as a choice of its own. When all five hold it becomes the first choice for whoever never picked a source; a source somebody picked stays.
