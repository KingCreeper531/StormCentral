# How long after the heaviest rain does a river crest? The result

Counted once on 2026-12-28, 14:19 UTC, after `LAST-RULES.md` was pushed. Whole outputs: `closed-files.txt`, `closed-levels.txt`, `closed-lags.txt`, `closed.txt`.

**Asked:** does a gauge's own number of hours, from the middle of the heaviest three hours of rain on its land to the river's crest, still hold for floods it hadn't had yet? Numbers from 2018 to 2021, judged on 2022 to 2024. "Right" means within 2 hours, or within a third of the number where that's more.

**Judged on:** 1,114 floods at 337 gauges, on 159 five-day blocks. All 642 gauges had levels and none was left out. 13 further floods had under 10 mm of rain and can't be judged.

| Question | Came out | Range (98.3%) | Limits for "yes" | Answer |
|---|---|---|---|---|
| 1. Own number right | 70 in 100 | 65 to 74 | two thirds, lower end 60 | **yes** |
| 2. Own number against the one for the river's size (38 in 100) | 31 points more | 25 to 38 | 5 points, range above 0 | **yes** |
| 3. Own number right at the 182 gauges picked beforehand (28% of all) | 86 in 100 | 80 to 90 | 75, lower end 70, and 75 in seven further tests | **yes** |

Question 3 rests on 388 floods at 104 of the 182 picked gauges. The lowest of its seven further tests is 81 (numbers above 3.5 h, every gauge weighing the same). With the 2 picked floods under 10 mm counted as wrong it's 85.

**Chance:** the window ends at the crest, so some "right" comes by itself: 34 in 100 for question 1, 38 for question 3. At picked gauges the own number is 47 points above that (42 to 52).

**Without a record at the gauge** there's no good number: the size's is right 38 in 100 times, a rule from area, slope, length, shape, built-up land and dams 45.

## By size of the land above the gauge
| km² | Floods | Own number right | Size's | Chance |
|---|---|---|---|---|
| up to 50* | 94 | 78 | 71 | 40 |
| 50 to 100 | 179 | 64 | 46 | 38 |
| 100 to 250 | 187 | 71 | 26 | 33 |
| 250 to 500 | 257 | 75 | 28 | 35 |
| 500 to 1,000 | 204 | 70 | 38 | 29 |
| 1,000 to 2,000 | 193 | 63 | 42 | 32 |

\* Rivers up to 50 km²: the fastest floods may be missing, thrown out as slips of the gauge (1 here, 10 in 2018 to 2021).

These rows, the regions and the seasons in `closed.txt` had no limits set beforehand. They're only to look at.

## Flood stage comes long before the crest
The middle flood was at flood stage 6.5 hours after the middle of the heaviest rain; up to 50 km²* 2 hours. **One flood in 20 was at flood stage before the middle of the heaviest three hours of rain, and one in 11 no later than an hour after it, so with the heaviest rain still falling.** This holds in every size: at 1,000 to 2,000 km² it's 6 and 8 in 100.

## What it can't show
- **Whether a crest will come at all.** Only high waters that came were looked at.
- **How much time anybody has.** The hours run to the highest level, and the water can be over the bank long before that.
- **How it does while it rains.** The heaviest three hours were found afterwards. During the rain nobody knows yet whether the heaviest is over.
- Even at the picked gauges about one flood in seven came outside the band, and the band is wide: a number of 12 hours counts as right from 8 to 16.
- Gauges with no flood in 2022 to 2024 say nothing, and that's nearly half.
- Rivers above 2,000 km², gauges without a flood stage, and gauges where more than 3 in 10 high waters came without rain (snow, dams) aren't in it.
- That a river has its own number is not new: forecasters have long worked with one. Counted here is how often it holds in later years.
- The hours go together with the rain. Nothing here shows what makes one flood slower than the next.

## Is it too good? Checked
All three came out higher than in the rehearsal (63, +28, 76). The rehearsal had one year less to build on, and other picks. Judged by a gauge's other high waters, the floods of 2018 to 2021 were right 65 in 100 times, and 88 at the picked gauges. So 70 and 86 fit. Numbers dealt out at random within a size came out 7 points worse than the size's number, as they should. This check used the open years only, and it was made after the count.

## On the way
- The rain check stopped at its first run, before any level was opened (`closed-files-first.txt`): the 2024 files note the missing value in another field. `LAST-RULES.md` says what was changed.
- The archive with the levels timed out many times. The files were loaded again by themselves until all 642 were there; nothing was counted before.
- Refused from here, and not worked around: waterservices, nwis.waterservices, api.water, api.waterdata, streamstats and pubs (all .usgs.gov), thredds.daac.ornl.gov, www.osti.gov, hess.copernicus.org.

**Nothing in the app follows from this** (`LAST-RULES.md`).
