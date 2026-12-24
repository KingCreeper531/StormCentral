# Winter test, October to April: rules

**DRAFT. Not decided, nothing drawn. The definition of a false storm in (c) is being settled: on the used summer moments it catches real rain that our map shows too strong (143 patches), not false storms.**

Written on December 24, 2026, before anything was drawn. The question: is our map good enough to be switched on from October to April? The first exam said so, but its split into summer and winter was made after it was opened. This test decides by itself.

## The map
Frozen: the program of commit 812c516a (`mosaic/`, the same as in b285ac07). Nothing is changed for this test.

## The moments
- **40**, from two winters: October 1, 2022 to April 30, 2023 and October 1, 2023 to April 30, 2024. The map learned from December 2024 on, so both winters are new to it. No test has used the first one.
- Left out: every day of an earlier test and the days beside it. **At most one moment for each storm: all 40 are at least 3 days apart, in the whole country.**
- Start number 102. Day, hour, minute and second are drawn; the program sees station reports only, never a radar map. In this order:
  1. **10 with ice or mixed rain:** at least 10 stations reported freezing rain, freezing drizzle, ice pellets, or rain and snow together in that hour.
  2. **10 with snow:** at least 40 stations reported snow in that hour.
  3. **20 of any kind:** at least 6% (and 12) of the stations in one part of the country reported rain or snow. West, middle and east take turns, and the 14 months take turns.
- If fewer than 10 of a kind can be found, the rest is filled from the third group, and that is said.
- If files are missing for a moment, the program draws the next one before anything is scored, and that is written down.
- Opened once, no second draw.

## What decides: all of it has to hold
Rain and snow at about 2,000 stations, ours with NOAA's base map wherever ours has nothing to say, as in the tests before. Ranges: 95%, whole moments drawn again 1,000 times.

- **(a)** Rain and snow seen when both maps paint equally many dry places: ours ahead with the whole range above zero, at 5 **and** at 15 dBZ, against NOAA's base map **and** against its lowest beam. Four comparisons, all of them.
- **(b)** The old score: ours behind NOAA's base map by no more than 1.0 point at 5 dBZ and 2.0 points at 15 dBZ. The value counts; the range is written beside it.
- **(c) False storms: none.** Settled this time before anything is seen: a patch of 1 km2 and more with 45 dBZ and more in ours is false if **neither of NOAA's two maps has 40 dBZ or more within 10 km of it, in any of their files from 5 minutes before to 5 minutes after the moment**, or in the ones shown at the moment. It counts wherever our own map is drawn, over the sea too.
- **(d)** Storm cores of 45 dBZ in both of NOAA's maps: at least 98% kept, and at least 96% over places that always echo. Kept: ours has 40 dBZ and more within 6 km, as in the first exam.
- **(e)** Inside tornado and severe thunderstorm warnings in force: what people see is at most 3 dB weaker than NOAA's base map, or the storm stands within 6 km of the warning at that strength.

## What follows
- **Everything holds:** from October to April our map may be switched on, after its hidden weeks on the server. The owner decides.
- **Anything fails: the map isn't switched on anywhere**, summer or winter. It stays hidden, as a tool to learn from.

What people read names both results, (a) and (b), either way.

## Beside it, for information only
Snow, ice and mixed rain, light, moderate and heavy rain, the West, mountains, distance to the radar. None of it decides, whoever wins there.

## What speaks against this test
- The table of what always echoes comes from scans of the two later years. Something that echoed in 2022 and is gone by now, or the other way round, is in it wrongly.
- Stations report ice and mixed rain less reliably than rain, and many can't tell them apart.
- In (c), 10 km and 10 minutes forgive a false patch that happens to lie beside a real storm.
- 20 of the 40 moments are picked for snow and ice, so the numbers aren't those of an average winter day.
