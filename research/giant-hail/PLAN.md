# Giant hail: the rules

Written 2026-12-24, before any sign was compared between giant and small hail. Seen so far: how many storms there are, their distance, people and age, NOAA's hail size (MESH) at T for both groups in the count (medians 2.0 and 1.25 in), the made-up data, and the signs of 14 storms without their outcome.

**Question.** Two storms of one day in the same region. One drops hail of 2 inches or more, the other was only reported with 1 to 1.5 inches. What was different on radar 42 to 10 minutes before?

## Days
August 2014 to 2025. A day counts if it has a report of 2 inches or more and at least two of 1 to 1.5. The unit is the spell: such days in a row, 7 at most. `split.py` drew half of each year's spells as closed with a fixed seed before anything else: 650 days open, 683 closed. Other tests here have used 358 of the open and 388 of the closed days, mostly for tornadoes; every result is also given without them.

## Storms
- **Reports** (Storm Prediction Center and Iowa State) that move with the storms of the hour form a storm.
- **Giant:** the largest is 2 inches or more; T is the first such report. **Small:** the largest is 1 to 1.5; T is the first of the largest; and no report of 1.6 or more within 20 km of its way for 90 minutes before and after. Between the two: left out, because sizes are guessed.
- **Enough people, for both:** 300 or more within 8 km of the way from 10 minutes before T to 10 after, and reports from 2 places or 2,000 people. Sun no lower than 6 degrees below the horizon.
- **Radar, for both:** the nearest radar with the storm at 35 to 115 km at T, 30 to 120 km before; the storm's cell followed for 30 minutes or more.
- **A set:** one giant storm and up to 6 small ones within 300 km and 3 hours. Open days: **336 sets, 495 small storms, 176 days, 114 spells.**

## Four signs, one number each
Median of the volumes from 42 to 10 minutes before T, at least 3 of them, within 10 km of the storm's cell.
1. **Updraft width** (giant: wider): square root of the area with ZDR of 1 dB or more, in the cut nearest to 1 km above freezing (within 0.8 km). Second measure: the same with 40 dBZ or more.
2. **Rotation at 4 to 7.5 km** (giant: stronger): half the speed difference across the strongest rotation, either way round. Second measure: only volumes 42 to 25 minutes before.
3. **Low correlation aloft** (giant: lower): 5th percentile of the correlation coefficient where reflectivity is 35 dBZ or more, between -10 and about -25 °C. Second measure: width of the area below 0.93 inside 45 dBZ.
4. **Turning to the right** (giant: more): the storm's motion less the mean wind (HRRR), across the shear. Second measure: how far it departs in any direction.

**Not signs but the known tools:** MESH from NOAA's cell list (mean of the same minutes), and the spread of the wind at the storm's top.

## The calculation
Conditional logistic regression on the sets. The main number of each sign: **odds ratio per standard deviation, beside the tools**: MESH as a curve, the spread at the top, distance to the radar, people, storm age. Also given: the same without the two tools. Ranges are 95% from redrawing whole spells. Holm's correction over the four signs.

## Fake tests
- **"Just stronger":** small-hail storms only. The fake event is the storm whose MESH is highest at T (352 sets, 136 spells). A sign that is as large here announces a strong storm, not giant hail.
- **"Just watched":** small-hail storms only; the fake event is the storm with the most people (391 sets, 141 spells). No sign may appear.

## What counts, on the closed days
- **Yes:** p below 0.05 after Holm; odds ratio 1.25 or more; larger than for "just stronger", with the range of the difference above zero; nothing for "just watched"; still there (p below 0.05, same direction) after correcting for the measured error of MESH and the spread, with the second measure, and without the biggest day.
- **Only strength:** passes without the tools but not beside them. Then the sign is real but tells forecasters nothing new.
- **No:** the whole range beside the tools is below 1.25.
- **Undecided:** everything else, or if the tools' own error is above 0.7 of the difference between storms of one set, because then the correction can't be trusted.

**The closed days stay closed** if on the open days no sign beats "just stronger" at all. Then that's the result.

**Also given:** 2.5 inches or more; only storms with reports from 2 places or more; only within 150 km and 1 hour; with CAPE, shear and helicity added; only 45 to 90 km from the radar; how many storms couldn't be measured in each group.

## On made-up data (`madeup.py`, 100 rounds each, so give or take 10 points)
On the real sets' sizes and days. Strength drives hail, MESH, the spread and the sign; a fifth of the events sit on the wrong storm; the tools have an error of half a standard deviation.

| True effect of the sign itself | Found beside the tools | Passes p and 1.25 | Beats "just stronger" as well |
|---|---|---|---|
| none | 1.06 | 2 of 100 | 0 |
| 1.3 | 1.28 | 59 | 17 |
| 1.5 | 1.42 | 88 | 44 |
| 1.8 | 1.60 | 99 | 82 |

- **Without the tools a sign that does nothing passes in 97 of 100 rounds.** Its number alone is worth nothing.
- **With twice the error in the tools**, a sign that does nothing passes p in 17 rounds and all rules in 2.
- **If 4 in 10 labels are wrong**, 1.5 is found as 1.27 and passes everything in 16 rounds.
- **So:** with about as many closed sets we can find effects of about 1.8 or more. Smaller ones will mostly end as "undecided". We can't show that a small effect is absent.

## What may be said
"Goes together with", never "causes". Never that a storm brings only small hail: a storm with small reports may have dropped giant hail nobody found. Every number with its range and days.
