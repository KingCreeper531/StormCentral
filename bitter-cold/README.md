# Today's high and low on bitterly cold days

`days.csv` has every case with a measured high of 20 °F or less: one row for each airport, day and time of issue (11, 17 and 23 UTC: about 6 AM, noon and 6 PM Central). High and low as measured (the airports' daily climate reports, through the Iowa Environmental Mesonet), from the best match (HRRR, then GFS), from the National Blend, and from the mix with the weights of `src/lib/us-mix.ts` as of December 24, 2026, all in °F. The forecasts are worked out again from NOAA's archived runs that were out at that time.

`set`:
- `this_winter`: every such day from November 15, 2026 on; up to December 23 that is 27 airport days on 12 days.
- `earlier_choose` and `earlier_judge`: 36 days of the two winters before, those with 12 airports or more that no other test had used. The cold spells take turns: 21 days to choose on, 15 to judge.

**Question:** should less be taken off today's low in bitter cold? **Answer so far: no.** Average miss of the low in °F, with the 90% range over days:

| measured high of 20 °F or less | 21 days to choose on (1,704 cases) | 15 days to judge (1,218 cases) |
|---|---|---|
| best match | 2.89 | 2.93 |
| mix, as it is | 2.43 (0.05 too warm) | 2.56 (0.6 too cold) |
| mix, less taken off from 20 °F down to nothing at -10 °F | 2.58, worse by 0.14 (-0.04 to 0.33) | 2.44, better by 0.12 (-0.06 to 0.27) |
| mix, nothing taken off | 2.72 | 2.58 |

On the days to choose on, none of the twelve ways to fade it out was better than none. The mix was nearer than the best match on both: by 0.46 (0.26 to 0.69) and 0.37 (0.16 to 0.61). `results.txt` has everything, also for forecast lows under 10 °F.

**All cold days together, by winter** (also those of the earlier tests; `by-winter.txt`), measured high of 20 °F or less, average miss of the low in °F and in brackets how much too warm (+) or too cold (-):

| | cases, days | mix, as it is | mix, faded from 20 to -10 °F | best match alone |
|---|---|---|---|---|
| 2024/25 | 2,004, 26 | 2.62 (+0.29) | 2.81 (+1.78) | 3.11 (+1.54) |
| 2025/26 | 1,632, 25 | 2.48 (-0.70) | 2.31 (+0.71) | 2.87 (+0.27) |
| 2026/27, up to December 23 | 81, 12 | 3.93 (+2.04) | 4.25 (+2.98) | 4.24 (+3.05) |
| all | 3,717, 63 | 2.59 (-0.11) | 2.62 (+1.33) | 3.03 (+1.02) |

The mix as it is beats the best match alone in every winter, and at 6 AM, noon and 6 PM. The fade helps in one winter and hurts in the two others.

**Not in here:** tomorrow's high and low, and days when fewer than 12 airports were that cold in the earlier winters.

**To add days:** the scripts in `code/` are as they were run, beside a `data/` folder and the shared ones in `../thermometer`. Fetch the reports again (`getobs.py`, `truth.py`), then run `cfetch.py` and `coldrec.py`: `cdays.py` finds the days by itself.
