# The rules: warnings at night

Written 2026-12-25, before any warning was put beside any tornado. A keeper reads them before the first count.

## Data
- **Tornadoes:** the Storm Prediction Center's record, one line for each, 2008 to 2025: time and place of touchdown, strength, deaths. Lower 48 states.
- **Warnings:** the outlines of all tornado warnings, with each change of an outline (Iowa State's yearly files).
- **Radar's list:** NOAA's archive of the marks the radars make themselves: rotation in a storm ("MDA") and the tornado mark ("TVS").
- **The sun** is computed for the place and time of each touchdown.

## Two halves
Of each two years in a row (2008 and 2009, 2010 and 2011 …) one is drawn into the half to look at, the other is **closed and opened once** (seed 20261227), because the rules for warnings changed over the years. The tornado AI's closed, compare and reserve days and its two-week blocks, with two days around them, are left out of both.

## Four parts of the day, by the sun
- **day:** sunrise to 2 hours before sunset,
- **evening:** 2 hours before to 2 hours after sunset,
- **late evening:** from then to the middle of the night (halfway from sunset to sunrise),
- **after midnight:** from then to sunrise.

**"Night" is the last two together, and is compared with "day".** Evening is only shown. (The same cut as Anderson-Frey and Brooks, so that the plain numbers can be checked against theirs.)

## Warned
A tornado is **warned before** if, at its touchdown, a tornado warning's outline holds that covers the place, and that warning first covered the place at least 1 minute earlier. **The minutes** run from then to touchdown. If several hold, the earliest counts. If a warning comes only at touchdown or after, that is "too late". Beside it: with 2 km of tolerance at the outline's edge; and minutes counted through warnings that follow each other without a gap.

**Radar's list noticed it** if, within 10 km of the touchdown and in the 15 minutes before it, any radar's list had a rotation of rank 5 or more, or a tornado mark. (Rank 5 is what the app calls a rotating storm.) Only tornadoes 10 to 150 km from the nearest radar, and only where that radar had any mark in the archive, of any kind and place, within 3 hours: else it may have been silent.

## Three questions, three main numbers
1. **5 minutes or more of warning:** the share of all tornadoes that had it. How much lower at night than by day, **with the rest held equal**?
2. **Radar's list noticed it:** the same difference.
3. **Deaths:** the share of tornadoes that killed somebody, night against day, held equal.

**Held equal** are strength (EF0 and unknown, EF1, EF2, EF3 and more), region (west of 100, 100 to 92, 92 to 85, east of 85), season (March to May, June to August, September to November, December to February), distance from the nearest radar (under 50, 50 to 100, over 100 km) and time (before 2012, 2012 to 2018, 2019 and later). A logistic regression holds night, evening and these. **The number is the difference for the night's own tornadoes:** the model's share for them, less what it gives for the same tornadoes by day. Check without a model: day and night compared within each group of strength, region, season and distance that has both, weighted by the night's tornadoes.

**Not held equal, because the record hasn't got it:** whether the storm was a single one or in a line, how many people live there and saw it, homes, whether it was the first of the day (that one is added in a second run).

## Yes, no, undecided
In the closed half, with ranges of 95% from drawing five-day blocks again (2,000 times), corrected for three questions (Holm):
- **yes, worse at night:** the whole range below 0, and at least 3 points (deaths: at least 1.25 times) in the closed half, with the same sign in the first,
- **no difference worth telling:** the whole range within 5 points of 0 on both sides, and no yes,
- **undecided** else. And if it's better at night, that is said too.

## Shown beside it
For each of the four parts: warned before at all, 5 minutes or more, 15 or more, none at all, too late; the middle of the minutes among those warned; under 5 minutes among those warned; the same by strength, region, season and distance; without the biggest day; deaths per 100 tornadoes, also without the day with the most deaths.

## The fake test
The part of the day is dealt out again among tornadoes of the same strength, region, season, distance and time. The difference has to vanish.

## What the numbers can't say
- **The record isn't the truth.** Its times are often off by minutes, and that turns short warnings into "too late" and the other way round, perhaps more at night. A run with times shifted by up to 5 minutes at random shows how much.
- **At night weak tornadoes that nobody sees may be missing.** Those that are recorded are then stronger, or came with damage. Strength is held equal, but the missing ones can't be put back.
- A warning may itself lead to a tornado being found and recorded.
- Killing depends on homes and sleep, not only on warnings.

## What it's for
What a person can do: be woken. Alerts on the phone that sound at night, a weather radio. Nothing here is a reason to trust a night without a warning, or to doubt a warning. An entry on the website only if it adds something to `KNOWN.md`.

# Changes after the keeper's reading (2026-12-25, still before any count)

**These replace what stands above where they differ.**

## Days
- **A day runs from 12 to 12 UTC and has the name of the day it begins on.** A tornado at 08:00 UTC on May 5 belongs to May 4. The reading script drops every row of a day that isn't kept (warnings and radar marks: those not within some hours of a kept tornado) before it prints anything. No totals of whole files. (Before this was written I printed one: tornadoes by part of the day and strength for all days of 2008 to 2025 together, without warnings, radar or deaths. The keeper counted tornadoes and deadly ones by part of the day in the first half, for the widths below.)
- **The 188 days kept for version 2 of the tornado AI are left out as well.** Now 2,928 days in the first half, 2,673 in the closed one. The days left out aren't a random pick, nearly all are of 2021 to 2025: **nothing is said about the years since 2019 by themselves.**
- The lists' SHA-256: first `6b17eb7ada58afd6b477b35b421710982fd9306aff7d0cd1f9b6e58ee108c42e`, second `21ea644a593e071df530afa27310ed354b44dd703ed093a68afa3ceb60a0ef3f`.

## Data
- **Clock:** the record's times are CST (code 3) or UTC (code 9); other codes, tornadoes without a place or outside the lower 48 states are left out. The sun: the usual low-precision formula (about 0.01 degrees), sunrise and sunset at -0.833 degrees.
- **Warnings with every change of their outline,** from Iowa State's request form: its ready yearly files have only the first outline.
- **Nearest radar:** of those that had any mark near a kept tornado in that year (one was moved, some came later).
- **A radar that had no mark within 3 hours** may have been silent, or have seen no rotation at all, which is a real miss. So question 2 is counted twice: (a) silent counts as missed, (b) silent is left out. The answer holds only if both give it. The share of silent ones is shown for each part of the day.
- **Ranks with a letter ("5L", low storms) count by their number,** as in the app.
- **First of the day:** no other tornado in the record within 300 km earlier that day (12 to 12 UTC).

## The calculation
- **Ranges of the three main numbers: 98.3%** (three questions), from drawing blocks of five days again 2,000 times (days since 1970 divided by 5, seed 1). No Holm. Plain shares have 95%.
- **Terms of the regression:** constant, night, evening, and each group of strength (4), region (4), season (4), distance (3) and time (3). No others are added later. A small fixed penalty (0.1 on every term but the constant) keeps groups without a single case finite.

## Yes, no, undecided
| | questions 1 and 2 (points) | question 3 (times) |
|---|---|---|
| **yes, worse at night** | whole range below 0, and at least 3 points | whole range above 1, and at least 1.25 times |
| **no difference worth telling** | whole range between -5 and 5 | whole range between 0.8 and 1.25 |
| **better at night** | the mirror of "yes" | the mirror of "yes" |

**For a "yes" these must have the same sign too:** the first half, the closed half without a model, and the closed half without the day with the most night tornadoes. Else: undecided.

**Undecided is likely.** The keeper's estimate for question 1 is a range of 5 to 6 points either way, so "no difference" can hardly be reached, and "yes" needs some 6 points.

**Shown, but never a reason to change the answer:** 2 km of tolerance, warnings joined together, first of the day, times shifted at random, and **by how many minutes night's times would have to be wrong, all in one direction, for the difference to vanish.**

## Does the range keep its word? (`sim.py`, before the closed half is opened)
200 made-up sets on the first half's own tornadoes with no difference at night, where all tornadoes of a day share the same luck as strongly as in the first half. "Yes" or "better" may come in at most 3 of 100. The same with 5 and 10 points put in, to see what can be found.

## A sentence that belongs to every "yes"
"The kind of storm isn't held equal: lines of storms are warned less often and have more of the night's share. So this isn't 'because of the night'."

## Before the closed half
Scripts and the first half's results are pushed, the keeper looks at that commit, then it is opened once.

# Last changes before the closed half (2026-12-25 10:43 UTC, after the keeper read the first half)
1. **"Better at night" in question 2** wouldn't mean "radar sees night tornadoes better". Marks lie about more often at night (40 km beside the tornado 13.6 of 100 against 8.6 by day in the first half), and by day there are more weak tornadoes that form without a rotating storm. So the sentence on the kind of storm goes with "better" too, together with the number for chance.
2. **The two parts of the night:** "after midnight is worse" may be said only if the closed half's own 98.3% range for it lies below 0 (2,000 draws), always with "noticed in the first half, tested in the second", and never as one of the three answers. That the two parts differ may be said only if the range of their difference in the closed half is clear of 0.
3. **Deaths:** if the range holds 1, it's "not shown", never "gone". The plain ratio stands beside it.
4. **Beside answer 1 always:** the number with "first of the day" held equal, and by how many minutes night's times would have to be wrong.
5. **A true 5 points** would be found a bit more than half the time, not 65 of 100: the real range is wider than the made-up ones.
6. **If the run breaks off:** all numbers are shown at once at the end, and only then it counts as opened. A run that broke off before may be started again, and that is written down.

The code changed only for points 2, 3 (the plain ratio) and 6; the three numbers of the first half came out the same. SHA-256:
```
5e7bd980d9468d4ea21af451701a934310713a8b27fc4ffca852ac4466f2ec4d  table.py
c9f52397ef57a70fb52cffa70f537d9401f99b070207cd8c9c73e94d7cdb1fed  count.py
a8baa5e9898e47fa584c3191359739e08e7d739e626608a9093fdf54b2fe4ed8  sim.py
```
