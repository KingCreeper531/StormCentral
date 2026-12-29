# Version 3: what forecasters read that version 1 doesn't

*2026-12-29: `VERSION-3.md` replaces the order of this plan; its bar of 55 of 100 pairs was too low.*

A plan, 2026-12-28. Nothing learned, no outcome looked at. It goes on from the end of `where-lost.md`: most is to be won with **the same storms, sooner sure** (at most 28 of 100 tornadoes more before touchdown, 38 of EF2 and stronger).

**What version 1 already knows of the air.** ProbSevere brings it for each storm: four kinds of instability, 0-1 km helicity, deep shear, low winds, cloud base, lapse rates, moisture. So "the surroundings" as such aren't new to it. New can only be: another place (the inflow side), change over time, or what a person concluded.

## 1. The sources
"Provable now" means: from raw radar, storm lists and the hourly model alone, on the days of 2015 to October 2020.

| Source | There since; size; delay | Did a gate say no? | What would be different | Provable now |
|---|---|---|---|---|
| **Hourly model (HRRR) near the storm:** 0-1 and 0-3 km helicity, instability, cloud base, wind and dew point near the ground, its storms' rotation | July 2014. 13 to 20 MB an hour for these fields, 0.4 GB a day. About 55 minutes after the run's hour, once an hour. *Rotation of 0-2 km only from 2018 (missing in the 2017 file), instability of the lowest 3 km missing until after 2020, melting level from September 2016* | **Yes, as single values at the place:** tornado-early round 3, 55 columns, +0.1 of 100 (-2.7 to 3.6) | the inflow side instead of the place; several runs | **yes**, but see 3 |
| **Its change over the last hours** | the same files, 4 runs instead of 1 | not tried (tornado-early's candidate 4) | the whole idea | **yes** |
| **Stations around the inflow** (dew point, wind backing) | decades, some MB a day, 5 to 20 minutes | near it: tornado-low-wind, measured wind under 1 km, 53 of 100 pairs and 52 on other days, no | dew point and temperature weren't in it; stations are 30 to 60 km apart | no (not radar or hourly model) |
| **NOAA's quarter-hour ground analysis** | December 2017, 2.3 GB a day, 14 to 26 minutes | not tried | sharp edges near the ground | no |
| **The storm's inflow side on radar** | raw radar, 1 to 2 minutes | **mostly yes:** tornado-moves (`inflow`, `crowd`), network A with 48 km around the storm, tornado-volume's overhang | nothing I could name honestly | yes, and `overhang` and network A are in the 30 numbers |
| **Mergers** | national pictures | **yes**, but only 20 cases (tornado-moves) | far more cases needed | no (needs the pictures) |
| **Neighbours in the same air** | our own chances | **yes:** tornado-so-far, C1 to C5, nothing clear | "did a neighbour have a tornado" was tried too, with reports | yes, in the 30 numbers |
| **Texts already out** | see 2; some KB a day, 1 to 2 minutes | **not tried as an input.** tornado-ahead only learned *from* warnings what they look like on radar: no | the person's conclusion itself | no: `RADAR-ONLY.md` leaves out what people wrote |

## 2. Texts, said fairly
- **Tornado warnings: I'd leave them out.** They come first at 57 of 100 tornadoes, version 1 at 20. A score that reads them would look far better at once. But it would mostly repeat what the app already shows as an official warning, the lead over warnings (limit 4) would be gone, and a missed warning would become a missed mark. It could only say *which* of the warned storms are the worst. That is another product.
- **Before the tornado warning there are weaker words:** a tornado watch, the discussion before it, and a severe thunderstorm warning with "tornado possible". They say that a person who has read the air, the soundings and the storm's shape is worried, **without yet saying "tornado warning".** With them we'd still be judged against the warnings, but no longer be independent of the people who write them. If they were late or wrong, so would we be. That has to stand beside every number.

## 3. The two with the best chance
Honestly: neither is likely. No single input has brought more than 1 to 3 of 100, and seven sources of this kind have failed.

### First: the weaker words
**Numbers (fixed now, four):** the storm is in a tornado watch (0, 1); in a severe thunderstorm watch; in a discussion that says a watch is likely; its severe warning carries "tornado possible". Each counts from its real time of issue plus 2 minutes, **and never while or after a tornado warning is out for that storm:** those rows are left out of the gate.
**Gate, on the 232 used days of `where-lost.md`:** pairs of a row with a tornado 3 to 30 minutes ahead and one without, version 1's chance within 0.2 log odds, **from the same day and within 300 km,** so that "today is a bad day" doesn't win. The four numbers in one line, learned on `teach`.
**Goes on only if:** at least 55 of 100 pairs, the 99% range above 50, above 50 without the three biggest days, and above 50 with the watches alone taken out of it. Otherwise it's over.
**Cost:** under 1 GB, about 2 hours, no radar.
**Then:** it can't be proven on the old days as the rule stands. It would have to wait for days to come, or the keeper writes a second question for it.

### Second: the air on the inflow side, and where it is going
**Numbers (fixed now, six),** 40 km ahead and to the right of the storm's motion, from the newest run that was there: 0-1 km helicity; the same less its value three runs earlier for the same hour; dew point near the ground less that at the storm; cloud base; how many of the last four runs have rotation at 2 to 5 km within 60 km and an hour; instability near the ground less that of three runs earlier.
**Gate:** the same days, the same pairs, the same four conditions (the last one: without the model's own rotation).
**Cost:** 0.4 GB a day, 90 GB for 232 days, about 3 hours.
**A trap on the old days:** there "without" knows *nothing* about the air. Any number about it would win there and still bring nothing to version 3, which has ProbSevere's. So if it is ever judged there, **both lists must first get the eight plain air values from the same hourly model,** and only the six new ones may differ.

**Order:** the first gate, then the second only if there's time. At most one of them goes further. If both fail, version 3 is the package of 30 numbers (`RADAR-ONLY.md`) or nothing, and I'd say so instead of looking for a third.

**Not checked:** how completely the archive has the words "tornado possible" before 2020, and its real delay; the hourly model's upload times before 2021 (lost, a fixed time after the run is assumed).
