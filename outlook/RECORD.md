# How good is the automatic storm outlook? The rules

Every outlook that goes out is kept, and later compared with the severe weather that was reported. These rules were
written before the first counted day. A change to them, or to the formula, starts a new count; the old one stays readable.

## What is kept

- Every outlook that was published, one file each: the model run, when it was written, the version of the formula, and for
  every area its squares of 18 km with their chance. One without an area is kept too: silence is judged as well.
- What the simple rule would have drawn from the same run: the squares where the model's updraft swaths (updraft helicity
  2 to 5 km up, 25 m²/s² or more in the hours counted, smoothed) reach 0.12, the setting it had in the test.
- Kept but not shown: the chances for hail, for tornadoes and for wind, and what the nearest balloon had against the
  model. Neither passed or had a test, and this way both can get one on days nobody has seen.
- An hour without an outlook is a gap. It is counted and named, never filled in. The two reasons are kept apart: a note
  (`….missing.json`) says that NOAA had no data for it or that something of ours broke; an hour without an outlook and
  without a note is ours as well, because the job didn't run or couldn't save. An outlook that came after a note counts.
- An outlook written more than 2 hours after its run's time isn't counted: its hours had begun, and storms would count that
  came before it went out. That happens when an older run stands in for a missing one. Its hour is a gap named "too late".

## What it is compared with

- The Weather Service's local storm reports, collected by the Iowa Environmental Mesonet: a tornado, hail of 1 inch or
  more, a thunderstorm gust of 58 mph (50 kt) or more, thunderstorm wind damage, in the lower 48 states. The same kind
  within 5 km and 10 minutes counts once; a gust and wind damage are one kind.
- They are read three days later and again until the tenth day, because damage is often reported late. Then they are fixed.
- A line of the list that can't be read is left out. A list that was cut off isn't used. A day whose reports couldn't be
  had by the fourteenth day isn't counted, and is named with the gaps.
- **The hours** of an outlook: 2 to 7 hours after its model run's time, as in the test.
- **A day** runs from 12 to 12 UTC and has the outlooks whose run falls in it. The first is 2026-12-24.

## What is counted

- **Right:** an area with at least one report inside it in its hours.
- **Found:** a report in an outlook's hours that lies inside one of its areas. A report falls in the hours of about five
  outlooks and is asked of each.
- Both over all outlooks kept, as in the test, so they can be held against its numbers: 70 of 100 areas right, 63 of 100
  reports found.
- **By size:** a large area is right almost always, so "right" is never shown without its size: under 20,000 km², to
  40,000, to 80,000, to 120,000 and above, beside the test's 35, 66, 79, 85 and 100 of 100.
- **How much was drawn:** the share of the lower 48 states inside an area, on average over all outlooks, and the share of
  the drawn ground that had a report within 40 km in its hours (29 of 100 in the test). Drawing more makes "right" and
  "found" better and these two worse.
- **One place:** all squares drawn, by the chance the text gives for a place in it, against how often a report came within
  40 km (25 miles).
- **The simple rule** by the same rules on the same runs.
- **Hours the test had** (runs of 0, 3, 6, 9, 12, 15, 18 and 21 UTC) and the hours in between are also counted apart: the
  latter were never tested.
- **Ranges:** outlooks an hour apart are nearly the same and prove nothing twice. The 90 % ranges come from drawing whole
  days again, 1,000 times, never from the number of outlooks.
- **No shares before there are 14 days with at least 12 outlooks each, 30 areas, and 10 days with areas:** hourly outlooks
  reach 30 areas on a single stormy day, which says as much as one day does. The simple rule, the hours the test had and
  the hours in between each need 10 days with areas of their own. Until then only since when it counts and how many there
  are.
- **Single rows** (a size, a kind of report, a chance for one place) have a share only from 5 days with something in them,
  and from 10 areas, 30 reports or 300 squares.

## When to stop

Once there are 30 days with areas: if the whole 90 % range of "right" or of "found" lies under 50 of 100, the experiment has
failed in real use, and switching it off is proposed. 50 of 100 is the bar the test had to pass.

Once this line is reached, that stays said, with its day, also after better days or a new formula.

## What is said beside it

- What it missed comes before what it got right.
- A map without an area never meant that there was no danger.
- Reports are fewer at night and where few people live.
- There is no comparison with the Storm Prediction Center: its discussions have other aims and other hours.

## Files

On the branch `outlook-record-data`, never on main: `outlooks/2026-12-24/2026-12-24T15.json` (the day, then the run),
`2026-12-24T15.missing.json` for an hour without one, `counts/2026-12-24.json` for what was counted of a day, with its
reports, and `record.json` with the sums and shares.
