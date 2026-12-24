# Winter test, October to April: rules

Written on December 24, 2026, before anything was drawn. The question: is our map good enough to be switched on from October to April? The first exam said so, but its split into summer and winter was made after it was opened. This test decides by itself.

## The map
Frozen: the program of commit 1c8954f2 (`mosaic/`), with the repairs at the end. Nothing is changed after the draw.

## The moments
- **100, or as many as fit**, from two winters: October 1, 2022 to April 30, 2023 and October 1, 2023 to April 30, 2024. The map learned from December 2024 on, so both winters are new to it. No test has used the first one. (First planned with 40. On 53 learning moments from October to April the lead over the lowest beam from 15 dBZ is +1.6, +0.1 to +3.4: too small to be sure of with 40. The conditions stay as strict as they were.)
- Left out: every day of an earlier test and the days beside it. **At most one moment for each storm: all are at least 72 hours apart, in the whole country.** 131 would fit at the very most.
- Start number 102. Day, hour, minute and second are drawn; the program sees station reports only, never a radar map. In this order:
  1. **10 with ice or mixed rain:** at least 10 stations reported freezing rain, freezing drizzle, ice pellets, or rain and snow together in that hour.
  2. **20 with snow:** at least 40 stations reported snow in that hour.
  3. **70 of any kind:** at least 6% (and 12) of the stations in one part of the country reported rain or snow. West, middle and east take turns, and the 14 months take turns. If no day is left in a month, any month; if none is left for that part of the country, any part.
- If fewer than 10 or 20 of a kind can be found, the rest is filled from the third group, and that is said. When no day is left, the drawing ends.
- **Missing files.** After the download, before any map is made, a program checks every moment. It is left out if one of NOAA's two maps is missing or older than 15 minutes, if fewer than 100 radars have a scan (radars that are really off are part of life and count), if the short forecast or its 0 degree level isn't there, if fewer than 1,500 stations can be used, or if the list of warnings is missing. For each one left out, the same program draws one more of the same kind, going on with the same row of random numbers. What was left out and why is written down.
- Opened once, no second draw.

## What decides: all of it has to hold
Rain and snow at about 2,000 stations, ours with NOAA's base map wherever ours has nothing to say, as in the tests before. Ranges: 95%, whole moments drawn again 1,000 times.

- **(a)** Rain and snow seen when both maps paint equally many dry places: ours ahead with the whole range above zero, at 5 **and** at 15 dBZ, against NOAA's base map **and** against its lowest beam. Four comparisons, all of them.
- **(b)** The old score: ours behind NOAA's base map by no more than 1.0 point at 5 dBZ and 2.0 points at 15 dBZ. The value counts; the range is written beside it.
- **(c) False storms: none.** A patch of 1 km2 and more with 45 dBZ and more in ours is false if **neither of NOAA's two maps has 30 dBZ or more within 10 km of it, in any of their files from 5 minutes before to 5 minutes after the moment**, or in the ones shown at the moment. It counts wherever our own map is drawn, over the sea too. (30 was chosen after seeing the used-up summer moments. It is fitted to what our map passes there.)
  **One exception, decided before the draw: rain that the radars themselves prove.** NOAA's maps miss small showers. A patch is excused only if all of this holds:
  1. In at least two scans of one radar within 15 minutes of the moment, or in scans of two radars, there are 35 dBZ and more within about 6 km of the place, with a middle correlation of 0.97 or more. The three nearest radars are asked, in NOAA's own files, not our map.
  2. The beam that proves it is in rain: more than 1.6 km under the upper 0 degree level of the forecast. Melting snow and dry snow can have a high correlation too, so neither the melting layer nor anything over it is excused. Past the forecast's edge the nearest place it knows counts.
  3. NOAA's maps have nothing there: under 5 dBZ within 3 km, in the same files. Where NOAA has rain and ours has 45 dBZ, ours is 10 dB or more too strong. That isn't excused, and it counts in (f) as well.
  4. **At most 8 moments may need the exception.** With more, (c) fails.

  Every patch is listed with its proof or the lack of it. **Both numbers stand side by side in the result, with and without the exception. What people read uses the one without.**
- **(d)** Storm cores of 45 dBZ and more in both of NOAA's maps, wherever our map is drawn, over the sea too: at least 98% kept, and at least 96% over places that always echo. Kept: ours has 40 dBZ and more within 6 km.
- **(e)** Inside tornado and severe thunderstorm warnings in force: what people see is at most 3 dB weaker than NOAA's base map, or the storm stands within 6 km of the warning at that strength. With fewer than 10 warnings this can't be judged, and (e) fails.
- **(f) Shown too strong, no more than NOAA's own maps do.** Of our area of 45 dBZ and more, the share that has no 40 dBZ within 10 km in either of NOAA's maps shown at the moment, as far as it hangs together over 1 km2 and more. NOAA's maps are counted only where ours is drawn. It may not be larger than the share that NOAA's lowest beam has, counted the same way against NOAA's base map, in the same moments.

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
- In (f) ours is held against two maps and NOAA's lowest beam against one, which is easier for ours. On the learning moments from October to April ours has 2.6%, NOAA's lowest beam 3.5%. Held against the base map alone, like NOAA's, ours has 7.6% and would fail. **That number is printed right beside the result wherever the result is told.** The base map reads low in the melting layer, by the rain gauges, which is part of the reason.
- 30 of the 100 moments are picked for snow and ice, so the numbers aren't those of an average winter day.

## The repair before this test: melting snow
Trying the deciding program on the used-up summer moments showed 143 patches where ours read 45 to 51 dBZ and NOAA had real rain of 30 to 40. The cause, on learning moments only:
- They lie mostly 250 to 750 m under the 0 degree level of NOAA's short forecast. The drops there are less alike (correlation 0.94, in storm cores 0.98) and the echo ends at 19,000 ft (storm cores at 36,000). That is snow that melts.
- Rain gauges, which none of the maps use, agree: under echo of 30 dBZ and more in that layer 147 gauges measured 3.8 mm an hour. Ours meant 5.9. NOAA's base map means 2.3 there and its lowest beam 3.4.
- Repaired in `mosaic/melting.ts`: about 3 dB less at 30 dBZ, 6 at 45, only in that layer, nothing off weak echo, snow or tall storms.

| 90 learning moments (first form of the repair) | Before | After | NOAA's lowest beam against its base map |
|---|---|---|---|
| Too strong, October to April | 7,695 km2 = 5.4% | 3,219 km2 = 2.6% | 3.5% |
| Too strong, May to September | 1,364 km2 = 0.58% | 539 km2 = 0.24% | 1.7% |
| Storm cores kept | 99.76% | 99.76% | |
| Rain at the ground, from 5 / 15 dBZ | 83.4 / 72.6 | 83.4 / 72.6 | |
| Rain in the layer (gauges: 3.8 mm an hour) | 5.9 | 4.0 | 3.4 |

The first form also took a little off echo of 20 to 30 dBZ, where gauges say that ours was too low already. The frozen form starts at 25 dBZ and reaches the full amount at 32. It was checked on 12 moments (4 learning ones, the 8 storm days): the same cores, the same strength inside all 100 warnings. Picture: `melting-layer.png`.

## The rehearsal, December 24, 2026: two more faults found and repaired, one question about (c)
The complete evaluation ran on the 53 learning moments from October to April.

1. **A sick radar.** On April 15, 2026 the filter against the ground had failed at Beale, California. All its beams showed hills as storms, and so did our map: up to 65 dBZ, one patch of 372 km2. NOAA's maps had taken it out. Such a scan is recognised now: 8,500 km2 of strong echo unlike any rain. In 4,200 other scans it was 888 km2 at most, but for two swarms of birds or insects. It says nothing, and NOAA's map shows.
2. **The wrong freezing level.** With freezing rain there are two, and snow melts under the upper one. With that the share shown too strong falls from 2.6% to **0.7%** (NOAA's lowest beam against the base map: 3.5%; ours against the base map alone: 5.7%).
3. **The count in (e)** missed storms that stood within 6 km at full strength. It counts now what the rule says.
4. **Three patches were left that NOAA's maps don't have.** Two were small showers over the sea off Florida and Cuba, with a correlation near 0.99; one of them is seen by two radars. The third was steady rain near St. Louis, shown too strong. They led to the exception in (c), so it was written after seeing them.
5. **Uniform drops don't rule out melting snow.** By the strict exception St. Louis counts as false, and rightly so. On the learning moments echo of 40 dBZ and more in the melting layer under low tops (20,000 ft) is 7 to 8 dB too strong also where the drops look alike. The repair took off only a third there. Now it goes by the top: 85% under 18,000 ft, 35% from 24,000 on.

6. **Past the forecast's edge**, over the sea south of Florida, the freezing level wasn't known and nothing was corrected. Now the nearest known level counts there.

7. **A fresh reader compared these rules with the program** before the draw. Nothing tilted the verdict our way, but there were weak spots, all repaired in the stricter direction for our map: half-finished downloads could pass as complete; distances were measured in squares instead of circles; the exception could have excused dry snow; cores over the sea weren't counted in (d); moments could lie only a little over 48 hours apart.

**The rehearsal with the final map and the final program,** on the 53 learning moments (the repairs were made on them, so this proves only that everything runs): every condition holds. False storms: 1 without the exception, 0 with it. Storm cores kept: 99.2%. Shown too strong: 0.6%, NOAA's lowest beam against the base map 3.9%; ours against the base map alone 5.6%. The lead over the lowest beam from 15 dBZ is the closest of all: +1.6 (+0.1 to +3.3).

## The draw, December 24, 2026
95 moments fit. **Only 4 with ice or mixed rain could be found, not 10**: hours in which 10 stations report it are that rare. 20 with snow, 71 of any kind. All files were there, none was left out. The list is `moments-winter.json`, published before any map was made.

**Before any number was seen** the program stopped at one of NOAA's base maps: the file for October 4, 2023, 23:04:12 UTC is cut off in NOAA's own archive (186 KB instead of 800). The one before it counts instead, 3.5 minutes old at the moment. A server would have done the same, and it is within the 15 minutes of the rule. The other 189 maps can be read. The evaluation was then started again from the beginning. In the first winter New Orleans still had its old radar (KLIX), for which there is no table: NOAA's map shows in its area.

---

# Result: the map isn't switched on anywhere
Opened once, on December 24, 2026. 95 moments of two winters, 17,424 stations with rain or snow, 170,300 dry ones. The complete table is `numbers/winter-test.txt`.

| | From 5 dBZ | From 15 dBZ | |
|---|---|---|---|
| **(a)** Rain and snow seen at equally many dry places, ours minus base map | +18.5 (+16.7 to +20.3) | +8.6 (+7.4 to +9.9) | holds |
| **(a)** The same, ours minus lowest beam | +7.2 (+6.1 to +8.1) | +1.5 (+0.4 to +2.4) | holds |
| **(b)** Old score, ours minus base map | +3.6 (+3.0 to +4.2) | +1.9 (+1.5 to +2.2) | holds |

| | | |
|---|---|---|
| **(c)** Patches of 45 dBZ and more that NOAA's maps don't have | **43 without the exception, 43 with it,** in 5 of 95 moments, up to 67 dBZ | **FAILS** |
| **(d)** Storm cores kept | 99.8%, over places that always echo 99.5% | holds |
| **(e)** Inside 80 warnings, more than 3 dB weaker than the base map | 0 | holds |
| **(f)** Shown too strong | 1.4%, NOAA's lowest beam against the base map 5.3%. **Against the base map alone ours has 7.6%** | holds |

## The false storms
- **29 patches: a radar that was sick a moment before.** Holloman, New Mexico, March 31, 2023 (`winter-false-hdx.png`). Its filter against the ground had failed in the scan of 02:09 UTC. In the next one, at 02:16, it worked again. The check for sick radars asks only the newest lowest beam, and found it healthy. Behind the mountains the map uses a higher beam, and the newest of those was still from the sick scan. Hills showed as storms of up to 67 dBZ.
- **3 patches: what's left of wind farms** in Texas on two humid mornings, up to 57.5 dBZ (`winter-false-maf.png`, `winter-false-fdr.png`). Most of each farm was taken out.
- **11 patches: too strong**, up to 47.5 dBZ where NOAA has under 30 within 10 km: one in North Dakota, 10 over the Gulf at 145 to 201 km from the radar. In 7 of them the correlation proves rain, but NOAA has echo there, so by the rule nothing is excused. In 4 the correlation is just under 0.97.
- The exception was never used.

## What else it showed
- Snow seen from 5 dBZ: ours 58%, base map 46%, lowest beam 49%.
- NOAA's lowest beam is ahead from 15 dBZ in moderate and heavy rain (85 against 82%), in the West and in the mountains.
- Rain gauges in the melting layer, on these moments the repair wasn't made on: under echo of 30 dBZ and more 145 gauges measured 4.5 mm an hour. Ours means 4.7, the base map 3.1, the lowest beam 4.8. **So the repair works on days it has never seen, but NOAA's lowest beam is as good there.** Under weaker echo: measured 1.2, ours 1.4.
- Only 4 moments with ice were found: it says little about ice.

These 95 moments are used up now.
