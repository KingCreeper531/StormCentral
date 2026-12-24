# The final test for wind: the rule

Written before any final day was opened. One count, once, by the keeper of the days, on the 56 days set aside ("hail and wind 1"). It prints totals only.

**What is tested:** "NOAA's own chance of damaging wind, improved": ProbWind of ProbSevere 3, a model that saw NOAA's published storms of 2018 to 2022 with their last 30 minutes (`past.txt`), and one that saw 417 days of whole storms (`lives.txt`), joined by one curve (`curve.json`). Wind only. For hail nothing passed, so nothing is tested.

**The number:** right marks a day more than ProbWind, next 60 minutes, at as many marks as ProbWind makes at 50% on these days. Same storms, minutes and reports for both. A mark is right when a wind report (58 mph and more, or damage) begins within the hour at most 5 km from its storm's outline.

**Shown, if all three are true:**
1. the 90% range of that number lies above zero (10,000 draws of blocks of 5 days);
2. without the three days with the most wind reports the middle value is above zero;
3. for measured gusts of 58 mph and more the middle value is zero or more.

Missing one means: not shown. No second count on these days, whatever changes.

**How likely is that, even if the gain is real?** About one in two: with the days known so far, 56 days of which 30 lie between March and September show a gain of this size in 49 to 52 of 100 draws. Most of the gain comes from March to June, and the final days have few of those.

**How it is said:** "NOAA's own chance, improved". Never "better than NOAA" on its own.

**Limits known beforehand.** Months that Storm Events doesn't have yet use local storm reports, which count more (294 wind reports instead of 229 on the three free days) and aren't checked by NOAA. Wind reports more than 5 km from any storm, 29 of 100, can't be found by either side.

**Recipe against the check days:** the same inputs, settings and seed. Only the days learned from differ (`freeze.py`): my check days are in, and days since August 2025 within 3 days of a closed week or of the first tornado version's public proof days are out. On three free days its chances agree with the tested ones (correlation 0.99).

To run it, with the packages of `packages.txt`, about half an hour for 56 days on 4 cores:
```
FINAL=1 python marks.py <days.txt> <out.csv> 3
FINAL=1 python judge_wind.py <work> <days.txt> <out.csv> <result.json>
```
`three-days.txt` and `three-days.json`: three free days and what comes out for them. They were learned from, so their numbers say nothing about how good it is.
