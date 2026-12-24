# Hail and damaging wind: data and definitions

An experiment. For each storm the radar follows: how likely is it to bring (a) hail of 1 inch or more, (b) hail of 2 inches or more, (c) wind of 58 mph or more or wind damage, within the next 30 and 60 minutes? Is that better than NOAA's ProbHail and ProbWind? It isn't a warning and nothing of it is in the app.

Written 2026-12-24, before anything was computed but the counts on this page.

## Free data
"Checked" means seen here on that date; "log" means taken from `../tornado-early/ROUNDS.md`, not checked again.

| What | Where | Past days | Use here |
|---|---|---|---|
| ProbSevere: every storm's outline, motion, about 25 numbers (hail size from radar, lightning, rotation, air) and NOAA's own chances, every 2 minutes | noaa-mrms-pds, checked | since 2020-10-14 | the storms, the first inputs, and what has to be beaten |
| MRMS grids: hail size (MESH), hail index (SHI, POSH), rotation, VIL, echo tops, reflectivity at the -20 to 0 °C levels | noaa-mrms-pds, names checked | since 2020-10-14 (log) | later ideas |
| HRRR hourly forecasts | noaa-hrrr-bdp-pds | 2020 to 2026 (log) | later idea |
| Radar level 2 and 3 | unidata-nexrad buckets | years (log) | not planned: large, and the grids come from it |
| Lightning | flash rate and density are in ProbSevere, checked; MRMS lightning grids of the next 30 and 60 minutes exist too | as ProbSevere | input |
| Storm Events: hail and wind reports, checked by NOAA | NCEI, checked | years; 2026 so far too | **the truth** |
| Local storm reports, there within hours | Iowa State, checked for ten days | years | only for months that Storm Events doesn't have yet |
| ProbSevere 3 as its makers published it: the models, and storms of 2018 to 2023 with their numbers | zenodo.org/records/10891478 (CC BY 4.0), checked | 2023 is the makers' own test year | maybe version 3 on older days |
| People: middles of the census tracts, 2020 | Census Bureau, checked | – | only to count where there are witnesses, never an input |

**Which NOAA version?** ProbSevere 3 has run since 2025-08-05. Before that it was version 2, a much simpler method for hail and wind. What counts for the app is version 3, but the free days hold only 74 days of it, all from August to December. So: learning and choosing against version 2, and against version 3 where it exists, shown apart. The final test has to be on version 3, best on days of spring and summer 2026.

## What is a hit?
- **Storm:** an outline of ProbSevere, followed by its number, as in `../tornado-look/v2`. All of them, also the weak ones.
- **Whose report?** The storm whose outline was nearest at the report's minute, up to 5 km away. When a storm's number ended less than an hour before, it is moved on with its last motion and gets the report too, because numbers change while storms go on. On two days of June 2023 nearly all hail reports of 1 inch had a storm (372 of 374), but only 333 of 456 wind reports: gusts run ahead of the rain. The rest can't be found by anybody here, NOAA included.
- **Hit:** at least one such report that begins later than now and at most 30 (or 60) minutes from now. Ten reports are one hit.
- **"Now"** is when the file was uploaded, plus 30 seconds for the calculation. NOAA's number of the same file is counted at the same moment.
- **Hail:** the size as reported, 1.00 and 2.00 inches and more. **Wind:** every entry "Thunderstorm Wind", which by NOAA's rule means 50 knots (58 mph) or more, or damage.

## The holes, and what is done about them
All numbers from Storm Events, 2021 to 2025, 48 states.

| Hole | How big | What is done |
|---|---|---|
| No witness, no report | Half of the hail reports have 7,400 people or more within 10 km. Storms with 1 inch on radar had 1,600 in the middle, a quarter of them nobody (one day only) | Place, hour, season and people are **never an input**: a model could learn who reports instead of what falls. Every result is also counted only where 5,000 people or more live within 10 km of the storm |
| Night | 9 of 100 hail reports of 1 inch come between 22 and 6 o'clock, 15 of 100 of wind | Day and night are shown apart |
| Sizes told as coins | Almost half of the 1-inch reports say exactly 1.00 (quarter); next below is 0.88 (nickel). 1.75 (golf ball) is almost three times as frequent as 2.00 | The limits are kept. For 2 inches, 1.75 is shown beside it |
| Wind is guessed | 82 of 100 wind speeds are estimates, and 62 of 100 of those say 50 or 52 knots, just the limit. Damage gets such a number too | Measured gusts of 50 knots and more are counted once more by themselves (3,500 a year) |
| Times are rounded | 40 of 100 hail times end in 0 or 5; it would be 20 by chance | Nothing is counted by the minute. A report just before "now" isn't a hit, so a late time can help both sides a little |
| One storm, many reports | Middle of days with any hail of 1 inch: 16 reports | Hits, not reports; ranges by drawing days again, not storms |
| Few reports of 2 inches | about 1,000 a year | (b) will have wide ranges |

Because missing reports count as misses, **every chance here is the chance of a report, not of hail.** It is too low in empty country. That hits NOAA's number and any other one alike.

## How it is counted
- **A mark** begins when a storm's chance reaches a level, and holds for the 30 or 60 minutes. Meanwhile the same storm, or a new number within 10 km of its moved place, starts no other one. As in the tornado proof, so that a storm isn't counted thirty times an hour.
- **Decides, one number for each danger, 60 minutes** (that is what ProbHail and ProbWind are made for, as far as known here): right marks, with as many marks a day as NOAA's own number makes at 50%. For 2 inches, where NOAA has no number: as many marks as "2 inches on radar" makes, and against the best of ProbHail and that rule.
- **The bar** is GAIN.md's: 99% range of the difference above zero (10,000 draws of blocks of 5 days), and still above zero without the three biggest days. The tornado path counted 90% first and had to take a gain back.
- **Shown beside it, deciding nothing:** 30 minutes, other levels, hits found, and whether the chances come true (Brier score, said against came). There NOAA's number also gets one curve fitted on other days, so that it doesn't lose only because it is on another scale.

## Days
- **Learning and choosing:** free days of 2021 to 2025 that are neither compare days nor closed days: 1,160. A part of them, drawn by season, listed before they are read. Every day is scored by a model that hasn't learned from it or the 3 days around it.
- **Not clean in one way:** the tornado paths have read ProbSevere on many of these days. Their hail and wind reports weren't looked at, as far as the logs say.
- **Final test:** days nobody has opened, asked of the keeper of the list. Once, frozen.
- **Said openly:** the totals above were counted from the yearly files with all days in them, also the closed ones of 2023 to 2025. No single day was looked at. From now on only free days are kept when the files are loaded.
