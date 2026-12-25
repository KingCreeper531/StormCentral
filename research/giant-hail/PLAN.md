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

# The final rules (second version)

Written 2026-12-25, after the open days and two readings, before any closed day. **Where they differ from anything above, these count.** The first version is commit dbb6c7a1; a fresh reader showed that it could say "yes" when only storm strength is there (branch storm-twins, tools/reviews/giant-hail). Code: `final.py`. The closed days are locked: every program that would read them stops without `OPENED.md`.

## The question
**One main number, one test.** The *pair*: rotation at 4 to 7.5 km and low correlation aloft, each less its mean and divided by its SD among small-hail storms of the open days (11.17 and 3.08 m/s; 0.9748 and 0.0162), averaged. Odds ratio per 0.8209, the pair's own SD there, so that it means the same everywhere. Beside MESH (as a curve), the spread at the top, distance, people and age. Updraft width and turning right decide nothing.

**Storms with earlier hail are out,** giant and small: any report, of any size and from any chain, within 12 km of the storm's followed way from 120 to 10 minutes before T.

**One kind of range decides everywhere:** 95% from redrawing whole spells, 2,000 times. For the smaller checks only the number itself counts.

## Verdicts
**First, enough data:** at least 100 sets and 50 spells; no more than 15% of either group unmeasured, and no more than 7 points between them; the tools' own error at most 0.7 of the difference between storms of one set. Otherwise "undecided", whatever the number.

**Yes** needs all of:
1. the range is above 1, and the number is 1.25 or more;
2. more than for the fake "larger report": the range of the ratio is above 1. Small-hail storms only; the event is the one with the largest report (1.5 against 1 inch, ties by chance), with earlier hail or not. **Closed days only.**
3. the fake "just watched" shows nothing: its calculated range isn't wholly above 1;
4. still 1.25 or more after correcting for the tools' error, without the biggest day, and with CAPE, shear and helicity added.

**A yes says only: "it adds to the two known tools".** Never "more than a strong storm" and never "something special to giant hail".

**No:** the whole range is below 1.25.
**Undecided: "more than the two tools on these days, but can't be told apart from storm strength"** if 1 holds and 2 fails.
**Undecided:** everything else.
The same fake without earlier hail, like the real sets, is printed beside it. **If the two would give different verdicts, the page says so.** The deciding one was chosen before opening, because it has twice as many storms.
All of them go on the page. No second look, no change of the pair, the minutes or the kilometers.

## Why a yes says so little
In made-up storms the pair knew nothing but strength, like MESH and the spread, each with its own error (`power.py`, 300 rounds, 148 sets):

| | In 100 rounds |
|---|---|
| condition 1 alone passes | 35 to 80 |
| conditions 1 and 2 | **9 to 15** |
| the same with the fake counted double | 1 to 3 |

- A third gauge of strength does add to two imperfect ones, so in such a world "adds to the tools" is even true. "More than strength" would be false.
- The fake sees only about half of what strength does, because sizes of 1 to 1.5 inches are guessed: MESH alone separates its storms by 1.68, the real ones by 2.93 (2.24 without earlier hail). The number against the fake counted double is printed and decides nothing.
- The old fake "just stronger" (highest MESH at T) couldn't see this at all, because MESH was already accounted for. It's printed beside the rest.
- The "1 in 100" for a false yes in the first version only held for tools without error.

## How often this would show a true effect
Conditions 1 and 2, same made-up storms. The calculated range is used here, and the redrawn one is wider, so the real chances are somewhat lower.

| Pair beside the tools | Passes |
|---|---|
| about 1.6 to 1.8 | 33 to 42 of 100 |
| about 1.9 to 2.0 | 68 to 71 |
| about 2.2 to 2.3 (as on the open days, probably too large) | 87 to 91 |
| about 3 | 99 |

**A clear no almost never comes** (0 to 3 in 100), because anything that follows strength shows something. If the pair adds nothing, the likely verdict is "undecided", in one of its two forms.

## The open days by these rules (`results/final-code-on-open-days.txt`)
They were used to build the rules, so this is no result.
- The pair: **2.29 (1.31 to 4.64)**, 121 sets, 65 spells. The deciding fake: 1.16 (0.86 to 1.62), 225 sets. Real against fake: **1.98 (1.02 to 4.35)**. By the rules that's a yes, by a hair.
- **Three storms tipped it.** A gap in `sets.py` had left three small storms of the fake unmeasured; without them the same line was 1.96 (1.00 to 4.3) and the verdict "undecided". A verdict this close to the line is worth little, and if the closed days end as close, the page says that too.
- The fake without earlier hail: 1.00 (0.65 to 1.55); against it 1.17 to 5.03, the same verdict.
- With the air added 2.06 (1.24 to 3.43); within 150 km and 1 hour 2.73 (1.01 to 7.41, 45 sets).
- From 42 to 25 minutes before: **1.19 (0.77 to 1.86)**.
- On days no other test used only 35 sets are left: 1.64 (0.08 to 34), which says nothing.

**On the page:** "earlier hail" is "no report we could connect with it", because a storm's way was followed back 30 minutes to 2 hours, not always 2 hours. A yes is weak news, since strength alone passes conditions 1 and 2 in 9 to 15 of 100 rounds, and its headline must not sound like more.

## When it comes before
A yes is worded "in the last 25 to 10 minutes before the first report of 2 inches". "Earlier than 25 minutes" only if the early number's own range is above 1. A volume counts by its middle time, so its last scans can be 2 to 3 minutes later than 10 before T.

**The page has to say that the sign may come with the hail and not before it.** From the first MESH of 1.5 inches near the place to the giant report, middle value on the open days: 7.7 minutes within 5 km, 10.0 within 8 km (86 and 105 of 121 storms); small reports 6.5 and 9.8 (`falling.py`). Side number: without storms whose MESH was 2 inches or more 45 to 35 minutes before, the pair is 2.38 (1.41 to 4.02).

## The days
- **683 closed days** of 2014 to 2025 (`closed-spells.txt`).
- **135 days of 2026** in 48 spells, all closed, January 1 to December 15 (`closed-2026-spells.txt`, hash in `split-2026.json`). Same rule for a day. Reports from Iowa State and NOAA's Storm Events, the records the yearly file is made from; those end in August, so **from September on there's only Iowa State**, with fewer reports. Only reports have been read for this, no storm, no radar. The result is also given without 2026.
- **Other tests here used days of 2026** (`looked-at-days-2026.txt`, gathered from all branches): the radar map's hail test (reported sizes against radar maps), the tornado tests, the tornado strength estimate, and a comparison of weather models on nearly every day, which doesn't count as looking at storms.

## Changed since the first rules, said openly
Four signs became one pair, chosen on the open days. The second measure is no condition any more: both good signs had failed it (1.25, 0.94 to 1.67; 1.17, 0.96 to 1.43). "p below 0.05" for the error's correction and the biggest day became "still 1.25 or more". The fake test, the ranges and the check for earlier hail became stricter after the second reading. **The page says that two of the first conditions weren't met and were changed before the closed days were opened.**

## What it can't show
- That the pair is more than one more gauge of a strong storm.
- A small effect, or that there's none.
- Anything about storms without people under them. Small-hail storms may have dropped giant hail nobody found.
- That it's new: the pair is known to grow with hail size, and the closest study (Homeyer, Murillo and Kumjian 2023) still has to be read in full before publishing.
