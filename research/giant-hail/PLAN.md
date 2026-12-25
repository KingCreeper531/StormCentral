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

---

# The final rules

Written 2026-12-25, after the open days and before any closed day. **Where they differ from the text above, these count.** They were built on the open days, so the open days prove nothing about them. Code: `final.py`.

## What the open days showed (`results/open-days.txt`)
Beside the tools: rotation 1.51 (1.14 to 2.00), low correlation 1.41 (1.08 to 1.83), updraft width 0.72 (0.53 to 0.97, the other way than expected), turning right 1.07 (0.85 to 1.35). By the first rules **none of the four was a full yes**: both good signs failed the second measure (rotation from 42 to 25 minutes before: 1.25, 0.94 to 1.67; area of low correlation: 1.17, 0.96 to 1.43).

## The one question for the closed days
**One main number, one test, no correction.** The *pair*: rotation at 4 to 7.5 km and low correlation aloft, each less its mean and divided by its SD among small-hail storms of the open days (11.17 and 3.08 m/s; 0.9748 and 0.0162), averaged. Odds ratio per SD beside MESH, the spread at the top, distance, people and age. Updraft width and turning right are given beside it and decide nothing.

**Storms with earlier hail are out.** Giant or small, a storm with any hail report more than 10 minutes before T doesn't count: the question is what comes before. All storms together are given beside it. Hail nobody reported can still have fallen, so "before the first report", never "before the hail".

**Yes** needs all of:
1. p below 0.05 (two-sided), in the expected direction;
2. odds ratio 1.25 or more;
3. more than for "just stronger", the 95% range of the ratio above 1 (fake sets of open and closed days together, since they say nothing about giant hail);
4. "just watched" shows nothing: its range isn't wholly above 1;
5. still 1.25 or more after correcting for the tools' error, and without the biggest day.

**No:** the whole range is below 1.25.
**Undecided:** everything else.
**All three go on the page**, with the number, its range and its days, and the updraft and the turn as "nothing found beside the tools". No second look at the closed days, no change of the pair, of the minutes or of the 10 kilometers.

**When it comes before.** On the open days the pair from 42 to 25 minutes before is only **1.09 (0.79 to 1.50)**. So a yes is worded "in the last 25 to 10 minutes before the first report of 2 inches". "Earlier than 25 minutes" may only be said if the early number's own range is above 1 on the closed days.

**Loosened, said openly:** the first rules asked for p below 0.05 with a second measure, after the error's correction and without the biggest day. The last two are now "still 1.25 or more", because the smaller sets can't carry that many tests. The second measure is gone as a condition and has become the limit on the wording above.

## The days
The 683 closed days, **and all of 2026 to 15 December as further closed days**, if the readers agree: nothing of it was looked at for this test. The same rule for a day, but from Iowa State's reports only, because the yearly file for 2026 isn't out. Result also without 2026, and without the days other tests used.

## How often this would show a true effect (`power.py`, 400 rounds: give or take 5)
Rules 1 to 3, on the open days' own sets redrawn by spell. In 100 rounds:

| True odds ratio | Closed days as drawn | With 2026 | With 2026 and 2027 |
|---|---|---|---|
| 1.0 (nothing there) | 1 | 1 | 2 |
| 1.25 | 16 | 23 | 22 |
| 1.35 | 30 | 35 | 43 |
| 1.5 | 55 | 59 | 68 |
| 1.76 (as on the open days) | 81 | 85 | 92 |

- At the size seen it's above 7 in 10. **But that size is probably too large**, because these two signs were picked for doing well there. For 1.5 it's 6 in 10.
- A clear no is unlikely even if nothing is there: 34 to 38 in 100. The rest ends as "undecided".
- **Proposal: open with 2026 now.** Waiting for 2027 lifts 1.5 only from 59 to 68. If it ends undecided, that's the result, and 2027 can be a new test of its own with these same rules.

## What it can't show
- The pair is already known to grow with hail size. New would only be: same day, before the first big report, beside the two tools.
- A report can be minutes late, so part of the last 10 to 25 minutes may be hail already falling.
- Small-hail storms may have dropped giant hail nobody found. That makes the pair look weaker, not stronger.
- The closest study (Homeyer, Murillo and Kumjian 2023) hasn't been read in full. It has to be, before publishing.

## Added after the first reader's answer, still before any closed day
- **2026 is in,** as closed days, January 1 to December 15. Nobody looked at a storm of 2026 for this question. Other tests here used it (`looked-at-days-2026.txt`): the radar map's hail test (`research/radar-map/stick`, `stick-reach`, `stick-proof`, reported hail sizes against radar maps), the tornado tests, the tornado strength estimate, and a comparison of weather models on nearly every day.
- **Was it already falling? Two side numbers (`falling.py`), which decide nothing:**
  - **a.** The pair without storms, giant or small, whose MESH was 2 inches or more 45 to 35 minutes before T. Open days: 1.69 (1.11 to 2.57); without those of unknown MESH as well 1.47 (0.93 to 2.30).
  - **b.** From the first scan with MESH of 1.5 inches near the reported place to the giant report, open days, middle value: **7.6 minutes within 5 km, 10.2 within 8 km** (129 and 164 of 189 storms). The storm's nearest point to the place came 3.6 minutes before. The line was 10 minutes and the answer depends on the radius, so the cautious side counts: **the page has to say that the sign may come with the hail and not before it.** Small-hail reports are as late (6.6 and 10.3), so lateness alone doesn't make the difference between the groups.
- **The page's headline, whatever comes out,** says "in the last 25 to 10 minutes before the first report", and the page says that two of the first conditions weren't met on the open days and were changed before the closed days were opened. Undecided goes on the page as undecided.
