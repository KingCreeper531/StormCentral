# Automatic storm outlook: the rules of the test

Written before any score was computed. Changes after that are listed at the end, with the date and the reason.

## The question

Can code alone, from free data, draw the areas in the 48 states where severe storms are coming in the next hours, well
enough to show people? And does it need more than a simple rule?

## What counts as severe

Reports in the Weather Service's local storm reports (IEM archive): a tornado, hail of 1 inch or more, a thunderstorm
gust of 58 mph (50 kt) or more, thunderstorm wind damage. The same report sent twice (same kind, within 5 km and 10 minutes)
counts once. Reports miss storms where few people live and at night; that hurts every method the same way.

## Days

Whole days, every fourth one by the calendar, never picked by what happened. A day runs from 12 UTC to 12 UTC.

- **Choosing days**: every fourth day from 2021-01-02 through 2024-12-31. Anything may be tried on them. What is fitted on
  them is scored on years it hasn't seen (fit on three years, score on the fourth, in turn).
- **Proof days**: every fourth day from 2025-01-02 through 2026-12-20. Their files aren't downloaded until one version is
  frozen and pushed. That version is scored on them once. Whatever comes out is reported.

A model run or radar file that is missing in the archive is left out for every method alike and counted.

## When a discussion is written, and what it knows

Eight times a day: from the HRRR runs of 12, 15, 18, 21, 00, 03, 06 and 09 UTC. (The app would do it every hour; every
three hours is what the test can afford to download.) A run's hours are complete on AWS about 65 minutes after its time,
so a discussion counts as written **1 hour 15 minutes after the run's time**, and may use only what existed then: that
run, and the radar mosaic (MRMS) of 1:10 after it or earlier. Official discussions, watches and warnings are never an input.

## What it is held against

The **window**: 2 to 7 hours after the run's time, so from 45 minutes to 5 hours 45 minutes after writing.

The map is cut into squares of 18 km (6 × 6 HRRR points), land of the lower 48 only. A square is **hit** if a severe
report falls within 40 km of its middle in the window.

An **area** is a connected group of marked squares of at least 10,000 km². Every method's marks go through the same step.

## The scores

1. **CSI** (main score): squares both marked and hit, over squares marked or hit, summed over all runs of all days.
2. **Found**: share of severe reports inside an area.
3. **Right**: share of areas with at least one severe report inside in the window.
4. **For nothing**: share of the area drawn that isn't hit.
5. **Official discussions**: of SPC's mesoscale discussions about severe storms, how many did an area cover (25 % or
   more of it), written between 6 hours before and 1 hour after it, and how much earlier or later. The same for watches.
   Times come in steps of three hours here.
6. **How many**: areas per writing and distinct ones per day (areas that overlap from one writing to the next are one),
   for spring (March to May), summer, autumn and winter, and on quiet days (0 to 4 severe reports in the country).

Ranges are 90 % intervals from drawing whole days again (1,000 times). SPC's own discussions get the scores 2 to 4 too, for
comparison, over the hours they were valid. They were made with other aims and hours, so that is context, not a contest.

## The simple opponents

Each with the setting that gives it the best CSI on the choosing days:

- **Updraft swaths**: squares within some distance of where the HRRR's updraft helicity (2 to 5 km, hourly maximum)
  passes a threshold in the window.
- **Significant tornado parameter** and **supercell composite parameter** (fixed layer, from the HRRR's own fields)
  above a threshold; alone, and only where the model also has a storm nearby.
- **Climatology**: how often a square is hit in that time of year and time of day, from the reports of 2011 to 2020.

## Good enough to show

All of these on the proof days, or the answer is no:

1. CSI better than the best simple opponent, with the 90 % interval of the difference above zero. If a simple opponent is
   as good and passes the rest, the simple one is what gets built.
2. At least half of the areas are right.
3. At least half of the severe reports are found.
4. On quiet days no more than one area every two days.
5. Where the text states how sure it is, the stated chance is within 10 points of what happened.

## The frozen version

`model.json` and the code of this commit: a weighted sum (logistic regression) of 75 fields from the HRRR run, the radar
mosaic and the climatology, squares marked from a chance of 13 % on, and a stated chance per area. Fitted on all choosing
days. Frozen on 2026-12-24, before any file of a proof day was loaded for the test. The opponents keep the settings that
were best on the choosing days.

Notes on the rules: "discussions about severe storms" counts those on a watch in effect as well as those before one, and
the two are scored apart. While looking at file formats, HRRR files of 18 UTC on 2025-05-15 (not a proof day), the field index of
one 2025-06-15 file and the first lines of a few report files of 2025 and 2026 were opened; no forecast was held against them.

**Added on 2026-12-24, before any proof score was computed:** the text also states the chance for a single place in an area
(a report within 40 km of it). On the choosing days the raw chance was too sure when high (said 87 %, was 70 %), so the
text uses a corrected one, `place.json`, fitted on the choosing days (`places.py`). It changes no area and none of the
scores above; on the proof days it has to pass point 5 like every stated chance.
