# Radar map, version 2: rules of the exam

Written December 24, 2026, before anything was scored. What changes later is added at the end with its date, never edited here.

## The moments
- **Exam: 28 moments**, December 2023 to November 2024. The reports used December 2024 to December 2026, and one night of 2024 (September 27, left out here with two days to each side).
- 24 with rain or snow: two in every month of the year. West, middle and east of the country take turns, so each gets 8. Four dry nights, one in every season.
- Nobody picks them. A program with a fixed start number (20261224) draws day, hour, minute and second. It keeps the first day of the month on which at least 6% (and 12) of the stations in that part of the country reported rain or snow in that hour. If no day passes, it takes the wettest of the hours it drew. It sees station reports only, never a radar map.
- **Storms: 8 more moments** from days with 60 and more reports of hail and tornadoes in the same year (start number 77). They are for "is a real storm ever hidden or blurred", not for the score.
- **Present second: up to 24 hours at airport radars** in the same year, airport and day drawn (start number 99), the hour with the largest files of that day.
- The list is in `moments.json`. Learning and choosing happens on 90 other moments (December 2024 to December 2026, also drawn).
- **Opened once.** If something breaks while scoring (a crash, a missing file), it is fixed and said so. No setting is changed after the first number is seen.

## The map that is scored
It is made by the server's own code: the same functions cut, clean and pack each radar's piece. A scan counts from the second when its file and its classes were in NOAA's store, plus 8 seconds of work. The two NOAA maps are the newest files that were there at that second.

## Rain at the ground
- Truth: about 2,000 airport stations with a rain sensor, read 10 minutes after the moment for every map alike. NOAA's maps don't use them.
- Counted twice, **always both: "shows something" from 5 dBZ and from 15 dBZ.**
- Main number: the share of rainy stations with echo and the share of dry ones without, in the middle (50 is chance, about 90 the best possible). Beside it: rain seen when both maps are cut to the same amount of false echo.
- Ranges: 95%, whole storms drawn again 1,000 times. "Sure" means the range is on one side of zero. A win has to beat **both** NOAA maps.
- Ours counts as it will be shown: NOAA's base map wherever ours has nothing to say.
- Also shown, whoever wins: snow, light rain, moderate and heavy rain, dry places with rain within 40 km, dry places under a clear sky, the West, mountains, distance to the radar.

## What the results decide
1. **Smoothing over 2 km** stays only if the 15 dBZ score isn't surely worse than without it, and if it leaves storm cores alone: no gate of 40 dBZ and more changes by over 1 dB, and the area of 45 dBZ and more stays within 2%.
2. **The West** (now closed at 105 degrees west) opens only if ours isn't surely behind NOAA's lowest-beam map there, at 5 and at 15 dBZ. Otherwise it stays closed.
3. If ours is surely behind both NOAA maps at 5 dBZ or at 15 dBZ over the whole country, that is the first line of the report.

## Wind farms
A false storm is the worst thing the map can show, so these are limits, not a score. The public list of all wind turbines (energy.usgs.gov) is refused on this computer, so places come from the table of what always echoes.
- **Dry and clear:** in the 28 moments, places on land where at least 3 stations lie within 100 km, the nearest within 60 km, and every one of them reported a clear sky and no rain for the hour before and 20 minutes after. All echo there is false. Counted: patches of 1 km2 and more (cells of 0.01 degrees that touch).
  - Limit: **no patch of 45 dBZ and more, and no more patches of 35 dBZ and more than NOAA's base map has.**
- **With rain about:** patches of 1 km2 and more with 45 dBZ and more in ours where both NOAA maps stay under 20 dBZ within 3 km, on US land, in all 36 moments.
  - Limit: **none at a place that echoes in 25% and more of the random scans, none of 55 dBZ and more anywhere.** Every other one is looked at and listed.
- **Real storms must stay:** cells where both NOAA maps have 45 dBZ and more, in all 36 moments: ours has 40 dBZ and more within 3 km in at least 98% of them, and in at least 96% over places that always echo (25% and more).
- If a limit is missed, the rule is built again and judged on moments drawn anew. The report says so.

## The present second
- Truth: the airport radar's own scan of that second. Neither map uses it.
- Main number: of the area with 30 dBZ and more, the share that is in the same place (all maps cut to the same size of area). Also the likeness of the two pictures.
- Compared: NOAA's base map, NOAA's lowest beam, ours as scanned, ours moved with one arrow per radar, and NOAA's two maps moved with the same arrow.
- The arrow stays only if moving is surely better than standing still.

## Not tested by any of this
The sea, Canada, Alaska and the islands (NOAA's map stays there), hail, storm tops, rain totals, and wind farms built after the table was made. The exam year is older than the table: farms that are new since then help ours a little on dry days, and none of the moments can show how it does with a farm built next year.

---

## Changed on December 24, 2026, before the exam was opened
Seen on the learning moments, not on the exam:
1. **"All echo there is false" was wrong.** In places that count as dry and clear, all three maps sometimes show the same small storm between the stations. So a patch in the dry and clear places counts as false only when neither of the other two maps has 20 dBZ or more within 12 km. This holds for all three maps alike. The limits stay.
2. **A storm in the right place looked like a false one.** Ours shows storms where they are now, and NOAA's maps have them where they were 3 to 5 minutes ago. At 27 m/s that is 5 to 10 km. So "with rain about", a patch counts as false when both NOAA maps stay under 20 dBZ within 3 km **and** under 40 dBZ within 12 km. For the same reason real storm cores are looked for within 6 km instead of 3.
3. The limits themselves (no patch of 45 dBZ, none at always-echo places, 98% and 96% of the cores) are the same as before.

## Added on December 24, 2026, after the first test of the present second
The first test had 24 hours, but only 8 of them had enough strong rain to compare (60 km2 of 30 dBZ and more): the size of the files was a bad way to find rain. Moving was better by 3.5 points, range -0.4 to +7.7, so by the rule above it isn't sure. That result is reported as it is.

**A second draw decides, by itself:** 40 other hours, March to November 2024, start number 100. Airport and hour are drawn from all hours in which the airport's own station reported a thunderstorm with moderate or heavy rain. One hour a day at most, none from the first draw's days. Everything else stays the same: the code, the measure, and the rule (moving stays only if it is surely better than standing still).

## Added on December 24, 2026, after the exam was opened: inside warnings
Asked for before scoring, but the message was read only afterwards. So this is a check, not part of the exam. It was written down before it was run.
- The 8 storm moments. Every tornado and severe thunderstorm warning in force at that second (Iowa State's archive of warnings).
- Inside each: the strongest 1 km cell of our map (no smaller than NOAA's cell) and of NOAA's base map, the quality-controlled one.
- Limit: ours may never be more than 3 dB weaker. Every miss is looked at, and its reason is given. As a help for that, both are also read with 6 km around the warning, because storms cross its edge in the minutes between the two maps.
