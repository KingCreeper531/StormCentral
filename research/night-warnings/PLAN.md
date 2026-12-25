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
