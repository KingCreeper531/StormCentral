# Severe storms, days 2 to 7: the result of 2017 to 2019

Counted once, on December 29, 2026, with the version and the program frozen before (`results/final.txt`, as printed; `results/final-runs.txt`: what was left out).

**How it may be told:** Over all days and places our chances were closer to what happened than SPC's areas turned into chances. SPC draws less, and what it draws is hit more often.
Never "better than the Storm Prediction Center" by itself: SPC doesn't mean its outlooks as chances for days on which it draws nothing, and what its steps mean in chances was learned here, from 2015 and 2016.

| Day | Skill against the climate | More than SPC's areas, same steps (99 %) | "15 % or more": said, came true | Hit of 100 points in it: ours, SPC's | Of all points with a report, in it: ours, SPC's |
|---|---|---|---|---|---|
| 2 | 14.1 (12.6 to 15.7) | 3.7 (2.7 to 4.7) | 25.6, 26.1 | 26, 32 | 48, 24 |
| 3 | 12.2 (10.9 to 13.5) | 4.5 (3.5 to 5.7) | 24.4, 25.8 | 26, 30 | 42, 16 |
| 4 | 9.4 (8.0 to 10.8) | 4.2 (3.0 to 5.2) | 22.6, 23.4 | 23, 28 | 36, 10 |
| 5 | 7.0 (5.9 to 8.1) | 3.2 (2.1 to 4.4) | 21.6, 21.9 | 22, 26 | 27, 5 |
| 6 | 4.9 (4.1 to 5.8) | 1.4 (0.8 to 2.1) | 19.7, 21.3 | 21, 30 | 18, 3 |
| 7 | 3.1 (2.4 to 3.8) | 1.1 (0.6 to 1.6) | 19.4, 19.4 | 19, 39 | 11, 1 |

Days 3 to 5 together, the main question: 7.1 against SPC's 3.1, 4.0 more (95 %: 3.3 to 4.7), in each of the three years.

**Not good, and to be told with it:** in winter the gain on days 5 and 7 isn't clear, in fall the one on day 7. On day 2 it says too much when SPC draws nothing (change 17). High chances are said too high from day 4 on (change 16 keeps them from being shown).
**Not shown:** that it holds for the ensemble that runs today. This was the reforecast, with 5 members. Nothing may be offered before that is counted (`TODAY.md`).
*Counted since, see the end.*

## Does it hold for today's ensemble? 2021 to 2025, counted once on December 29, 2026 (`results/repair.txt`)

All 910 runs asked for were in NOAA's archive; in 96 of them a broken map was replaced (103 maps, as in change 14); truth from Storm Events. 0 to 3 of 102 inputs have shifted, depending on the day ahead: the 18 UTC temperature (warmer), and how far the members lie apart in moisture and low wind shear (more) (`results/shifted-today.txt`).
**It holds, nearly as it was.** Days 3 to 5 together, without any repair: +9.22 points of skill against the climate (8.26 to 10.15), between +8.6 and +10.2 in each of the five years; "15 % or more" was said as 23.3 and came true in 23.2 of 100.
By the rule repair C is taken (the shifted inputs mapped): +9.30, better by 0.08 (0.03 to 0.13). That is clear, but tiny. All days from 2 to 7 stay: +14.4, +11.1, +10.1, +6.7, +5.5, +3.1.
Not clear for themselves: day 7 in winter (-0.25 to 7.35) and in fall (-0.02 to 1.32).
These are years on which the repair was chosen, so they aren't the last word. That is March to August 2026, once, with `today_final.py` and the frozen `today-frozen.json`. Nothing is offered before.
*Counted since, see below.*

## The last test: March to August 2026, counted once on December 29, 2026, 09:35 UTC (`results/today-final.txt`)

177 of 177 runs, in 25 of them a broken map replaced (27 maps). The reports of 2026 are complete enough: March 3,157, April 4,234, May 3,343, June 7,558, July 6,406, August 5,149, each more than the lowest of the five years before (`results/months.txt`).
**It passes.** Days 3 to 5 together: +9.46 points of skill against the climate (7.35 to 11.93). "15 % or more" was said as 23.1 and came true in 24.3 of 100 (90 % range 22.0 to 26.9), 1.05 times as said.

| Day | Skill | "15 % or more": said, came true | On how many of 177 days | Of the points with a report, how many lay in it |
|---|---|---|---|---|
| 2 | +14.6 (11.9 to 17.8) | 25.4, 26.2 | 148 | 49 % |
| 3 | +11.7 (9.2 to 14.8) | 24.1, 25.4 | 151 | 42 % |
| 4 | +9.9 (7.5 to 12.7) | 23.3, 23.9 | 142 | 39 % |
| 5 | +6.8 (5.1 to 8.7) | 21.2, 23.2 | 133 | 24 % |
| 6 | +4.1 (2.7 to 5.6) | 19.3, 19.8 | 114 | 17 % |
| 7 | +2.8 (1.6 to 4.1) | 18.3, 20.2 | 90 | 7 % |

Each day passes both marks by itself. **From day 3 on most places that were hit lay outside it,** on day 2 about half: on day 3 (the day after tomorrow) 58 of 100 points with a report within 25 miles were outside "15 % or more", on day 7 93. Under 5 % there were still 24 of 100 on day 3, and 43 on day 7 (`told.py`, for telling it only).
In the places given 15 % or more, 5 to 7 % is usual for the date. A place without a chance on the map isn't a safe place.

**Beside SPC's outlooks of the same morning,** in the same steps, over all days and places our chances were closer to what happened on each of the days 3 to 7 (99 % ranges above 0; no day falls under change 15). SPC draws less, and what it draws is mostly hit more often: on day 4 at "15 % or more" 1.6 % of the area, 31 of 100 came true; ours 4.9 % and 24.
On day 7 it was 16 of 100 for SPC and 20 for ours, but SPC drew on 7 days only. Day 2 can't be compared since 2020.

**Weaker than one would expect in May:** of the six months May had the least skill on days 2 to 5 (day 3: +7.1, against +22.4 in March and +19.2 in April). On days 6 and 7 the gain is small in summer (+1.1 to +3.3).

**What this opens, and nothing more:** forecast days from March to August; days 5 to 7 at most "15 % or more", day 4 at most "30 % or more"; day 2 draws nothing when SPC draws nothing; no significant storms; SPC's outlook first. September to February wait for their own closed count.

**How to read the ranges:** those of the skill are 95 %, those beside "came true" are 90 % ones (`score.py`, `over`), here and in all files of this folder, whatever their first line says. "Of the reports" in the printed files means: of the points with a report within 25 miles, by area, not of the reports themselves.

## For whoever builds it, so that the numbers stay true

- They hold for exactly what was counted: the 00 UTC run, the control and the first four members, the same files, fields and hours, with `today-frozen.json`. Not for all 31 members and not for the later runs of a day, without a count.
- If a map or a member is missing, the same rules as here (`clean()` in `inputs.py`). If it can't be made, nothing is shown, and never yesterday's as today's.
- Every outlook is kept and counted in public from its first day. It comes down when NOAA changes the ensemble (version 13), until it is counted again.
- The live program has to give the same chances as this one: a few of the 2026 runs are compared point by point before anybody sees it, and the reader of the rules checks that comparison.
