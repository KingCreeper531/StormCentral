# Chances of severe storms, tomorrow to six days ahead: how it could look, and how it would run

A proposal. Nothing of it is built. The pictures are drawings with real outlooks: those of June 11, 2026, the middling one (by its score for day 4) of the 58 mornings on which both the Storm Prediction Center (SPC) and ours had drawn an area for day 4.

## What holds for both proposals

- SPC's outlook stands first and is filled in SPC's way. Ours is only a dashed line over it, never a fill, never red, and never makes SPC's area look smaller.
- Off until somebody turns it on. No notification from it, ever. Not on air.
- Days 5 to 7 (in 4 to 6 days) only "15 % or more", day 4 at most "30 % or more". Day 2 (tomorrow) isn't drawn when SPC draws nothing. No kinds of storm, no "significant".
- The two honest lines are always there: that no area doesn't mean safe, with the number for that day ahead (51, 58, 61, 76, 83 and 93 of 100 for days 2 to 7), and that ours draws wider and is right less often.
- "Reported within 25 miles" is always said: it's a chance of a report near a place, not of being hit.

## A. On the map (the one we'd take)

![Computer, dark](A_en_dark_pc.png)
![Phone, light](A_en_light_phone.png) ![Phone, dark](A_en_dark_phone.png) ![Phone, Spanish](A_es_light_phone.png)

A layer on the radar page, where the outlook for today is now. Seven buttons for the days; today is SPC's alone. **Why this one:** on a map one sees at a glance where both agree, how much wider ours is, and that the edge isn't sharp. A map without an area is just a map; a list with "nothing" beside a place's name reads like a promise.
It needs SPC's outlooks for days 2 to 8 as well, which the app has only for days 1 to 3 today.

## B. At the place

![Computer, light](B_en_light_pc.png)
![Phone, dark](B_en_dark_phone.png) ![Phone, Spanish](B_es_dark_phone.png)

A chapter on the daily page, only when SPC or ours has an area at the place on one of the days. **Against it:** more people would see it, but beside a town's name every day without an area looks like an all-clear, however it's worded, and that is the one thing this must never do. The example shows it: for Kansas City SPC had 15 % for the Saturday and ours 14 %, so "under 15 %" stands below the official chance and seems to take it back.
If ever, then only days on which SPC itself has drawn there, and without ours when ours is lower.

## When there's nothing to show

![English, dark](N_en_dark_pc.png)
![Spanish, light](N_es_light_pc.png)

| | What stands there |
|---|---|
| Nothing drawn | "Ours has no chances of 15% or more for this day. That isn't an all-clear: this far ahead, 93 of 100 places that got severe weather had been given less." Never "no severe weather expected". |
| A day after August 31, or before March 1 | "Ours has only been tested for March to August. From September on it isn't shown." It goes by the forecast day: on August 28 the days up to the 31st have ours, the later ones don't. SPC's stay. |
| The run is missing or old | "Today's calculation of ours isn't there. An older one isn't shown." An outlook goes from when it's made to 12 UTC of the next day (7 AM Central), when its first day begins; after that never. |
| SPC can't be reached | Then ours isn't shown either: it never stands alone. |
| Outside the lower 48 states | That neither covers the place. |

## The daily run

- **A job on GitHub's machines, once a day,** with the very programs that were counted (Python, `today.py`, `repair.py`, `today-frozen.json`, six model files of 2.9 MB each), not written anew: then it can't say anything else than the test.
- **When:** the files were complete at 05:05 UTC on the one day looked at (December 28, 2026). Start at 06:15 UTC, again at 07:15 and 08:15 if something was missing.
- **Cost, measured here with four processors:** about 550 MB loaded from NOAA's open archive, 20 seconds from start to end, 0.9 GB of memory. With setting up the machine I'd expect two to four minutes a day; that isn't measured. GitHub's machines are free for a public repository. What the app loads: outlines for six days, estimated at 10 to 30 KB.
- **The same as the count?** Tried on two runs of 2026, loaded again: the largest difference in any chance was 0.00000002 (`one.py`).
- **If a map is missing or broken:** the rules of the test (`clean()`); with fewer than three good members nothing is made, and nothing is shown.
- The second server can take it over later; it's the same program.

## In this order

1. **February 2027, the shadow run:** computed and kept every day, shown nowhere in the app. The public branch gets only a checksum for each day of February, and whether it was complete (`../WINTER.md`). Each day it is worked out a second time by the counted program and compared point by point. It shows how often it's late, missing or broken. **February's chances aren't held against reports:** that month belongs to the closed count for September to February.
2. **28 days without a gap that isn't explained, and no difference:** then the reader of the rules checks the comparison.
3. **From March 1:** every outlook for a day from March 1 on is kept and counted in public, on a page like the one for the hourly outlook. Only then, if wanted, the layer, off by default.
4. **It comes down** when NOAA changes the ensemble (version 13), until it's counted again.

Not looked at: how the lines look over live radar, screen readers, and what people make of the words. That would be the first thing to try with a few of them.
