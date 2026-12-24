# What lightning and the weather satellite add: the plan

Written on 2026-12-24, before any satellite number was put beside a tornado. An experiment, not a warning. Bound by `../tornado-proof/RULES.md`.

## Days
The 200 days path 2 (`../tornado-early`) had read, without the 80 compare days among them: 120 days, 96 with a tornado, 954 tornadoes. No closed day, no compare day, nothing from 2026. `days.txt` holds them; the first 60 (a random order of the days with a tornado, start number 1) are the gate's.

## The gate
At places and times of path 2, with its chance from a model that hasn't learned from the day: does a number separate places with a tornado (its own truth: within 10 km, 5 minutes before to 30 minutes after) from others **at the same chance**?

Only places with a chance of 0.01 or more. The storm's motion is taken off when looking back. Eight numbers:

1. flashes within 15 km in the last 10 minutes (logarithm)
2. their growth: last 5 minutes against the 10 minutes before that (logarithm of the ratio of the rates)
3. mean area of those flashes (logarithm)
4. mean energy of those flashes (logarithm)
5. coldest cloud top within 15 km
6. its change over the last 15 minutes
7. overshooting: that coldest top against the mean of the ring 20 to 40 km out
8. warm spot: warmest top within 25 km against the coldest one

Measure: the odds ratio for one standard deviation more, with the chance accounted for as a smooth curve; ranges over 5-day blocks drawn again.

**Stands out** means all three: the range is clear of 1 after Holm's correction over the eight (95%), the odds ratio is at least 1.15 (or at most 0.87), and it points the same way in both halves of the days. If none does, this ends here.

## Then
- Columns for all 120 days, path 2's trees with and without them, average of four draws, at 2, 4, 7 and 13 marks a day; all places, places more than 100 km from a radar, and right marks before a warning or without one.
- **A gain** means: at 4 or 7 marks a day the 90% range of the difference is above zero, also without the biggest day, and with a second set of four random draws the difference points the same way.
- At most six ideas, each written into `ROUNDS.md` before its result.

## Times and places
- A lightning file counts from its upload, a cloud picture too. Where the upload time is lost: the creation time in the name plus the usual slow end.
- Lightning positions are already moved for the cloud's height by NOAA. Cloud pictures aren't: a place is looked up where the satellite sees a point at the cloud top's height above it. The height is checked on pictures against the radar's echo tops.
- Missing files are missing, never zero lightning.

## Height of the cloud tops (checked before the gate)
Against the radar's echo tops on three days, without tornadoes: the picture fits them best when looked up at 8 km, and the coldest spot lies 8 to 10 km north of the tallest cores before the correction, which is a height of 9 to 10 km. The real tops are higher; the anvil's spread to the north-east takes some of the shift back. 9 km is used everywhere. On a picture of 2024-05-06 cold tops, echo tops and lightning then lie on each other.

## Changes before any result (2026-12-24, 18:57 UTC)
After the proof keeper's `GAIN.md` and notes. Seen until then: only a dry run on made-up tornadoes.

- **Five days left out:** 2024-07-01, 2025-06-06, 2025-06-09, 2025-06-25 and 2025-06-27. In version 1 of path 2's table, radar files that came 30 minutes to two hours late count as on time there. 115 days stay. The gate's 60 are the first 60 of the new list.
- **The gate's truth** is a tornado that begins in the next 30 minutes. Places whose tornado had already begun are left out of the gate. The marks later are judged by the common rule.
- **A gain** is what `GAIN.md` says, in place of the 90% above. The one number: right marks at 4 marks a day, on all places of the 115 days, trees with the sky against the same trees without. The 99% range (10,000 draws) has to lie above zero, and the middle value without the three biggest days as well. Everything else is shown and decides nothing. Above zero only at 90% is a lead.
- **Upload times** are real in every year looked at (2020 to 2025). A file up to a day late counts from when it came.
- **Only the normal pictures** of the whole country, every 5 minutes, are used. The one-minute sectors that forecasters point at storms are never opened.
- GOES-16 and GOES-19 (from 2025-04-07) are also shown apart. No column says which satellite, year or day it is, nor how late a file was: the two age columns are for checks only.
